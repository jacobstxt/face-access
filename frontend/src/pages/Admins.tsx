import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  changeAdminPassword,
  createAdmin,
  deleteAdmin,
  listAdmins,
  MAX_USERNAME_LEN,
  MIN_PASSWORD_LEN,
  passwordProblem,
  type AdminAccount,
} from '../api'
import { useAuth } from '../auth/context'
import BackButton from '../components/BackButton'
import Loader from '../components/Loader'

export default function Admins() {
  const { admin: me } = useAuth()
  const [admins, setAdmins] = useState<AdminAccount[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const reload = useCallback(() => {
    listAdmins()
      .then((list) => {
        setAdmins(list)
        setError(null)
      })
      .catch((err) => setError(String(err.message ?? err)))
  }, [])

  useEffect(reload, [reload])

  async function onDelete(admin: AdminAccount) {
    if (!window.confirm(`Delete admin ${admin.username}? They will be signed out and lose access.`)) return
    try {
      await deleteAdmin(admin.id)
      setNotice(null)
      reload()
    } catch (err) {
      setError(String((err as Error).message))
    }
  }

  return (
    <>
      <BackButton />
      <div className="page-header">
        <h1>Admins</h1>
        {!adding && (
          <button className="primary" onClick={() => setAdding(true)}>
            Add admin
          </button>
        )}
      </div>

      {adding && (
        <AddAdminForm
          onDone={(username) => {
            setAdding(false)
            setNotice(`Admin ${username} created`)
            reload()
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {notice && <p className="muted" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {admins === null ? (
        <Loader />
      ) : (
        <div className="card table-card">
          <table>
            <thead>
              <tr>
                <th>Username</th>
                <th>Added</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {admins.map((a) => {
                const self = a.id === me?.id
                const open = editing === a.id
                return (
                  <AdminRow
                    key={a.id}
                    admin={a}
                    self={self}
                    open={open}
                    onToggle={() => setEditing(open ? null : a.id)}
                    onChanged={() => {
                      setEditing(null)
                      setNotice(`Password for ${a.username} changed`)
                    }}
                    onDelete={() => onDelete(a)}
                  />
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function AddAdminForm({ onDone, onCancel }: { onDone: (username: string) => void; onCancel: () => void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const name = username.trim()
    if (/\s/.test(name)) return setError('Username must not contain spaces')
    const problem = passwordProblem(password, repeat)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      await createAdmin(name, password)
      onDone(name)
    } catch (err) {
      setError(String((err as Error).message))
      setBusy(false)
    }
  }

  return (
    <form className="card enroll" onSubmit={onSubmit}>
      <h2>New admin</h2>
      <label>
        Username
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={MAX_USERNAME_LEN}
          autoComplete="off"
          required
          autoFocus
          disabled={busy}
        />
      </label>
      <label>
        Password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required disabled={busy} />
      </label>
      <label>
        Repeat password
        <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required disabled={busy} />
      </label>
      <small className="muted">At least {MIN_PASSWORD_LEN} characters.</small>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !username.trim()}>
          {busy ? 'Creating…' : 'Create'}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </form>
  )
}

type RowProps = {
  admin: AdminAccount
  self: boolean
  open: boolean
  onToggle: () => void
  onChanged: () => void
  onDelete: () => void
}

function AdminRow({ admin, self, open, onToggle, onChanged, onDelete }: RowProps) {
  return (
    <>
      <tr>
        <td>
          {admin.username} {self && <span className="badge ok">you</span>}
        </td>
        <td className="muted">{new Date(admin.created_at).toLocaleDateString()}</td>
        <td className="row-actions">
          <button onClick={onToggle} aria-expanded={open}>
            {open ? 'Close' : 'Change password'}
          </button>
          <button className="danger" onClick={onDelete} disabled={self} title={self ? 'You cannot delete your own account' : undefined}>
            Delete
          </button>
        </td>
      </tr>
      {open && (
        <tr className="subrow">
          <td colSpan={3}>
            <PasswordForm adminId={admin.id} self={self} onDone={onChanged} />
          </td>
        </tr>
      )}
    </>
  )
}

function PasswordForm({ adminId, self, onDone }: { adminId: number; self: boolean; onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const problem = passwordProblem(password, repeat)
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      await changeAdminPassword(adminId, password, self ? current : undefined)
      onDone()
    } catch (err) {
      setError(String((err as Error).message))
      setBusy(false)
    }
  }

  return (
    <form className="add-photos password-form" onSubmit={onSubmit}>
      {self && (
        <label>
          Current password
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required autoFocus disabled={busy} />
        </label>
      )}
      <label>
        New password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required autoFocus={!self} disabled={busy} />
      </label>
      <label>
        Repeat new password
        <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required disabled={busy} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save password'}
        </button>
      </div>
    </form>
  )
}
