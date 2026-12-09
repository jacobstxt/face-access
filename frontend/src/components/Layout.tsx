import { Navigate, NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../auth/context'
import Loader from './Loader'

export default function Layout() {
  const { admin, serverDown, logout } = useAuth()
  const location = useLocation()

  if (admin === undefined) {
    return <Loader label={serverDown ? 'Cannot reach the server. Retrying…' : 'Loading…'} />
  }
  if (admin === null) return <Navigate to="/login" replace state={{ from: location.pathname }} />

  return (
    <div className="shell">
      <header className="topbar">
        <span className="brand">Face Access</span>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/people">People</NavLink>
          <NavLink to="/events">Access log</NavLink>
          <NavLink to="/admins">Admins</NavLink>
        </nav>
        <div className="user">
          <span className="muted">{admin.username}</span>
          <button onClick={logout}>Log out</button>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
