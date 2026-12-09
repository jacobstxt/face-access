import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { addPhotos, deletePerson, enrollPerson, listPeople, MAX_NAME_LEN, MAX_PHOTOS, type Person } from '../api'
import PhotoPicker from '../components/PhotoPicker'
import Loader from '../components/Loader'
import BackButton from '../components/BackButton'

export default function People() {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enrolling, setEnrolling] = useState(false)
  const [addingTo, setAddingTo] = useState<number | null>(null)

  const reload = useCallback(() => {
    listPeople()
      .then((list) => {
        setPeople(list)
        setError(null)
      })
      .catch((err) => setError(String(err.message ?? err)))
  }, [])

  useEffect(reload, [reload])

  async function onDelete(person: Person) {
    if (!window.confirm(`Delete ${person.name}? Their face data will be removed and they will no longer get access.`)) return
    try {
      await deletePerson(person.id)
      reload()
    } catch (err) {
      setError(String((err as Error).message))
    }
  }

  return (
    <>
      <BackButton />
      <div className="page-header">
        <h1>People</h1>
        {!enrolling && (
          <button className="primary" onClick={() => setEnrolling(true)}>
            Add person
          </button>
        )}
      </div>

      {enrolling && (
        <EnrollForm
          onDone={() => {
            setEnrolling(false)
            reload()
          }}
          onCancel={() => setEnrolling(false)}
        />
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {people === null ? (
        <Loader />
      ) : people.length === 0 ? (
        <div className="card empty">
          <p>No one is enrolled yet.</p>
          <p className="muted">Add a person with 1–{MAX_PHOTOS} photos of their face to grant them access.</p>
        </div>
      ) : (
        <div className="card table-card">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th className="num">Photos</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <PersonRow
                  key={p.id}
                  person={p}
                  adding={addingTo === p.id}
                  onAddPhotos={() => setAddingTo(addingTo === p.id ? null : p.id)}
                  onPhotosAdded={() => {
                    setAddingTo(null)
                    reload()
                  }}
                  onDelete={() => onDelete(p)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function EnrollForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (photos.length === 0) {
      setError('Add at least one photo')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await enrollPerson(name.trim(), photos)
      onDone()
    } catch (err) {
      setError(String((err as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card enroll" onSubmit={onSubmit}>
      <h2>New person</h2>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={MAX_NAME_LEN} required autoFocus disabled={busy} />
      </label>
      <div className="field">
        <span>Photos</span>
        <PhotoPicker files={photos} onChange={setPhotos} max={MAX_PHOTOS} disabled={busy} />
        <small className="muted">One face per photo, looking at the camera. Several angles and lighting conditions improve recognition.</small>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !name.trim()}>
          {busy ? 'Processing…' : 'Enroll'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  )
}

type RowProps = {
  person: Person
  adding: boolean
  onAddPhotos: () => void
  onPhotosAdded: () => void
  onDelete: () => void
}

function PersonRow({ person, adding, onAddPhotos, onPhotosAdded, onDelete }: RowProps) {
  return (
    <>
      <tr>
        <td>{person.name}</td>
        <td className="num">{person.embeddings}</td>
        <td className="muted">{new Date(person.created_at).toLocaleDateString()}</td>
        <td className="row-actions">
          <button onClick={onAddPhotos} aria-expanded={adding}>
            {adding ? 'Close' : 'Add photos'}
          </button>
          <button className="danger" onClick={onDelete}>
            Delete
          </button>
        </td>
      </tr>
      {adding && (
        <tr className="subrow">
          <td colSpan={4}>
            <AddPhotosPanel personId={person.id} onDone={onPhotosAdded} />
          </td>
        </tr>
      )}
    </>
  )
}

function AddPhotosPanel({ personId, onDone }: { personId: number; onDone: () => void }) {
  const [photos, setPhotos] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function upload() {
    setBusy(true)
    setError(null)
    try {
      await addPhotos(personId, photos)
      onDone()
    } catch (err) {
      setError(String((err as Error).message))
      setBusy(false)
    }
  }

  return (
    <div className="add-photos">
      <PhotoPicker files={photos} onChange={setPhotos} max={MAX_PHOTOS} disabled={busy} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" onClick={upload} disabled={busy || photos.length === 0}>
          {busy ? 'Processing…' : photos.length ? `Upload ${photos.length} photo${photos.length === 1 ? '' : 's'}` : 'Upload photos'}
        </button>
      </div>
    </div>
  )
}
