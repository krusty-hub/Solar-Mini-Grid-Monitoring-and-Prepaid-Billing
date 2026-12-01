import React, { useState } from 'react'
import { post } from '../api'
import { menus } from '../utils'
import { Wordmark } from './Wordmark'

export function Login({ onLogin }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget))
    try {
      onLogin((await post('/session', values)).role)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <div className="login-brand">
        <Wordmark />
        <div className="sun-grid" aria-hidden="true" />
      </div>
      <div className="login-content">
        <form onSubmit={submit}>
          <div className="context">LOCAL SIMULATOR</div>
          <h1>Sign in</h1>
          <p>Choose a workspace and enter the password from local setup.</p>
          <label>
            Workspace
            <select name="role">
              {Object.keys(menus).map(role => (
                <option key={role} value={role}>
                  {role[0].toUpperCase() + role.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </main>
  )
}
