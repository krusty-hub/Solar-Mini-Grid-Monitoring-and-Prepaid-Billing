import React, { useEffect, useRef, useState } from 'react'
import { usePoll } from '../api'
import { time, volt } from '../utils'

function Chart({ points, field }) {
  const canvas = useRef(null)
  const latest = points.at(-1)

  useEffect(() => {
    if (!canvas.current || points.length < 2) return
    const node = canvas.current
    function draw() {
      const width = node.clientWidth
      const height = node.clientHeight
      if (!width || !height) return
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
      const left = 42
      const right = width - 14
      const bottom = height - 32
      const top = 12
      const x = index => left + ((allTimes[index] - allTimes[0]) / (span || 1)) * (right - left)
      const y = value => bottom - ((value - min) / (max - min)) * (bottom - top)

      ctx.font = '11px ui-monospace, monospace'
      ctx.fillStyle = '#687971'
      ctx.strokeStyle = '#e4eae4'
      for (let index = 0; index <= 4; index++) {
        const value = min + ((max - min) * index) / 4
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
        const px = left + ((right - left) * index) / labels
        ctx.textAlign = index === 0 ? 'left' : index === labels ? 'right' : 'center'
        ctx.fillText(time.format(new Date(allTimes[0] + (span * index) / labels)), px, height - 8)
      }
      ctx.beginPath()
      values.forEach((value, index) => (index ? ctx.lineTo(x(index), y(value)) : ctx.moveTo(x(index), y(value))))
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
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={`Recent readings. Latest value ${volt(latest[field])} ${unit}.`}
    />
  )
}

export function MeterChart({ meter }) {
  const [field, setField] = useState('voltage_mv')
  const [points, error] = usePoll(meter ? '/meters/' + meter.id + '/history' : null)
  return (
    <section className="panel chart">
      <div className="panel-head">
        <div>
          <h2>Meter readings</h2>
          <p>{meter ? meter.id + ' / ' + meter.label : 'No meter selected'} · WAT</p>
        </div>
        <div className="switch" aria-label="Measurement">
          {[
            ['voltage_mv', 'Voltage'],
            ['current_ma', 'Current'],
          ].map(([value, label]) => (
            <button key={value} aria-pressed={field === value} onClick={() => setField(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="panel-body">
        {error ? (
          <p role="alert" className="error">
            {error}
          </p>
        ) : (
          <Chart points={points} field={field} />
        )}
      </div>
    </section>
  )
}
