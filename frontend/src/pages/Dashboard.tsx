import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  api,
  getDevice,
  listEvents,
  listPeople,
  setPaused,
  type AccessEvent,
  type DeviceState,
  type Health,
} from '../api'
import FrameViewer, { FrameThumb } from '../components/FrameViewer'
import Loader from '../components/Loader'

const REFRESH_MS = 10_000
const RECENT = 8

type Stats = { total: number; granted: number; denied: number; people: number }

function todayStart(): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

async function loadStats(): Promise<Stats> {
  const since = todayStart()
  const [all, granted, people] = await Promise.all([
    listEvents({ since }, 1, 0),
    listEvents({ since, granted: true }, 1, 0),
    listPeople(),
  ])
  return { total: all.total, granted: granted.total, denied: all.total - granted.total, people: people.length }
}

export default function Dashboard() {
  const [health, setHealth] = useState<Health | null>(null)
  const [device, setDevice] = useState<DeviceState | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [recent, setRecent] = useState<AccessEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [switching, setSwitching] = useState(false)
  const [viewing, setViewing] = useState<AccessEvent | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([api<Health>('/health'), getDevice(), loadStats(), listEvents({}, RECENT, 0)])
      .then(([h, d, s, e]) => {
        if (cancelled) return
        setHealth(h)
        setDevice(d)
        setStats(s)
        setRecent(e.items)
        setError(null)
      })
      .catch((err) => !cancelled && setError(String(err.message ?? err)))
    return () => {
      cancelled = true
    }
  }, [tick])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1)
    }, REFRESH_MS)
    return () => window.clearInterval(id)
  }, [])

  async function toggleCamera() {
    if (!device) return
    setSwitching(true)
    try {
      setDevice(await setPaused(!device.paused))
    } catch (err) {
      setError(String((err as Error).message))
    } finally {
      setSwitching(false)
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>Dashboard</h1>
        <span className="muted live">Auto-refresh every {REFRESH_MS / 1000} s</span>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {recent === null && !error ? (
        <Loader />
      ) : (
        <>
          <div className="tiles">
            <div className="card tile">
              <span className="muted">Server</span>
              <strong>
                <span className={`dot ${health?.model_loaded ? 'ok' : 'warn'}`} />
                {health ? (health.model_loaded ? 'Ready' : 'Model loading') : '—'}
              </strong>
            </div>

            <div className="card tile camera-tile">
              <span className="muted">Camera</span>
              <strong>
                <span className={`dot ${device?.paused ? 'warn' : 'ok'}`} />
                {device ? (device.paused ? 'Paused' : 'Active') : '—'}
              </strong>
              {device && (
                <button className={device.paused ? 'primary' : ''} onClick={toggleCamera} disabled={switching}>
                  {switching ? '…' : device.paused ? 'Resume' : 'Pause'}
                </button>
              )}
              {device?.paused && <small className="muted">Frames are ignored. The camera checks every 30 s whether it was resumed.</small>}
            </div>

            <Link to="/people" className="card tile tile-link">
              <span className="muted">Enrolled people</span>
              <strong>{stats?.people ?? '—'}</strong>
            </Link>

            <Link to={`/events?from=${localDate()}`} className="card tile tile-link">
              <span className="muted">Attempts today</span>
              <strong>{stats?.total ?? '—'}</strong>
              {stats && stats.total > 0 && (
                <small>
                  <span className="text-ok">{stats.granted} granted</span> · <span className="text-bad">{stats.denied} denied</span>
                </small>
              )}
            </Link>
          </div>

          <div className="section-header">
            <h2>Recent events</h2>
            <Link to="/events">Open access log →</Link>
          </div>

          {recent === null ? null : recent.length === 0 ? (
            <div className="card empty">
              <p>No events yet.</p>
            </div>
          ) : (
            <div className="card table-card">
              <table>
                <tbody>
                  {recent.map((e) => (
                    <tr key={e.id}>
                      <td className="frame-cell">
                        <FrameThumb event={e} onOpen={() => setViewing(e)} />
                      </td>
                      <td>{new Date(e.time).toLocaleString()}</td>
                      <td>{e.person ?? <span className="muted">{e.granted ? 'Deleted person' : 'Unknown'}</span>}</td>
                      <td>
                        <span className={`badge ${e.granted ? 'ok' : 'bad'}`}>{e.granted ? 'Granted' : 'Denied'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {viewing && <FrameViewer event={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function localDate(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
