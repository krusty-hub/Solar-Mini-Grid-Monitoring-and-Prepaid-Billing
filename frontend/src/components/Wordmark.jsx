import React from 'react'

export function Wordmark() {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>
        East Bank<small>MINI-GRID</small>
      </span>
    </div>
  )
}

export function Signal({ online }) {
  return (
    <span className="signal">
      <i className={online ? 'green' : 'orange'} />
      {online ? 'Online' : 'Offline'}
    </span>
  )
}
