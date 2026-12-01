# Architecture and demo validation

```mermaid
flowchart LR
    S[Python meter simulator] --> Q[SQLite pending readings]
    Q --> M[Native Mosquitto broker]
    W[Wokwi ESP32] --> M
    M --> I[FastAPI ingestion]
    I --> P[(PostgreSQL)]
    P --> B[Billing ledger and relay state]
    P --> A[Detection and tickets]
    B --> M
    M --> S
    M --> W
    A --> UI[React workspaces]
    B --> UI
    P --> UI
```

Device-specific broker credentials and ACLs restrict publishing and command access. The backend verifies the telemetry HMAC and acknowledges after committing the reading, meter state, and any ledger changes together. SQLite retains each reading until that acknowledgement. Deduplication uses the meter ID and sequence number. Billing locks the meter row and advances only through contiguous readings.

The detection engine combines meter heartbeats, feeder-wide voltage changes, and energy balance across two consecutive 30-second windows. A loss event requires data from the feeder and its customer meters, at least 30 Wh delivered per window, and a gap exceeding both 12 Wh and 15% of feeder energy. The rule generates a suspected theft ticket for investigation.

## Automated cases

| Check | Result |
| --- | --- |
| Modified reading or wrong signing key | Rejected |
| Late reading fills a gap across the 17:00 WAT tariff change | Applied in order at the correct rates |
| Duplicate reading and duplicate credit reference | One financial effect per reading or reference |
| Negative balance and subsequent top-up | Desired relay state changed to cutoff, then restored |
| Labeled detection fixtures | 6/6 passed, including normal technical losses and incomplete customer data |

The detection fixtures are synthetic. They cover two negative cases, two types of feeder fault, an isolated meter outage, and an unmetered load. These results describe the tested fixtures.

## Native end-to-end run

- PostgreSQL 17, Mosquitto 2, and Honcho ran the fleet at five-second intervals. The browser showed 100 connected customer meters.
- After buffering and restarting, all 330 queued readings from 110 devices reached PostgreSQL. The queue drained and no sequence IDs were duplicated.
- In one live injection run, M002 generated an isolated outage alert, F02 generated a feeder fault, and F03 generated a suspected theft alert. Those were the three active alerts observed.
- Chromium verified operator sign-in, chart rendering, lookup of M100, mobile layout, local customer top-up, and the resulting ledger entry.
- Mosquitto denied an authenticated attempt by M001 to publish on M002's telemetry topic.
- A locally signed Paystack webhook fixture credited the matching order once across two deliveries. An invalid signature and a mismatched amount produced no credit. A provider-hosted checkout and live webhook delivery require a Paystack test account.
- M001 confirmed a cutoff over MQTT when usage depleted credit, then confirmed restoration after a local top-up. The simulated relay and backend agreed on the command version both times.
- The W001 sketch compiled with the Arduino ESP32 core 3.3.7. A full Wokwi run through its local gateway is still pending.
