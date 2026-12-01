import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { api, usePoll } from './api'
import { menus } from './utils'
import { Wordmark } from './components/Wordmark'
import { Login } from './components/Login'
import { Summary } from './components/Summary'
import { MeterChart } from './components/Chart'
import { AlertList } from './components/AlertList'
import { FeederTable, MeterTable, RenameMeter } from './components/MeterTable'
import { Ledger, TopUp } from './components/CustomerViews'
import { Tariffs } from './components/Tariffs'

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

  return (
    <div className="workspace">
      <aside>
        <Wordmark />
        <nav aria-label="Workspace pages">
          {menus[role].map(item => (
            <button key={item} aria-current={item === page ? 'page' : undefined} onClick={() => setPage(item)}>
              {item}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="role">{role} workspace</span>
          <button
            onClick={async () => {
              try {
                await api('/session', { method: 'DELETE' })
                onLogout()
              } catch (err) {
                setLogoutError(err.message)
              }
            }}
          >
            Sign out
          </button>
          {logoutError && <span role="alert">{logoutError}</span>}
        </div>
      </aside>
      <div className="content">
        <header className="top">
          <span>
            East Bank / <strong>{page}</strong>
          </span>
          <span className="environment">
            <i /> Local simulator
          </span>
        </header>
        <main>
          <div className="title">
            <div className="context">{customer ? 'CUSTOMER ACCOUNT' : 'OPERATIONS'}</div>
            <h1>{page === 'Overview' ? 'Grid overview' : page === 'Meters' ? 'Meters and feeders' : page}</h1>
          </div>
          {(meterError || alertError) && (
            <p role="alert" className="error">
              {meterError || alertError}
            </p>
          )}
          {['Overview', 'My meter'].includes(page) && (
            <>
              <Summary meters={meters.filter(item => item.id.startsWith('M'))} issues={issues} customer={customer} />
              {customer && meter && (!meter.online || meter.balance <= 5000000) && (
                <p role="status" className="notice">
                  {!meter.online ? 'Your meter is currently offline. ' : ''}
                  {meter.balance <= 5000000 ? 'Your prepaid credit is low. ' : ''}
                  {meter.balance <= 5000000 && (
                    <button className="meter-link" onClick={() => setPage('Top up')}>
                      Top up now
                    </button>
                  )}
                </p>
              )}
              <div className={customer ? '' : 'overview-grid'}>
                <MeterChart meter={meter} />
                {!customer && <AlertList items={issues.slice(0, 4)} compact />}
              </div>
              {!customer && (
                <FeederTable
                  meters={meters}
                  onSelect={id => {
                    setSelection(id)
                    setPage('Meters')
                  }}
                />
              )}
            </>
          )}
          {page === 'Meters' && (
            <>
              <MeterTable meters={meters} selected={selection} onSelect={setSelection} />
              <MeterChart meter={meter} />
              {role === 'admin' && meter && <RenameMeter key={meter.id} meter={meter} refresh={refreshMeters} />}
            </>
          )}
          {['Alerts', 'Tickets'].includes(page) && (
            <AlertList items={alerts} canResolve={canResolve} refresh={refresh} />
          )}
          {page === 'Top up' && <TopUp onSuccess={refreshMeters} />}
          {page === 'Transactions' && <Ledger />}
          {page === 'Tariffs' && <Tariffs />}
        </main>
      </div>
    </div>
  )
}

function App() {
  const [role, setRole] = useState(undefined)
  useEffect(() => {
    api('/session')
      .then(data => setRole(data.role))
      .catch(() => setRole(null))
  }, [])

  if (role === undefined) {
    return (
      <div className="boot" role="status">
        Connecting to East Bank…
      </div>
    )
  }
  return role ? <Workspace role={role} onLogout={() => setRole(null)} /> : <Login onLogin={setRole} />
}

createRoot(document.getElementById('root')).render(<App />)
