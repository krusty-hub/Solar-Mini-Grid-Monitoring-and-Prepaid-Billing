# Solar Mini-Grid Monitoring and Prepaid Billing

A local software prototype with 100 customer meters and 10 upstream feeder meters. FastAPI, Mosquitto, PostgreSQL, and React run as native processes. Honcho starts the application processes and combines their logs.

## Run locally

Install Python 3.11+, Node 22.12+, PostgreSQL 15+, Mosquitto 2 (including `mosquitto_passwd`), and Make. Start your PostgreSQL service and create an empty database that your local account can access.

```sh
createdb solar_grid
export DATABASE_URL=postgresql:///solar_grid
make setup
make dev
```

On **Windows (PowerShell)**, if `createdb` or `mosquitto` is not on your `PATH`, add PostgreSQL and Mosquitto first:

```powershell
$env:Path += ";C:\Program Files\PostgreSQL\18\bin;C:\Program Files\mosquitto"
createdb -U postgres solar_grid
$env:DATABASE_URL = "postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/solar_grid"
python -m grid.setup
honcho start
```

Adjust `DATABASE_URL` if your database uses TCP or a dedicated user. For separate terminals, export the same value for both setup and dev. Open **http://127.0.0.1:5173** and sign in with one of the passwords shown by setup. They are also stored in `.local/config.json`. Use a shell with Python, PostgreSQL, Node, and Mosquitto on its PATH. Press Ctrl+C in Honcho to stop the application processes.

The broker listens on loopback port 18883, the API on port 8000, and the web app on port 5173. Use `make dev PROCESSES='broker api web'` followed by `.venv/bin/python -m grid.simulator --count 5` in a second shell for the five-meter demo.

## Workspaces

| Workspace | Actions |
| --- | --- |
| Operator | See customer load, feeder health, meter history, and alerts |
| Customer | Check the simulated M001 account, view usage and low-credit or outage notices, add test credit, and see the ledger |
| Technician | Review and close alert tickets |
| Admin | Review alerts, update meter labels, and publish standard and peak rates |

All dashboard times use WAT. The monetary ledger uses NGN, with exact arithmetic in thousandths of a kobo. Usage is priced using the timestamp of the closing reading for each five-second interval. Time-of-day rates start at 17:00 and return to standard rates at 22:00 WAT. The signed meter command carries the authoritative relay authorization and its version.

## Payments

The default local test payment credits M001 without an external account. To use Paystack's test checkout, export a `PAYSTACK_TEST_SECRET` starting with `sk_test_` before `make dev`. Paystack must be able to deliver signed test events to `/api/webhooks/paystack` for the ledger to credit an order. Keep the rest of the app on loopback. The webhook validates the signature, test payment reference, amount, and currency before adding credit. Repeated events use the same ledger reference.

## Demo scenarios

While the simulator runs, set one or more conditions by writing `.local/scenario.json`. Remove the file to return to normal.

```sh
printf '%s\n' '{"offline_meter":"M002","fault_feeder":"F02","theft_feeder":"F03"}' > .local/scenario.json
```

Expect an isolated meter alert and feeder alert after the heartbeat timeout. The suspected theft rule needs two 30-second windows of data. Alerts become technician tickets. Ticket resolution and the end of the underlying condition are tracked separately.

Use `{"buffer_only":true}` to pause publishes while readings continue to accumulate in SQLite. Stop and restart the simulator with the flag still set, then remove the flag to replay. Keep `.local/simulator.sqlite3`, which holds sequence numbers, cumulative counters, and pending readings. If you deliberately reset the simulator database, use a fresh PostgreSQL database too.

## Wokwi ESP32

The optional `W001` meter appears in the registry independently of the fleet. Run setup to generate its local device key. Install Arduino CLI, the Arduino ESP32 board core, PubSubClient, and ArduinoJson 7. From the repo root, compile the sketch:

```sh
arduino-cli compile --fqbn esp32:esp32:esp32 --output-dir wokwi/build wokwi/grid_meter
```

Open the `wokwi` directory in VS Code with the Wokwi extension and start the simulation with the local gateway enabled. The sketch connects to `host.wokwi.internal:18883`. If the simulator gateway runs on a different machine, it must be able to reach your broker. A hosted Wokwi project needs separate gateway configuration. The emulated meter can buffer up to 48 readings in flash before sampling pauses. The five-second fleet demo runs locally on its own.

## Verification

```sh
TEST_DATABASE_URL="$DATABASE_URL" make test
npm --prefix frontend run build
```

See [architecture and demo results](docs/validation.md) for the data flow, observed outcomes, and remaining integration checks.
