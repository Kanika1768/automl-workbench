
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { AuthContext } from './AuthContext'

import { registerAccount } from '../api/auth'

import {
  restoreSession,
  loginSession,
  logoutSession,
  getSessionGeneration,
  SessionChangedError,
  startSessionSynchronization,
} from '../api/session'

import {
  SESSION_EVENTS,
  subscribeToSessionEvents,
} from '../api/sessionEvents'

import { getApiErrorMessage } from '../api/errors'


export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)

  const [status, setStatus] = useState(
    'initializing'
  )

  const [error, setError] = useState(null)

  const operationRef = useRef(0)
  const busyRef = useRef(false)
  const restoreRef = useRef(null)
  const initializingRef = useRef(true)


  useEffect(() => {
    let active = true

    startSessionSynchronization()

    const unsubscribe = subscribeToSessionEvents(
      ({ type, remote }) => {
        if (remote) {
          initializingRef.current = false
          operationRef.current += 1

          setUser(null)
          setStatus('unauthenticated')

          setError(
            'Your session changed in another tab. Please sign in again.'
          )

          return
        }

        if (
            type === SESSION_EVENTS.INVALIDATED &&
            !busyRef.current
        ) {
            const wasInitializing = initializingRef.current
            operationRef.current += 1
            initializingRef.current = false
            setUser(null)
            setStatus('unauthenticated')
            setError(
                wasInitializing
                ? null
                : 'Your session is no longer valid. Please sign in again.'
            )
        }
      }
    )

    const operation = operationRef.current

    if (!restoreRef.current) {
      restoreRef.current = restoreSession()
    }

    restoreRef.current
      .then((restoredUser) => {
        if (
          !active ||
          operation !== operationRef.current
        ) {
          return
        }
        initializingRef.current = false
        setError(null)

        setUser(restoredUser)

        setStatus(
          restoredUser
            ? 'authenticated'
            : 'unauthenticated'
        )
      })
      .catch((restoreError) => {
        if (!active) {
            return
        }
        if (operation !== operationRef.current) {
            return
        }
        initializingRef.current = false
        setUser(null)
        setStatus('unauthenticated')
        if (!(restoreError instanceof SessionChangedError)) {
            setError(
                getApiErrorMessage(
                    restoreError,
                    'Unable to restore your session.'
                )
            )
        }
    })
    return () => {
      active = false

      unsubscribe()
    }
  }, [])


  const login = useCallback(async (credentials) => {
    if (busyRef.current) {
      throw new Error(
        'An authentication operation is already running.'
      )
    }

    busyRef.current = true

    const operation = ++operationRef.current

    setError(null)
    setUser(null)
    setStatus('authenticating')

    try {
      const authenticatedUser =
        await loginSession(credentials)

      if (operation !== operationRef.current) {
        throw new SessionChangedError()
      }

      setUser(authenticatedUser)
      setStatus('authenticated')

      return authenticatedUser
    } catch (loginError) {
      if (operation === operationRef.current) {
        initializingRef.current = false
        setUser(null)
        setStatus('unauthenticated')

        setError(
          getApiErrorMessage(
            loginError,
            'Unable to sign in.'
          )
        )
      }

      throw loginError
    } finally {
      busyRef.current = false
    }
  }, [])


  const register = useCallback(async (details) => {
    if (busyRef.current) {
      throw new Error(
        'An authentication operation is already running.'
      )
    }

    busyRef.current = true

    const operation = ++operationRef.current

    const generation = getSessionGeneration()

    setError(null)

    try {
      const account = await registerAccount(details)

      if (
        operation !== operationRef.current ||
        generation !== getSessionGeneration()
      ) {
        throw new SessionChangedError()
      }

      return account
    } catch (registerError) {
      if (operation === operationRef.current) {
        setError(
          getApiErrorMessage(
            registerError,
            'Unable to create your account.'
          )
        )
      }

      throw registerError
    } finally {
      busyRef.current = false
    }
  }, [])


  const logout = useCallback(async () => {
    if (busyRef.current) {
      throw new Error(
        'An authentication operation is already running.'
      )
    }

    busyRef.current = true

    const operation = ++operationRef.current

    setUser(null)
    setError(null)
    setStatus('signing-out')

    try {
      await logoutSession()

      if (operation === operationRef.current) {
        setStatus('unauthenticated')
      }
    } catch (logoutError) {
      if (operation === operationRef.current) {
        setStatus('logout-failed')

        setError(
          'You have been signed out locally, but server logout could not be confirmed. Please retry logout.'
        )
      }

      throw logoutError
    } finally {
      busyRef.current = false
    }
  }, [])


  const clearError = useCallback(() => {
    setError(null)
  }, [])


  const value = useMemo(
    () => ({
      user,
      status,
      error,

      isAuthenticated:
        status === 'authenticated' && user !== null,

      isInitializing:
        status === 'initializing',

      login,
      register,
      logout,
      clearError,
    }),

    [
      user,
      status,
      error,
      login,
      register,
      logout,
      clearError,
    ]
  )


  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
