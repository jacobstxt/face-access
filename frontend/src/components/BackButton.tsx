import { useLocation, useNavigate } from 'react-router'

export default function BackButton() {
  const navigate = useNavigate()
  const location = useLocation()
  const hasHistory = location.key !== 'default'

  return (
    <button className="back-button" onClick={() => (hasHistory ? navigate(-1) : navigate('/'))}>
      ← Back
    </button>
  )
}
