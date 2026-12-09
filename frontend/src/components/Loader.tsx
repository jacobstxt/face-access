import { useEffect, useState } from 'react'

const SHOW_AFTER_MS = 150

export default function Loader({ label = 'Loading…' }: { label?: string }) {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const id = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [])

  return (
    <div className="loader" role="status" aria-live="polite">
      {visible && (
        <>
          <span className="spinner" aria-hidden="true" />
          <span className="muted">{label}</span>
        </>
      )}
    </div>
  )
}
