import React from 'react'
import { ngn, volt } from '../utils'

export function Summary({ meters, issues, customer }) {
  const active = meters.filter(item => item.online)
  const power = active.reduce(
    (sum, item) => sum + ((item.voltage_mv ?? 0) * (item.current_ma ?? 0)) / 1e9,
    0,
  )
  const meter = meters[0]
  const entries = customer
    ? [
        ['Available credit', meter ? ngn(meter.balance) : '—', 'Prepaid balance'],
        [
          'Supply',
          meter ? (meter.desired_on ? 'Enabled' : 'Cut off') : '—',
          !meter
            ? 'Awaiting meter'
            : meter.relay_confirmed
              ? 'Relay confirmed'
              : 'Awaiting relay confirmation',
        ],
        ['Voltage', volt(meter?.voltage_mv) + ' V', meter?.online ? 'Meter online' : 'Meter offline'],
      ]
    : [
        ['Connected meters', active.length, meters.length + ' customer meters registered'],
        ['Customer load', power.toFixed(1) + ' kW', 'Combined load across online meters'],
        ['Open alerts', issues.length, issues.length ? 'Review the alert queue' : 'No open alerts'],
      ]

  return (
    <div className="stats">
      {entries.map(([label, value, detail]) => (
        <section className="stat" key={label}>
          <h2>{label}</h2>
          <strong>{value}</strong>
          <p>{detail}</p>
        </section>
      ))}
    </div>
  )
}
