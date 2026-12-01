import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'

const copy = {
  meter_offline: 'Meter offline',
  feeder_fault: 'Feeder fault',
  suspected_theft: 'Suspected theft',
}
const menus = {
  operator: ['Overview', 'Meters', 'Alerts'],
  technician: ['Tickets', 'Meters'],
  admin: ['Overview', 'Meters', 'Alerts', 'Tariffs'],
  customer: ['My meter', 'Top up', 'Transactions'],
}
const money = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' })
const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'Africa/Lagos' })
const dateTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos',
})
const ngn = amount => money.format(amount / 100000)
const volt = value => value == null ? '—' : (value / 1000).toFixed(1)
const seen = value => value ? time.format(new Date(value)) : '—'

async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Request could not be completed')
  }
  return response.json()
}

function post(path, body) {
  return api(path, { method: 'POST', body: JSON.stringify(body) })
}

function Wordmark() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
    <span>East Bank<small>MINI-GRID</small></span></div>
}

function Login({ onLogin }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try { onLogin((await post('/session', values)).role) }
    catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }

  return <main className="login">
    <div className="login-brand"><Wordmark /><div className="sun-grid" aria-hidden="true" /></div>
    <div className="login-content">
      <form onSubmit={submit}>
        <div className="context">LOCAL SIMULATOR</div>
        <h1>Sign in</h1>
        <p>Choose a workspace and enter the password from local setup.</p>
        <label>Workspace<select name="role">{Object.keys(menus).map(role =>
          <option key={role} value={role}>{role[0].toUpperCase() + role.slice(1)}</option>)}</select></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  </main>
}

function usePoll(path, interval = 5000) {
  const [data, setData] = useState([])
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    setData([])
    setError('')
    if (!path) return
    let alive = true
    let timer
    async function poll() {
      try {
        const result = await api(path)
        if (alive) { setData(result); setError('') }
      } catch (error) {
        if (alive) setError(error.message)
      } finally {
        if (alive) timer = setTimeout(poll, interval)
      }
    }
    poll()
    return () => { alive = false; clearTimeout(timer) }
  }, [path, interval, refresh])
  return [data, error, () => setRefresh(count => count + 1)]
}

function Signal({ online }) {
  return <span className="signal"><i className={online ? 'green' : 'orange'} />{online ? 'Online' : 'Offline'}</span>
}

function Chart({ points, field }) {
  const canvas = useRef(null)
  const latest = points.at(-1)
  useEffect(() => {
    if (!canvas.current || points.length < 2) return
    const node = canvas.current
    function draw() {
      const width = node.clientWidth
      const height = node.clientHeight
      const dpr = window.devicePixelRatio || 1
      node.width = width * dpr
      node.height = height * dpr
      const ctx = node.getContext('2d')
      ctx.scale(dpr, dpr)
      const values = points.map(item => item[field] / 1000)
      const allTimes = points.map(item => Date.parse(item.recorded_at))
      const span = allTimes.at(-1) - allTimes[0]
      const min = Math.floor(Math.min(...values) - 1)
      const max = Math.ceil(Math.max(...values) + 1)
      const left = 42, right = width - 14, bottom = height - 32, top = 12
      const x = index => left + ((allTimes[index] - allTimes[0]) / (span || 1)) * (right - left)
      const y = value => bottom - (value - min) / (max - min) * (bottom - top)
      ctx.font = '11px ui-monospace, monospace'
      ctx.fillStyle = '#687971'
      ctx.strokeStyle = '#e4eae4'
      for (let index = 0; index <= 4; index++) {
        const value = min + (max - min) * index / 4
        const py = y(value)
        ctx.beginPath()
        ctx.moveTo(left, py)
        ctx.lineTo(right, py)
        ctx.stroke()
        ctx.textAlign = 'right'
        ctx.fillText(value.toFixed(field === 'voltage_mv' ? 0 : 1), left - 9, py + 4)
      }
      const labels = width < 420 ? 2 : 4
      for (let index = 0; index <= labels; index++) {
        const px = left + (right - left) * index / labels
        ctx.textAlign = index === 0 ? 'left' : index === labels ? 'right' : 'center'
        ctx.fillText(time.format(new Date(allTimes[0] + span * index / labels)), px, height - 8)
      }
      ctx.beginPath()
      values.forEach((value, index) => index ? ctx.lineTo(x(index), y(value)) : ctx.moveTo(x(index), y(value)))
      ctx.strokeStyle = '#267454'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.lineTo(x(values.length - 1), bottom)
      ctx.lineTo(left, bottom)
      ctx.closePath()
      const gradient = ctx.createLinearGradient(0, top, 0, bottom)
      gradient.addColorStop(0, '#91c7a994')
      gradient.addColorStop(1, '#e7f2e833')
      ctx.fillStyle = gradient
      ctx.fill()
    }
    const observer = new ResizeObserver(draw)
    observer.observe(node)
    draw()
    return () => observer.disconnect()
  }, [points, field])

  if (points.length < 2) return <p className="empty">Waiting for meter readings.</p>
  const unit = field === 'voltage_mv' ? 'V' : 'A'
  return <canvas ref={canvas} role="img"
    aria-label={`Recent readings. Latest value ${volt(latest[field])} ${unit}.`} />
}

function MeterChart({ meter }) {
  const [field, setField] = useState('voltage_mv')
  const [points, error] = usePoll(meter ? '/meters/' + meter.id + '/history' : null)
  return <section className="panel chart">
    <div className="panel-head"><div><h2>Meter readings</h2><p>{meter ? meter.id + ' / ' + meter.label : 'No meter selected'} · WAT</p></div>
      <div className="switch" aria-label="Measurement">
        {[['voltage_mv', 'Voltage'], ['current_ma', 'Current']].map(([value, label]) =>
          <button key={value} aria-pressed={field === value} onClick={() => setField(value)}>{label}</button>)}
      </div>
    </div>
    <div className="panel-body">
      {error ? <p role="alert" className="error">{error}</p> : <Chart points={points} field={field} />}
    </div>
  </section>
}

function Summary({ meters, issues, customer }) {
  const active = meters.filter(item => item.online)
  const power = active.reduce((sum, item) => sum + item.voltage_mv * item.current_ma / 1e9, 0)
  const meter = meters[0]
  const entries = customer ? [
    ['Available credit', meter ? ngn(meter.balance) : '—', 'Prepaid balance'],
    ['Supply', meter ? meter.desired_on ? 'Enabled' : 'Cut off' : '—',
      !meter ? 'Awaiting meter' : meter.relay_confirmed ? 'Relay confirmed' : 'Awaiting relay confirmation'],
    ['Voltage', volt(meter?.voltage_mv) + ' V', meter?.online ? 'Meter online' : 'Meter offline'],
  ] : [
    ['Connected meters', active.length, meters.length + ' customer meters registered'],
    ['Customer load', power.toFixed(1) + ' kW', 'Combined load across online meters'],
    ['Open alerts', issues.length, issues.length ? 'Review the alert queue' : 'No open alerts'],
  ]
  return <div className="stats">{entries.map(([label, value, detail]) =>
    <section className="stat" key={label}><h2>{label}</h2><strong>{value}</strong><p>{detail}</p></section>)}</div>
}

function AlertList({ items, canResolve, refresh, compact = false }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  async function resolve(id) {
    setBusy(id)
    setError('')
    try { await post('/alerts/' + id + '/resolve', {}); refresh() }
    catch (error) { setError(error.message) }
    finally { setBusy(null) }
  }
  return <section className="panel">
    <div className="panel-head"><div><h2>{compact ? 'Recent alerts' : 'Alert queue'}</h2><p>{items.filter(item => !item.resolved_at).length} open</p></div></div>
    {error && <p role="alert" className="error panel-body">{error}</p>}
    {items.length === 0 ? <p className="empty">No alerts to review.</p> :
      <ul className="alerts">{items.map(item => <li key={item.id}>
        <span className={item.resolved_at ? 'light-dot' : 'dark-dot'} aria-hidden="true" />
        <div><strong>{copy[item.kind] ?? item.kind}</strong><p>{item.meter_id} · {item.label}</p>
          {!compact && <p>{item.detail} · {dateTime.format(new Date(item.opened_at))} WAT</p>}</div>
        {item.resolved_at ? <span className="muted">Resolved</span> :
          canResolve && <button disabled={busy === item.id} onClick={() => resolve(item.id)}>Resolve</button>}
      </li>)}</ul>}
  </section>
}

function MeterTable({ meters, selected, onSelect }) {
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('all')
  const [page, setPage] = useState(0)
  const filtered = meters.filter(meter => (state === 'all' || meter.online === (state === 'online')) &&
    (meter.id + ' ' + meter.label + ' ' + meter.feeder).toLowerCase().includes(filter.trim().toLowerCase()))
  const pages = Math.max(1, Math.ceil(filtered.length / 10))
  const current = Math.min(page, pages - 1)
  return <section className="panel records">
    <div className="panel-head"><div><h2>Meter registry</h2><p>{filtered.length} meters found</p></div>
      <div className="filters">
        <input aria-label="Find a meter" value={filter} placeholder="Find a meter…" onChange={e => { setFilter(e.target.value); setPage(0) }} />
        <select aria-label="Meter status" value={state} onChange={e => { setState(e.target.value); setPage(0) }}>
          <option value="all">All statuses</option><option value="online">Online</option><option value="offline">Offline</option>
        </select>
      </div>
    </div>
    <div className="table-scroll"><table><thead><tr><th>Meter</th><th>Feeder</th><th>Status</th><th>Voltage</th><th>Last seen (WAT)</th></tr></thead>
      <tbody>{filtered.slice(current * 10, current * 10 + 10).map(item =>
        <tr key={item.id} className={item.id === selected ? 'selected' : ''}>
          <td><button className="meter-link" onClick={() => onSelect(item.id)}>{item.id}</button><span>{item.label}</span></td>
          <td className="numeric">{item.feeder}</td><td><Signal online={item.online} /></td>
          <td className="numeric">{volt(item.voltage_mv)}</td><td className="numeric">{seen(item.last_seen)}</td>
        </tr>)}</tbody></table></div>
    {!filtered.length && <p className="empty">No meters match these filters.</p>}
    <div className="pagination">
      <span>Page {current + 1} of {pages}</span>
      <button disabled={!current} onClick={() => setPage(current - 1)}>Previous</button>
      <button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
    </div>
  </section>
}

function FeederTable({ meters, onSelect }) {
  const feeders = meters.filter(item => item.kind === 'feeder')
  return <section className="panel feeders">
    <div className="panel-head"><div><h2>Feeder status</h2><p>{feeders.length} feeder meters registered</p></div></div>
    <div className="table-scroll"><table><thead><tr><th>Feeder</th><th>Status</th><th>Customers online</th></tr></thead>
      <tbody>{feeders.map(item => {
        const children = meters.filter(meter => meter.kind === 'customer' && meter.feeder === item.id)
        return <tr key={item.id}>
          <td><button className="meter-link" onClick={() => onSelect(item.id)}>{item.id}</button>{item.label}</td>
          <td><Signal online={item.online} /></td>
          <td className="numeric">{children.filter(meter => meter.online).length} / {children.length}</td>
        </tr>
      })}</tbody></table></div>
  </section>
}

function RenameMeter({ meter, refresh }) {
  const [status, setStatus] = useState('')
  async function submit(event) {
    event.preventDefault()
    const label = new FormData(event.currentTarget).get('label')
    try {
      await api('/meters/' + meter.id, { method: 'PATCH', body: JSON.stringify({ label }) })
      setStatus('Meter label saved.')
      refresh()
    } catch (error) { setStatus(error.message) }
  }
  return <section className="panel form-panel">
    <div className="panel-head"><h2>Edit {meter.id}</h2></div>
    <form onSubmit={submit} className="panel-body">
      <label>Meter label<input name="label" defaultValue={meter.label} maxLength="80" required /></label>
      <button className="primary">Save label</button>
      {status && <p role="status">{status}</p>}
    </form>
  </section>
}

function TopUp() {
  const [provider, setProvider] = useState(null)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef()
  useEffect(() => { api('/payment-mode').then(item => setProvider(item.provider))
    .catch(error => { setFailed(true); setStatus(error.message) }) }, [])
  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const kobo = Math.round(Number(data.get('amount')) * 100)
    const email = String(data.get('email') || '')
    if (pending.current?.kobo !== kobo || pending.current?.email !== email) {
      pending.current = { kobo, email, reference: crypto.randomUUID() }
    }
    setBusy(true)
    setFailed(false)
    setStatus('')
    try {
      const result = await post('/payments', pending.current)
      if (result.checkout) { window.location.assign(result.checkout); return }
      pending.current = null
      setStatus('Test credit added to your meter.')
    } catch (error) { setFailed(true); setStatus(error.message) }
    finally { setBusy(false) }
  }
  return <section className="panel form-panel"><div className="panel-head"><div><h2>Add prepaid credit</h2>
    <p>{provider === 'paystack' ? 'Paystack test checkout' : 'Local test payment'} · Meter M001</p></div></div>
    <form className="panel-body" onSubmit={submit}>
      <label>Amount (NGN)<input name="amount" type="number" min="100" max="100000" step="0.01" defaultValue="1000" required /></label>
      {provider === 'paystack' && <label>Email<input name="email" type="email" required /></label>}
      <button className="primary" disabled={busy || !provider}>{busy ? 'Processing…' : 'Continue'}</button>
      {status && <p role="status" className={failed ? 'error' : ''}>{status}</p>}
    </form>
  </section>
}

function Tariffs() {
  const [current, error, reload] = usePoll('/tariffs')
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    try {
      await post('/tariffs', { base: Number(data.get('base')), peak: Number(data.get('peak')) })
      reload()
      setFailed(false)
      setStatus('New rates are in effect.')
    } catch (error) { setFailed(true); setStatus(error.message) }
  }
  return <section className="panel form-panel"><div className="panel-head"><div><h2>Time-of-day pricing</h2>
    <p>Peak hours are 17:00–22:00 WAT.</p></div></div>
    {error && <p role="alert" className="error panel-body">{error}</p>}
    {current.length > 1 && <form key={current[0].effective_at} className="panel-body" onSubmit={submit}>
      <label>Standard rate (kobo/kWh)<input name="base" type="number" min="1" max="100000" defaultValue={current[0].rate} required /></label>
      <label>Peak rate (kobo/kWh)<input name="peak" type="number" min="1" max="100000" defaultValue={current[1].rate} required /></label>
      <button className="primary">Save rates</button>
    </form>}
    {status && <p role="status" className={'panel-body ' + (failed ? 'error' : '')}>{status}</p>}
  </section>
}

function Ledger() {
  const [rows, error] = usePoll('/ledger')
  return <section className="panel"><div className="panel-head"><h2>Meter M001 ledger</h2></div>
    {error && <p role="alert" className="error panel-body">{error}</p>}
    <div className="table-scroll"><table><thead><tr><th>Transaction</th><th>Time (WAT)</th><th>Amount</th><th>Balance</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.reference}><td>{row.kind === 'usage' ? 'Electricity used' :
        row.kind === 'opening' ? 'Opening credit' : 'Credit purchase'}</td>
        <td>{dateTime.format(new Date(row.recorded_at))}</td><td className="numeric">{ngn(row.amount)}</td>
        <td className="numeric">{ngn(row.balance)}</td></tr>)}</tbody></table></div>
  </section>
}

function Workspace({ role, onLogout }) {
  const [page, setPage] = useState(menus[role][0])
  const [selection, setSelection] = useState('M001')
  const [logoutError, setLogoutError] = useState('')
  const customer = role === 'customer'
  const [meters, meterError, refreshMeters] = usePoll('/meters')
  const [alerts, alertError, refresh] = usePoll(customer ? null : '/alerts')
  const issues = alerts.filter(item => !item.resolved_at)
  const meter = meters.find(item => item.id === selection)
  const canResolve = role === 'technician' || role === 'admin'
  return <div className="workspace">
    <aside><Wordmark />
      <nav aria-label="Workspace pages">{menus[role].map(item =>
        <button key={item} aria-current={item === page ? 'page' : undefined} onClick={() => setPage(item)}>{item}</button>)}</nav>
      <div className="sidebar-bottom"><span className="role">{role} workspace</span>
        <button onClick={async () => {
          try { await api('/session', { method: 'DELETE' }); onLogout() }
          catch (error) { setLogoutError(error.message) }
        }}>Sign out</button>{logoutError && <span role="alert">{logoutError}</span>}</div>
    </aside>
    <div className="content">
      <header className="top"><span>East Bank / <strong>{page}</strong></span><span className="environment"><i /> Local simulator</span></header>
      <main>
        <div className="title"><div className="context">{customer ? 'CUSTOMER ACCOUNT' : 'OPERATIONS'}</div>
          <h1>{page === 'Overview' ? 'Grid overview' : page === 'Meters' ? 'Meters and feeders' : page}</h1>
        </div>
        {(meterError || alertError) && <p role="alert" className="error">{meterError || alertError}</p>}
        {['Overview', 'My meter'].includes(page) && <>
          <Summary meters={meters.filter(item => item.id.startsWith('M'))} issues={issues} customer={customer} />
          {customer && meter && (!meter.online || meter.balance <= 5000000) &&
            <p role="status" className="notice">{!meter.online ? 'Your meter is currently offline. ' : ''}
              {meter.balance <= 5000000 ? 'Your prepaid credit is low.' : ''}</p>}
          <div className={customer ? '' : 'overview-grid'}>
            <MeterChart meter={meter} />
            {!customer && <AlertList items={issues.slice(0, 4)} compact />}
          </div>
          {!customer && <FeederTable meters={meters} onSelect={id => { setSelection(id); setPage('Meters') }} />}
        </>}
        {page === 'Meters' && <>
          <MeterTable meters={meters} selected={selection} onSelect={setSelection} />
          <MeterChart meter={meter} />
          {role === 'admin' && meter && <RenameMeter key={meter.id} meter={meter} refresh={refreshMeters} />}
        </>}
        {['Alerts', 'Tickets'].includes(page) && <AlertList items={alerts} canResolve={canResolve} refresh={refresh} />}
        {page === 'Top up' && <TopUp />}
        {page === 'Transactions' && <Ledger />}
        {page === 'Tariffs' && <Tariffs />}
      </main>
    </div>
  </div>
}

function App() {
  const [role, setRole] = useState(undefined)
  useEffect(() => { api('/session').then(data => setRole(data.role)).catch(() => setRole(null)) }, [])
  if (role === undefined) return <div className="boot" role="status">Connecting to East Bank…</div>
  return role ? <Workspace role={role} onLogout={() => setRole(null)} /> : <Login onLogin={setRole} />
}

createRoot(document.getElementById('root')).render(<App />)
