import { useEffect, useRef, useState } from 'react'

export async function api(path, options = {}) {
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

export function post(path, body) {
  return api(path, { method: 'POST', body: JSON.stringify(body) })
}

export function usePoll(path, interval = 5000) {
  const [data, setData] = useState([])
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const prevPath = useRef(path)

  useEffect(() => {
    if (prevPath.current !== path) {
      setData([])
      prevPath.current = path
    }
    setError('')
    if (!path) return
    let alive = true
    let timer
    async function poll() {
      try {
        const result = await api(path)
        if (alive) {
          setData(result)
          setError('')
        }
      } catch (err) {
        if (alive) setError(err.message)
      } finally {
        if (alive) timer = setTimeout(poll, interval)
      }
    }
    poll()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [path, interval, refresh])

  return [data, error, () => setRefresh(count => count + 1)]
}
