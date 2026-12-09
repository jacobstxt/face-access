import { useEffect, useMemo, useRef } from 'react'

type Props = {
  files: File[]
  onChange: (files: File[]) => void
  max: number
  disabled?: boolean
}

export default function PhotoPicker({ files, onChange, max, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])

  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    onChange([...files, ...picked].slice(0, max))
    e.target.value = ''
  }

  return (
    <div className="photo-picker">
      {files.map((f, i) => (
        <figure key={urls[i]} className="thumb">
          <img src={urls[i]} alt={f.name} />
          <button
            type="button"
            className="thumb-remove"
            onClick={() => onChange(files.filter((_, j) => j !== i))}
            disabled={disabled}
            aria-label={`Remove ${f.name}`}
          >
            ×
          </button>
        </figure>
      ))}

      {files.length < max && (
        <button type="button" className="thumb thumb-add" onClick={() => inputRef.current?.click()} disabled={disabled}>
          <span aria-hidden="true">+</span>
          <small>{files.length}/{max}</small>
        </button>
      )}

      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={onPick} />
    </div>
  )
}
