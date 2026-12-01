from zoneinfo import ZoneInfo

GRID_TZ = ZoneInfo("Africa/Lagos")
# Balance is stored in 1/1000 kobo. Wh × kobo/kWh gives this unit exactly.
SUBUNITS_PER_KOBO = 1000


def rate_at(db, recorded_at):
    local_hour = recorded_at.astimezone(GRID_TZ).hour
    return db.execute(
        """SELECT rate FROM tariffs WHERE effective_at =
             (SELECT max(effective_at) FROM tariffs WHERE effective_at <= %s)
           AND start_hour <= %s ORDER BY start_hour DESC LIMIT 1""",
        (recorded_at, local_hour),
    ).fetchone()["rate"]


def credit(db, reference, meter, amount_kobo):
    row = db.execute("SELECT * FROM meters WHERE id=%s FOR UPDATE", (meter,)).fetchone()
    amount = amount_kobo * SUBUNITS_PER_KOBO
    balance = row["balance"] + amount
    inserted = db.execute(
        """INSERT INTO ledger(reference,meter_id,kind,amount,balance)
           VALUES (%s,%s,'purchase',%s,%s) ON CONFLICT DO NOTHING RETURNING reference""",
        (f"purchase:{reference}", meter, amount, balance),
    ).fetchone()
    if inserted:
        update_balance(db, row, balance)
    return bool(inserted)


def update_balance(db, meter, balance):
    desired = balance > 0
    db.execute(
        """UPDATE meters SET balance=%s, desired_on=%s,
           relay_version=relay_version+%s WHERE id=%s""",
        (balance, desired, int(desired != meter["desired_on"]), meter["id"]),
    )


def ingest(db, meter_id, reading):
    meter = db.execute("SELECT * FROM meters WHERE id=%s FOR UPDATE", (meter_id,)).fetchone()
    db.execute(
        """INSERT INTO readings(meter_id,seq,recorded_at,wh,voltage_mv,current_ma)
           VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING""",
        (meter_id, reading.seq, reading.ts, reading.wh, reading.mv, reading.ma),
    )
    db.execute(
        """UPDATE meters SET last_seen=greatest(last_seen,least(now(),%s)),
           confirmed_version=greatest(confirmed_version,%s) WHERE id=%s""",
        (reading.ts, min(reading.relay_version, meter["relay_version"]), meter_id),
    )
    seq, wh, balance = meter["last_seq"], meter["last_wh"], meter["balance"]
    rows = db.execute(
        """SELECT seq,wh,recorded_at FROM readings
           WHERE meter_id=%s AND seq>%s ORDER BY seq LIMIT 10000""", (meter_id, seq)
    ).fetchall()
    for item in rows:
        if item["seq"] != seq + 1:
            break
        if item["wh"] < wh:
            # A lower counter is ignored for billing until it catches up.
            seq = item["seq"]
            continue
        if meter["kind"] == "customer" and item["wh"] > wh:
            amount = (item["wh"] - wh) * rate_at(db, item["recorded_at"])
            balance -= amount
            db.execute(
                """INSERT INTO ledger(reference,meter_id,kind,amount,balance,recorded_at)
                   VALUES (%s,%s,'usage',%s,%s,%s)""",
                (f"usage:{meter_id}:{item['seq']}", meter_id, -amount, balance, item["recorded_at"]),
            )
        seq, wh = item["seq"], item["wh"]
    if meter["kind"] == "customer" and balance != meter["balance"]:
        update_balance(db, meter, balance)
    db.execute("UPDATE meters SET last_seq=%s,last_wh=%s WHERE id=%s", (seq, wh, meter_id))
