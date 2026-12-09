import { useEffect, useMemo, useRef, useState } from 'react'
import { MAX_PHOTO_BYTES } from '../api'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

type Props = {
  files: File[]
  onChange: (files: File[]) => void
  max: number
  disabled?: boolean
}

export default function PhotoPicker({ files, onChange, max, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files])
  const [warnings, setWarnings] = useState<string[]>([])

  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? [])
    e.target.value = ''

    const problems: string[] = []
    const valid = picked.filter((f) => {
      if (!ACCEPTED_TYPES.includes(f.type)) {
        problems.push(`${f.name}: only JPEG, PNG or WebP images are accepted`)
        return false
      }
      if (f.size === 0) {
        problems.push(`${f.name}: file is empty`)
        return false
      }
      if (f.size > MAX_PHOTO_BYTES) {
        problems.push(`${f.name}: file is larger than ${MAX_PHOTO_BYTES / (1024 * 1024)} MB`)
        return false
      }
      return true
    })

    const room = max - files.length
    if (valid.length > room) {
      problems.push(`Only ${max} photos are allowed; ${valid.length - room} skipped`)
    }

    setWarnings(problems)
    onChange([...files, ...valid.slice(0, room)])
  }

  function remove(index: number) {
    setWarnings([])
    onChange(files.filter((_, j) => j !== index))
  }

  return (
    <>
      <div className="photo-picker">
        {files.map((f, i) => (
          <figure key={urls[i]} className="thumb">
            <img src={urls[i]} alt={f.name} />
            <button
              type="button"
              className="thumb-remove"
              onClick={() => remove(i)}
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

        <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(',')} multiple hidden onChange={onPick} />
      </div>

      {warnings.length > 0 && (
        <ul className="warnings" role="alert">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </>
  )
}
