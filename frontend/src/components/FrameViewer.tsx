import { useEffect, useState } from 'react'
import { eventFrameUrl, type AccessEvent } from '../api'

export function FrameThumb({ event, onOpen }: { event: AccessEvent; onOpen: () => void }) {
  const [failed, setFailed] = useState(false)

  if (!event.has_frame || failed) {
    return <span className="frame-missing" title="Frame is not available">—</span>
  }

  return (
    <button className="frame-thumb" onClick={onOpen} aria-label="Open frame">
      <img src={eventFrameUrl(event.id)} alt="" loading="lazy" onError={() => setFailed(true)} />
    </button>
  )
}

export default function FrameViewer({ event, onClose }: { event: AccessEvent; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Event frame">
      <figure className="viewer" onClick={(e) => e.stopPropagation()}>
        <img src={eventFrameUrl(event.id)} alt={`Frame of event ${event.id}`} />
        <figcaption>
          <span className={`badge ${event.granted ? 'ok' : 'bad'}`}>{event.granted ? 'Granted' : 'Denied'}</span>
          <span>{event.person ?? 'Unknown'}</span>
          <span className="muted">{new Date(event.time).toLocaleString()}</span>
          <button onClick={onClose} autoFocus>
            Close
          </button>
        </figcaption>
      </figure>
    </div>
  )
}
