import asyncio
import hashlib
import hmac
import json
import logging
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from urllib.error import URLError
from urllib.request import Request as ProviderRequest, urlopen

import paho.mqtt.client as mqtt
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from pydantic import AwareDatetime, BaseModel, Field, ValidationError

from .billing import GRID_TZ, credit, ingest
from .config import DATABASE_URL, MQTT_PORT, PAYSTACK_SECRET, ROOT, config, signed, signature, valid
from .detection import scan

log = logging.getLogger(__name__)
COOKIE = "grid_session"
CUSTOMER_METER = "M001"
Role = Literal["operator", "customer", "admin", "technician"]


class Reading(BaseModel):
    seq: int = Field(gt=0, le=9_000_000_000)
    ts: AwareDatetime
    wh: int = Field(ge=0, le=9_000_000_000)
    mv: int = Field(ge=0, le=500_000)
    ma: int = Field(ge=0, le=1_000_000)
    relay_version: int = Field(ge=0, le=9_000_000_000)


class Login(BaseModel):
    role: Role
    password: str = Field(max_length=128)


class Payment(BaseModel):
    kobo: int = Field(ge=10000, le=10_000_000)
    reference: str = Field(pattern=r"^[a-zA-Z0-9-]{10,80}$")
    email: str = Field(default="", max_length=254)


class MeterLabel(BaseModel):
    label: str = Field(min_length=1, max_length=80, pattern=r"\S")


class Tariff(BaseModel):
    base: int = Field(ge=1, le=100000)
    peak: int = Field(ge=1, le=100000)


def start_mqtt(pool, data):
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="grid-backend")
    client.username_pw_set("backend", data["broker_key"])

    def connected(client, userdata, flags, reason_code, properties):
        if not reason_code.is_failure:
            client.subscribe(f"{ROOT}/+/telemetry", qos=1)

    def received(client, userdata, message):
        meter_id = message.topic.split("/")[-2]
        key = data["meters"].get(meter_id)
        try:
            payload = json.loads(message.payload)
            if not key or not isinstance(payload, dict) or not valid(key, payload):
                return
            reading = Reading.model_validate(payload)
        except (ValueError, ValidationError):
            return
        try:
            with pool.connection() as db:
                ingest(db, meter_id, reading)
                relay = db.execute("SELECT desired_on,relay_version FROM meters WHERE id=%s",
                                   (meter_id,)).fetchone()
            topic = f"{ROOT}/{meter_id}"
            command = signed(key, {"on": int(relay["desired_on"]), "version": relay["relay_version"]})
            client.publish(f"{topic}/cmd", json.dumps(command), qos=1, retain=True)
            client.publish(f"{topic}/ack", json.dumps({"seq": reading.seq}), qos=1)
        except Exception:
            log.exception("Telemetry transaction failed for %s", meter_id)

    client.on_connect = connected
    client.on_message = received
    client.connect_async("127.0.0.1", MQTT_PORT)
    client.loop_start()
    return client


def check_grid(pool):
    with pool.connection() as db:
        scan(db)


async def detection_loop(pool):
    while True:
        await asyncio.sleep(5)
        try:
            await asyncio.to_thread(check_grid, pool)
        except Exception:
            log.exception("Grid detection failed")


@asynccontextmanager
async def lifespan(app):
    if PAYSTACK_SECRET and not PAYSTACK_SECRET.startswith("sk_test_"):
        raise RuntimeError("PAYSTACK_TEST_SECRET must be a Paystack test key")
    app.state.config = config()
    pool = app.state.pool = ConnectionPool(DATABASE_URL, kwargs={"row_factory": dict_row}, open=False)
    pool.open(wait=True)
    client = start_mqtt(pool, app.state.config)
    detector = asyncio.create_task(detection_loop(pool))
    try:
        yield
    finally:
        detector.cancel()
        client.disconnect()
        client.loop_stop()
        pool.close()


app = FastAPI(lifespan=lifespan)


def db_session(request: Request):
    with request.app.state.pool.connection() as db:
        yield db


DB = Annotated[object, Depends(db_session)]


def session(request: Request):
    try:
        role, expiry, mac = request.cookies[COOKIE].split(".")
        known = role in request.app.state.config["users"]
        expected = signature(request.app.state.config["session_key"], {"role": role, "expires": expiry})
        if known and int(expiry) > time.time() and hmac.compare_digest(mac, expected):
            return role
    except (ValueError, KeyError):
        pass
    raise HTTPException(401, "Sign in to continue")


def allow(*roles):
    def permitted(role=Depends(session)):
        if role not in roles:
            raise HTTPException(403, "This workspace is unavailable to your account")
        return role

    return Depends(permitted)


@app.post("/api/session")
def login(body: Login, request: Request, response: Response):
    data = request.app.state.config
    if not hmac.compare_digest(data["users"][body.role].encode(), body.password.encode()):
        raise HTTPException(401, "Incorrect workspace password")
    expires = str(int(time.time()) + 28800)
    mac = signature(data["session_key"], {"role": body.role, "expires": expires})
    response.set_cookie(COOKIE, f"{body.role}.{expires}.{mac}", max_age=28800,
                        httponly=True, samesite="strict")
    return {"role": body.role}


@app.get("/api/session")
def whoami(role=Depends(session)):
    return {"role": role}


@app.delete("/api/session")
def logout(response: Response):
    response.delete_cookie(COOKIE)
    return {"ok": True}


@app.get("/api/meters")
def meters(db: DB, role=Depends(session)):
    return db.execute("""
        SELECT m.id,m.label,m.feeder,m.kind,m.balance,m.desired_on,m.last_seen,
               m.confirmed_version=m.relay_version AS relay_confirmed,
               coalesce(m.last_seen >= now()-interval '20 seconds',false) AS online,
               r.voltage_mv, r.current_ma, r.wh
          FROM meters m LEFT JOIN LATERAL (
            SELECT voltage_mv,current_ma,wh FROM readings
            WHERE meter_id=m.id ORDER BY recorded_at DESC LIMIT 1
          ) r ON true
         WHERE (%s <> 'customer' OR m.id=%s)
         ORDER BY m.id
    """, (role, CUSTOMER_METER)).fetchall()


@app.patch("/api/meters/{meter_id}")
def rename_meter(meter_id: str, body: MeterLabel, db: DB, role=allow("admin")):
    meter = db.execute("UPDATE meters SET label=%s WHERE id=%s RETURNING id,label",
                       (body.label.strip(), meter_id)).fetchone()
    if not meter:
        raise HTTPException(404, "Meter not found")
    return meter


@app.get("/api/meters/{meter_id}/history")
def history(meter_id: str, db: DB, role=Depends(session)):
    if role == "customer" and meter_id != CUSTOMER_METER:
        raise HTTPException(403)
    return db.execute("""
        SELECT recorded_at,voltage_mv,current_ma,wh FROM (
          SELECT recorded_at,voltage_mv,current_ma,wh FROM readings
          WHERE meter_id=%s ORDER BY recorded_at DESC LIMIT 120
        ) recent ORDER BY recorded_at""", (meter_id,)).fetchall()


@app.get("/api/alerts")
def alerts(db: DB, role=allow("operator", "technician", "admin")):
    return db.execute("""SELECT a.*,m.label FROM alerts a JOIN meters m ON a.meter_id=m.id
                         ORDER BY a.resolved_at IS NOT NULL, a.opened_at DESC LIMIT 100""").fetchall()


@app.post("/api/alerts/{alert_id}/resolve")
def resolve(alert_id: int, db: DB, role=allow("technician", "admin")):
    result = db.execute("""UPDATE alerts SET resolved_at=coalesce(resolved_at,now())
                           WHERE id=%s RETURNING id""", (alert_id,)).fetchone()
    if not result:
        raise HTTPException(404, "Ticket not found")
    return result


@app.get("/api/ledger")
def ledger(db: DB, role=allow("customer")):
    return db.execute("""SELECT * FROM ledger WHERE meter_id=%s
                         ORDER BY recorded_at DESC LIMIT 50""", (CUSTOMER_METER,)).fetchall()


@app.get("/api/tariffs")
def tariffs(db: DB, role=Depends(session)):
    return db.execute("""SELECT * FROM tariffs WHERE effective_at =
                         (SELECT max(effective_at) FROM tariffs) ORDER BY start_hour""").fetchall()


@app.post("/api/tariffs")
def update_tariff(body: Tariff, db: DB, role=allow("admin")):
    db.execute("""INSERT INTO tariffs VALUES(now(),0,%s),(now(),17,%s),(now(),22,%s)""",
               (body.base, body.peak, body.base))
    return {"timezone": GRID_TZ.key}


@app.get("/api/payment-mode")
def payment_mode(role=allow("customer")):
    return {"provider": "paystack" if PAYSTACK_SECRET else "local"}


@app.post("/api/payments")
def payment(body: Payment, db: DB, role=allow("customer")):
    provider = "paystack" if PAYSTACK_SECRET else "local"
    db.execute("""INSERT INTO payments VALUES(%s,%s,%s,%s) ON CONFLICT DO NOTHING""",
               (body.reference, CUSTOMER_METER, body.kobo, provider))
    row = db.execute("SELECT * FROM payments WHERE reference=%s", (body.reference,)).fetchone()
    if (row["meter_id"], row["amount_kobo"], row["provider"]) != (CUSTOMER_METER, body.kobo, provider):
        raise HTTPException(409, "Payment reference already used")
    if provider == "local":
        return {"credited": credit(db, body.reference, CUSTOMER_METER, body.kobo)}
    if "@" not in body.email:
        raise HTTPException(422, "Enter the email address for the test checkout")
    db.commit()
    payload = json.dumps({"reference": body.reference, "email": body.email, "amount": body.kobo,
                          "currency": "NGN"}).encode()
    request = ProviderRequest("https://api.paystack.co/transaction/initialize", data=payload,
                              headers={"Authorization": f"Bearer {PAYSTACK_SECRET}",
                                       "Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=10) as result:
            return {"checkout": json.load(result)["data"]["authorization_url"]}
    except (URLError, TimeoutError, ValueError, KeyError) as error:
        raise HTTPException(502, "Test checkout could not be started") from error


@app.post("/api/webhooks/paystack")
async def paystack_webhook(request: Request):
    raw = await request.body()
    expected = hmac.new(PAYSTACK_SECRET.encode(), raw, hashlib.sha512).hexdigest()
    if not PAYSTACK_SECRET or not hmac.compare_digest(
        request.headers.get("x-paystack-signature", "").encode(), expected.encode()
    ):
        raise HTTPException(401, "Invalid webhook signature")
    try:
        event = json.loads(raw)
        data = event["data"]
        if not isinstance(data, dict):
            raise ValueError("Invalid event data")
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(400, "Malformed webhook") from error
    if event.get("event") == "charge.success":
        await asyncio.to_thread(apply_webhook, request.app.state.pool, data)
    return {"ok": True}


def apply_webhook(pool, data):
    with pool.connection() as db:
        row = db.execute("SELECT * FROM payments WHERE reference=%s AND provider='paystack'",
                         (data.get("reference"),)).fetchone()
        if row and data.get("currency") == "NGN" and data.get("amount") == row["amount_kobo"]:
            credit(db, row["reference"], row["meter_id"], row["amount_kobo"])
