import { useEffect, useState } from 'react'
import { api, type DeviceState, type Health } from '../api'

export default function Dashboard() {
  const [health, setHealth] = useState<Health | null>(null)
  const [device, setDevice] = useState<DeviceState | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api<Health>('/health'), api<DeviceState>('/api/device')])
      .then(([h, d]) => {
        setHealth(h)
        setDevice(d)
      })
      .catch((err) => setError(String(err)))
  }, [])

  return (
    <>
      <h1>Dashboard</h1>
      {error && <p className="error">{error}</p>}
      <div className="tiles">
        <div className="card tile">
          <span className="muted">Server</span>
          <strong>{health ? (health.model_loaded ? 'Ready' : 'Model loading') : '—'}</strong>
        </div>
        <div className="card tile">
          <span className="muted">Camera</span>
          <strong>{device ? (device.paused ? 'Paused' : 'Active') : '—'}</strong>
        </div>
      </div>
    </>
  )
}
