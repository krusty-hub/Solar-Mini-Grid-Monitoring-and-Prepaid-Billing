from collections import defaultdict


def classify(feeder, children):
    if not children:
        return []
    quiet = [meter for meter in children if meter["offline"]]
    if len(quiet) == len(children) or sum(meter["low_voltage"] for meter in children) >= len(children) * .8:
        return [(feeder["id"], "feeder_fault", "Feeder-wide loss of telemetry or low voltage")]
    events = [(meter["id"], "meter_offline", "Telemetry missing while other meters on the feeder are active")
              for meter in quiet]
    if not quiet and not feeder["offline"] and all(
        meter["covered"] for meter in [feeder, *children]
    ):
        delivered = feeder["energy"]
        missing = delivered - sum(meter["energy"] for meter in children)
        if delivered >= 30 and missing > max(12, delivered * .15):
            events.append((feeder["id"], "suspected_theft",
                           f"{missing / delivered:.0%} of feeder energy is unaccounted for"))
    return events


def scan(db):
    # Use two common windows so a single spike does not create a theft alert.
    rows = db.execute("""
        WITH windows AS (
          SELECT meter_id,
            max(wh)-min(wh) AS energy,
            max(recorded_at)-min(recorded_at) >= interval '19 seconds' AS covered,
            count(*) FILTER (WHERE voltage_mv < 190000) >= 3 AS low_voltage,
            recorded_at > now() - interval '30 seconds' AS recent
          FROM readings
          WHERE recorded_at BETWEEN now()-interval '60 seconds' AND now()
          GROUP BY meter_id, recent
        )
        SELECT m.id, m.feeder, m.kind, m.last_seen < now()-interval '20 seconds' AS offline,
               w.energy, w.covered, w.low_voltage, w.recent
          FROM meters m LEFT JOIN windows w ON m.id=w.meter_id
         WHERE m.last_seen IS NOT NULL
    """).fetchall()
    grouped = defaultdict(dict)
    for row in rows:
        meter = grouped[row["feeder"]].setdefault(row["id"], {})
        meter[row["recent"]] = row
    active = set()
    for feeder, members in grouped.items():
        if feeder not in members:
            continue

        def window(recent):
            samples = []
            for variants in members.values():
                row = variants.get(recent)
                if row is None:
                    row = {**next(iter(variants.values())), "covered": False, "low_voltage": False}
                samples.append({**row, "low_voltage": bool(row["low_voltage"])})
            return classify(next(m for m in samples if m["id"] == feeder),
                            [m for m in samples if m["kind"] == "customer"])

        previous = {(meter, kind) for meter, kind, _ in window(False)}
        for meter, kind, detail in window(True):
            if kind == "suspected_theft" and (meter, kind) not in previous:
                continue
            active.add((meter, kind))
            db.execute("""INSERT INTO alerts(meter_id,kind,detail) VALUES(%s,%s,%s)
                          ON CONFLICT DO NOTHING""", (meter, kind, detail))
    for alert in db.execute(
        "SELECT id,meter_id,kind FROM alerts WHERE cleared_at IS NULL"
    ).fetchall():
        if (alert["meter_id"], alert["kind"]) not in active:
            db.execute("UPDATE alerts SET cleared_at=now() WHERE id=%s", (alert["id"],))
