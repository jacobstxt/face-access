import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, UNAUTHORIZED_EVENT, type Admin } from '../api'
import { AuthContext } from './context'

const RETRY_MS = 3000

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null | undefined>(undefined)
  const [serverDown, setServerDown] = useState(false)

  useEffect(() => {
    let timer: number | undefined

    const check = () => {
      api<Admin>('/api/auth/me')
        .then((me) => {
          setServerDown(false)
          setAdmin(me)
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            setServerDown(false)
            setAdmin(null)
          } else {
            setServerDown(true)
            timer = window.setTimeout(check, RETRY_MS)
          }
        })
    }
    check()

    const onUnauthorized = () => setAdmin(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const me = await api<Admin>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    })
    setAdmin(me)
  }, [])

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } finally {
      setAdmin(null)
    }
  }, [])

  const value = useMemo(() => ({ admin, serverDown, login, logout }), [admin, serverDown, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
