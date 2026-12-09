import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { listEvents, listPeople, type AccessEvent, type EventFilters, type Person } from '../api'
import FrameViewer, { FrameThumb } from '../components/FrameViewer'
import Loader from '../components/Loader'
import BackButton from '../components/BackButton'

const PAGE_SIZES = [10, 25, 50, 100]
const DEFAULT_PAGE_SIZE = 25
const REFRESH_MS = 10_000

function dayStart(date: string, addDays = 0): string {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + addDays)
  return d.toISOString()
}

function isRangeInvalid(params: URLSearchParams): boolean {
  const from = params.get('from')
  const to = params.get('to')
  return Boolean(from && to && from > to)
}

function filtersFrom(params: URLSearchParams): EventFilters {
  const result = params.get('result')
  const person = params.get('person')
  const from = params.get('from')
  const to = params.get('to')
  return {
    granted: result === 'granted' ? true : result === 'denied' ? false : undefined,
    person_id: person ? Number(person) : undefined,
    since: from ? dayStart(from) : undefined,
    until: to ? dayStart(to, 1) : undefined,
  }
}

export default function Events() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const sizeParam = Number(params.get('size'))
  const pageSize = PAGE_SIZES.includes(sizeParam) ? sizeParam : DEFAULT_PAGE_SIZE
  const query = params.toString()
  const rangeInvalid = isRangeInvalid(params)

  const [data, setData] = useState<{ total: number; items: AccessEvent[] } | null>(null)
  const [people, setPeople] = useState<Person[]>([])
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [viewing, setViewing] = useState<AccessEvent | null>(null)

  useEffect(() => {
    listPeople().then(setPeople).catch(() => setPeople([]))
  }, [])

  useEffect(() => {
    let cancelled = false
    const current = new URLSearchParams(query)
    if (isRangeInvalid(current)) return
    const filters = filtersFrom(current)
    listEvents(filters, pageSize, (page - 1) * pageSize)
      .then((d) => {
        if (cancelled) return
        setData(d)
        setError(null)
      })
      .catch((err) => !cancelled && setError(String(err.message ?? err)))
    return () => {
      cancelled = true
    }
  }, [query, page, pageSize, tick])

  useEffect(() => {
    if (page !== 1) return
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick((t) => t + 1)
    }, REFRESH_MS)
    return () => window.clearInterval(id)
  }, [page])

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }

  function resetFilters() {
    const next = new URLSearchParams()
    const size = params.get('size')
    if (size) next.set('size', size)
    setParams(next, { replace: true })
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1
  const hasFilters = ['result', 'person', 'from', 'to'].some((k) => params.has(k))

  return (
    <>
      <BackButton />
      <div className="page-header">
        <h1>Access log</h1>
        {page === 1 && <span className="muted live">Auto-refresh every {REFRESH_MS / 1000} s</span>}
      </div>

      <div className="filters">
        <label>
          Result
          <select value={params.get('result') ?? ''} onChange={(e) => setParam('result', e.target.value)}>
            <option value="">All</option>
            <option value="granted">Granted</option>
            <option value="denied">Denied</option>
          </select>
        </label>
        <label>
          Person
          <select value={params.get('person') ?? ''} onChange={(e) => setParam('person', e.target.value)}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={params.get('from') ?? ''}
            max={params.get('to') ?? undefined}
            onChange={(e) => setParam('from', e.target.value)}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={params.get('to') ?? ''}
            min={params.get('from') ?? undefined}
            onChange={(e) => setParam('to', e.target.value)}
          />
        </label>
        {hasFilters && (
          <button className="filters-reset" onClick={resetFilters}>
            Reset
          </button>
        )}
      </div>

      {rangeInvalid ? (
        <p className="error" role="alert">The “From” date must not be later than the “To” date.</p>
      ) : (
        error && <p className="error" role="alert">{error}</p>
      )}

      {rangeInvalid ? null : data === null ? (
        <Loader />
      ) : data.items.length === 0 ? (
        <div className="card empty">
          {page > 1 && data.total > 0 ? (
            <p>
              No events on this page. <button onClick={() => setParam('page', '')}>Go to first page</button>
            </p>
          ) : (
            <p>No events{hasFilters ? ' match these filters' : ' yet'}.</p>
          )}
        </div>
      ) : (
        <>
          <div className="card table-card">
            <table>
              <thead>
                <tr>
                  <th>Frame</th>
                  <th>Time</th>
                  <th>Person</th>
                  <th>Result</th>
                  <th className="num" title="Cosine distance to the closest enrolled face; lower is a closer match">
                    Distance
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((e) => (
                  <tr key={e.id}>
                    <td className="frame-cell">
                      <FrameThumb event={e} onOpen={() => setViewing(e)} />
                    </td>
                    <td>{new Date(e.time).toLocaleString()}</td>
                    <td>{e.person ?? <span className="muted">{e.granted ? 'Deleted person' : 'Unknown'}</span>}</td>
                    <td>
                      <span className={`badge ${e.granted ? 'ok' : 'bad'}`}>{e.granted ? 'Granted' : 'Denied'}</span>
                    </td>
                    <td className="num">{e.distance === null ? '—' : e.distance.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pager">
            <span className="muted">
              {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + data.items.length} of {data.total}
            </span>
            <label className="page-size">
              Rows per page
              <select
                value={pageSize}
                onChange={(e) => setParam('size', e.target.value === String(DEFAULT_PAGE_SIZE) ? '' : e.target.value)}
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button onClick={() => setParam('page', String(page - 1))} disabled={page <= 1}>
              Previous
            </button>
            <span>
              Page {page} of {pages}
            </span>
            <button onClick={() => setParam('page', String(page + 1))} disabled={page >= pages}>
              Next
            </button>
          </div>
        </>
      )}

      {viewing && <FrameViewer event={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
