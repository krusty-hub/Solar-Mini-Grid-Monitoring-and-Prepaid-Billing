import React, { useState } from 'react'
import { api } from '../api'
import { seen, volt } from '../utils'
import { Signal } from './Wordmark'

export function MeterTable({ meters, selected, onSelect }) {
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('all')
  const [page, setPage] = useState(0)

  const filtered = meters.filter(
    meter =>
      (state === 'all' || meter.online === (state === 'online')) &&
      (meter.id + ' ' + meter.label + ' ' + meter.feeder)
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  )
  const pages = Math.max(1, Math.ceil(filtered.length / 10))
  const current = Math.min(page, pages - 1)

  return (
    <section className="panel records">
      <div className="panel-head">
        <div>
          <h2>Meter registry</h2>
          <p>{filtered.length} meters found</p>
        </div>
        <div className="filters">
          <input
            aria-label="Find a meter"
            value={filter}
            placeholder="Find a meter…"
            onChange={e => {
              setFilter(e.target.value)
              setPage(0)
            }}
          />
          <select
            aria-label="Meter status"
            value={state}
            onChange={e => {
              setState(e.target.value)
              setPage(0)
            }}
          >
            <option value="all">All statuses</option>
            <option value="online">Online</option>
            <option value="offline">Offline</option>
          </select>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Meter</th>
              <th>Feeder</th>
              <th>Status</th>
              <th>Voltage</th>
              <th>Last seen (WAT)</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(current * 10, current * 10 + 10).map(item => (
              <tr key={item.id} className={item.id === selected ? 'selected' : ''}>
                <td>
                  <button className="meter-link" onClick={() => onSelect(item.id)}>
                    {item.id}
                  </button>
                  <span>{item.label}</span>
                </td>
                <td className="numeric">{item.feeder}</td>
                <td>
                  <Signal online={item.online} />
                </td>
                <td className="numeric">{volt(item.voltage_mv)}</td>
                <td className="numeric">{seen(item.last_seen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && <p className="empty">No meters match these filters.</p>}
      <div className="pagination">
        <span>
          Page {current + 1} of {pages}
        </span>
        <button disabled={!current} onClick={() => setPage(current - 1)}>
          Previous
        </button>
        <button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
          Next
        </button>
      </div>
    </section>
  )
}

export function FeederTable({ meters, onSelect }) {
  const feeders = meters.filter(item => item.kind === 'feeder')
  return (
    <section className="panel feeders">
      <div className="panel-head">
        <div>
          <h2>Feeder status</h2>
          <p>{feeders.length} feeder meters registered</p>
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Feeder</th>
              <th>Status</th>
              <th>Customers online</th>
            </tr>
          </thead>
          <tbody>
            {feeders.map(item => {
              const children = meters.filter(meter => meter.kind === 'customer' && meter.feeder === item.id)
              return (
                <tr key={item.id}>
                  <td>
                    <button className="meter-link" onClick={() => onSelect(item.id)}>
                      {item.id}
                    </button>
                    {item.label}
                  </td>
                  <td>
                    <Signal online={item.online} />
                  </td>
                  <td className="numeric">
                    {children.filter(meter => meter.online).length} / {children.length}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function RenameMeter({ meter, refresh }) {
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)

  async function submit(event) {
    event.preventDefault()
    const label = new FormData(event.currentTarget).get('label')
    try {
      await api('/meters/' + meter.id, { method: 'PATCH', body: JSON.stringify({ label }) })
      setFailed(false)
      setStatus('Meter label saved.')
      refresh()
    } catch (err) {
      setFailed(true)
      setStatus(err.message)
    }
  }

  return (
    <section className="panel form-panel">
      <div className="panel-head">
        <h2>Edit {meter.id}</h2>
      </div>
      <form onSubmit={submit} className="panel-body">
        <label>
          Meter label
          <input name="label" defaultValue={meter.label} maxLength="80" required />
        </label>
        <button className="primary">Save label</button>
        {status && (
          <p role="status" className={failed ? 'error' : ''}>
            {status}
          </p>
        )}
      </form>
    </section>
  )
}
