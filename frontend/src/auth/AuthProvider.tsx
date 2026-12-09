import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, UNAUTHORIZED_EVENT, type Admin } from '../api'
import { AuthContext } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null | undefined>(undefined)

  useEffect(() => {
    api<Admin>('/api/auth/me')
      .then(setAdmin)
      .catch(() => setAdmin(null))

    const onUnauthorized = () => setAdmin(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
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

  const value = useMemo(() => ({ admin, login, logout }), [admin, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
