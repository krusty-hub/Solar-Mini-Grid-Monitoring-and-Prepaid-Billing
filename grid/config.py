import hashlib
import hmac
import json
import os
from pathlib import Path

LOCAL = Path(".local").resolve()
GRID = "east-bank"
ROOT = f"grid/{GRID}/meter"
DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://localhost/solar_grid")
MQTT_PORT = 18883
PAYSTACK_SECRET = os.environ.get("PAYSTACK_TEST_SECRET", "")


def config():
    return json.loads((LOCAL / "config.json").read_text())


def signature(key, data):
    encoded = json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hmac.new(key.encode(), encoded.encode(), hashlib.sha256).hexdigest()


def signed(key, data):
    return {**data, "sig": signature(key, data)}


def valid(key, data):
    sig = data.get("sig")
    return isinstance(sig, str) and hmac.compare_digest(
        sig, signature(key, {name: value for name, value in data.items() if name != "sig"})
    )
