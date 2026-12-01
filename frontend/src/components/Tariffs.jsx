import React, { useState } from 'react'
import { post, usePoll } from '../api'

export function Tariffs() {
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
    } catch (err) {
      setFailed(true)
      setStatus(err.message)
    }
  }

  return (
    <section className="panel form-panel">
      <div className="panel-head">
        <div>
          <h2>Time-of-day pricing</h2>
          <p>Peak hours are 17:00–22:00 WAT.</p>
        </div>
      </div>
      {error && (
        <p role="alert" className="error panel-body">
          {error}
        </p>
      )}
      {current.length > 1 && (
        <form key={current[0].effective_at} className="panel-body" onSubmit={submit}>
          <label>
            Standard rate (kobo/kWh)
            <input name="base" type="number" min="1" max="100000" defaultValue={current[0].rate} required />
          </label>
          <label>
            Peak rate (kobo/kWh)
            <input name="peak" type="number" min="1" max="100000" defaultValue={current[1].rate} required />
          </label>
          <button className="primary">Save rates</button>
        </form>
      )}
      {status && (
        <p role="status" className={'panel-body ' + (failed ? 'error' : '')}>
          {status}
        </p>
      )}
    </section>
  )
}
