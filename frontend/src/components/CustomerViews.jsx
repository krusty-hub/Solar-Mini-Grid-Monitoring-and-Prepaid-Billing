import React, { useEffect, useRef, useState } from 'react'
import { api, post, usePoll } from '../api'
import { dateTime, ngn } from '../utils'

export function TopUp({ onSuccess }) {
  const [provider, setProvider] = useState(null)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef()

  useEffect(() => {
    api('/payment-mode')
      .then(item => setProvider(item.provider))
      .catch(err => {
        setFailed(true)
        setStatus(err.message)
      })
  }, [])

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
      if (result.checkout) {
        window.location.assign(result.checkout)
        return
      }
      pending.current = null
      setStatus('Test credit added to your meter.')
      if (onSuccess) onSuccess()
    } catch (err) {
      setFailed(true)
      setStatus(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel form-panel">
      <div className="panel-head">
        <div>
          <h2>Add prepaid credit</h2>
          <p>{provider === 'paystack' ? 'Paystack test checkout' : 'Local test payment'} · Meter M001</p>
        </div>
      </div>
      <form className="panel-body" onSubmit={submit}>
        <label>
          Amount (NGN)
          <input name="amount" type="number" min="100" max="100000" step="0.01" defaultValue="1000" required />
        </label>
        {provider === 'paystack' && (
          <label>
            Email
            <input name="email" type="email" required />
          </label>
        )}
        <button className="primary" disabled={busy || !provider}>
          {busy ? 'Processing…' : 'Continue'}
        </button>
        {status && (
          <p role="status" className={failed ? 'error' : ''}>
            {status}
          </p>
        )}
      </form>
    </section>
  )
}

export function Ledger() {
  const [rows, error] = usePoll('/ledger')
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Meter M001 ledger</h2>
      </div>
      {error && (
        <p role="alert" className="error panel-body">
          {error}
        </p>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Time (WAT)</th>
              <th>Amount</th>
              <th>Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.reference}>
                <td>
                  {row.kind === 'usage'
                    ? 'Electricity used'
                    : row.kind === 'opening'
                      ? 'Opening credit'
                      : 'Credit purchase'}
                </td>
                <td>{dateTime.format(new Date(row.recorded_at))}</td>
                <td className="numeric">{ngn(row.amount)}</td>
                <td className="numeric">{ngn(row.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
