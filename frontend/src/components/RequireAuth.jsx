import { Navigate, useLocation } from 'react-router-dom'

import { useAuth } from '../context/auth-context'
import { Loading } from './FeedStates'

/** Route guard. The API is fail-closed, so the UI is too. */
export default function RequireAuth({ children }) {
  const { user, checking } = useAuth()
  const location = useLocation()

  // Without this branch a reload would briefly redirect to /login while the
  // stored token is still being validated, losing the requested page.
  if (checking) return <Loading label="" />

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }

  return children
}
