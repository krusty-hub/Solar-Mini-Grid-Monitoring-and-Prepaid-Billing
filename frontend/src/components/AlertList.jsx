import React, { useState } from 'react'
import { post } from '../api'
import { copy, dateTime } from '../utils'

export function AlertList({ items, canResolve, refresh, compact = false }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [filter, setFilter] = useState('all')

  async function resolve(id) {
    setBusy(id)
    setError('')
    try {
      await post('/alerts/' + id + '/resolve', {})
      refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(null)
    }
  }

  const visible = compact
    ? items
    : items.filter(item => {
        if (filter === 'open') return !item.resolved_at
        if (filter === 'resolved') return Boolean(item.resolved_at)
        return true
      })

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>{compact ? 'Recent alerts' : 'Alert queue'}</h2>
          <p>{items.filter(item => !item.resolved_at).length} open</p>
        </div>
        {!compact && (
          <div className="filters">
            <select aria-label="Filter alerts" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">All alerts</option>
              <option value="open">Open only</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="error panel-body">
          {error}
        </p>
      )}
      {visible.length === 0 ? (
        <p className="empty">No alerts to review.</p>
      ) : (
        <ul className="alerts">
          {visible.map(item => (
            <li key={item.id}>
              <span className={item.resolved_at ? 'light-dot' : 'dark-dot'} aria-hidden="true" />
              <div>
                <strong>{copy[item.kind] ?? item.kind}</strong>
                <p>
                  {item.meter_id} · {item.label}
                </p>
                {!compact && (
                  <p>
                    {item.detail} · {dateTime.format(new Date(item.opened_at))} WAT
                  </p>
                )}
              </div>
              {item.resolved_at ? (
                <span className="muted">Resolved</span>
              ) : (
                canResolve && (
                  <button disabled={busy === item.id} onClick={() => resolve(item.id)}>
                    {busy === item.id ? 'Resolving…' : 'Resolve'}
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
