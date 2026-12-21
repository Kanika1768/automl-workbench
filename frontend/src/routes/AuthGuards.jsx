
import {
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'

import { useAuth } from '../hooks/useAuth'

import { AuthStatusScreen } from '../components/auth/AuthStatusScreen'


function requiresStatusScreen(status) {
  return [
    'initializing',
    'signing-out',
    'logout-failed',
  ].includes(status)
}


function getSafeReturnPath(path) {
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    /[\\\s]/.test(path)
  ) {
    return '/'
  }

  const destination = new URL(
    path,
    window.location.origin
  )

  if (
    destination.origin !== window.location.origin
  ) {
    return '/'
  }

  const pathname = destination.pathname.toLowerCase()

  if (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/register' ||
    pathname.startsWith('/register/')
  ) {
    return '/'
  }

  return (
    destination.pathname +
    destination.search +
    destination.hash
  )
}


export function ProtectedRoute() {
  const {
    status,
    isAuthenticated,
  } = useAuth()

  const location = useLocation()


  if (requiresStatusScreen(status)) {
    return <AuthStatusScreen />
  }


  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from:
            location.pathname +
            location.search +
            location.hash,
        }}
      />
    )
  }


  return <Outlet />
}


export function PublicOnlyRoute() {
  const {
    status,
    isAuthenticated,
  } = useAuth()

  const location = useLocation()


  if (requiresStatusScreen(status)) {
    return <AuthStatusScreen />
  }


  if (isAuthenticated) {
    return (
      <Navigate
        to={getSafeReturnPath(
          location.state?.from
        )}
        replace
      />
    )
  }


  return <Outlet />
}
