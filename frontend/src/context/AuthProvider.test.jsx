
import { StrictMode } from 'react'

import {
  act,
  renderHook,
  waitFor,
} from '@testing-library/react'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { AuthProvider } from './AuthProvider'
import { useAuth } from '../hooks/useAuth'

import { registerAccount } from '../api/auth'

import {
  restoreSession,
  loginSession,
  logoutSession,
  getSessionGeneration,
  startSessionSynchronization,
  SessionChangedError,
} from '../api/session'

import {
  SESSION_EVENTS,
  publishSessionEvent,
} from '../api/sessionEvents'


vi.mock('../api/auth', () => ({
  registerAccount: vi.fn(),
}))


vi.mock('../api/session', () => ({
  restoreSession: vi.fn(),
  loginSession: vi.fn(),
  logoutSession: vi.fn(),
  getSessionGeneration: vi.fn(),
  startSessionSynchronization: vi.fn(),

  SessionChangedError: class extends Error {
    constructor() {
      super('The authentication session has changed.')
      this.name = 'SessionChangedError'
    }
  },
}))


const user = {
  id: 'test-user-id',
  full_name: 'Test User',
  email: 'test@example.com',
  is_active: true,
}


const credentials = {
  email: user.email,
  password: 'ExamplePassword123!',
}


const registrationDetails = {
  fullName: user.full_name,
  ...credentials,
}


function deferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}


function StrictWrapper({ children }) {
  return (
    <StrictMode>
      <AuthProvider>
        {children}
      </AuthProvider>
    </StrictMode>
  )
}


function renderAuth() {
  return renderHook(
    () => useAuth(),
    {
      wrapper: AuthProvider,
    }
  )
}


async function renderUnauthenticated() {
  const view = renderAuth()

  await waitFor(() => {
    expect(view.result.current.status)
      .toBe('unauthenticated')
  })

  return view
}


async function renderAuthenticated() {
  restoreSession.mockResolvedValue(user)

  const view = renderAuth()

  await waitFor(() => {
    expect(view.result.current.status)
      .toBe('authenticated')
  })

  return view
}


beforeEach(() => {
  vi.resetAllMocks()

  restoreSession.mockResolvedValue(null)
  loginSession.mockResolvedValue(user)
  logoutSession.mockResolvedValue(undefined)
  registerAccount.mockResolvedValue(user)
  getSessionGeneration.mockReturnValue(1)
})


// Session initialization

describe('Authentication initialization', () => {
  it('starts in the initializing state', async () => {
    const gate = deferred()

    restoreSession.mockReturnValue(gate.promise)

    const { result } = renderAuth()

    expect(result.current.status)
      .toBe('initializing')

    expect(result.current.isInitializing)
      .toBe(true)

    expect(result.current.isAuthenticated)
      .toBe(false)

    await act(async () => {
      gate.resolve(null)
    })
  })

  it('restores an authenticated user', async () => {
    const { result } =
      await renderAuthenticated()

    expect(result.current.user).toEqual(user)

    expect(result.current.isAuthenticated)
      .toBe(true)

    expect(result.current.isInitializing)
      .toBe(false)
  })

  it('handles an absent browser session', async () => {
    const { result } =
      await renderUnauthenticated()

    expect(result.current.user).toBeNull()

    expect(result.current.isAuthenticated)
      .toBe(false)
  })

  it('handles session restoration failures', async () => {
    restoreSession.mockRejectedValue(
      new Error('Server unavailable')
    )

    const { result } =
      await renderUnauthenticated()

    expect(result.current.error).toBeTruthy()

    expect(result.current.user).toBeNull()
  })

  it('starts session synchronization', async () => {
    await renderUnauthenticated()

    expect(startSessionSynchronization)
      .toHaveBeenCalled()
  })

  it('restores the session once under StrictMode', async () => {
    restoreSession.mockResolvedValue(user)

    const { result } = renderHook(
      () => useAuth(),
      {
        wrapper: StrictWrapper,
      }
    )

    await waitFor(() => {
      expect(result.current.isAuthenticated)
        .toBe(true)
    })

    expect(restoreSession)
      .toHaveBeenCalledTimes(1)
  })
})


// Login

describe('Authentication login', () => {
  it('authenticates the user successfully', async () => {
    const { result } =
      await renderUnauthenticated()

    await act(async () => {
      await result.current.login(credentials)
    })

    expect(loginSession)
      .toHaveBeenCalledWith(credentials)

    expect(result.current.user).toEqual(user)

    expect(result.current.isAuthenticated)
      .toBe(true)

    expect(result.current.error).toBeNull()
  })

  it('exposes the authenticating state', async () => {
    const { result } =
      await renderUnauthenticated()

    const gate = deferred()

    loginSession.mockReturnValue(gate.promise)

    let operation

    act(() => {
      operation =
        result.current.login(credentials)
    })

    expect(result.current.status)
      .toBe('authenticating')

    await act(async () => {
      gate.resolve(user)

      await operation
    })

    expect(result.current.status)
      .toBe('authenticated')
  })

  it('handles unsuccessful login', async () => {
    const { result } =
      await renderUnauthenticated()

    const error = new Error('Login failed')

    loginSession.mockRejectedValue(error)

    await act(async () => {
      await expect(
        result.current.login(credentials)
      ).rejects.toBe(error)
    })

    expect(result.current.status)
      .toBe('unauthenticated')

    expect(result.current.user).toBeNull()

    expect(result.current.error).toBeTruthy()
  })

  it('prevents duplicate login operations', async () => {
    const { result } =
      await renderUnauthenticated()

    const gate = deferred()

    loginSession.mockReturnValue(gate.promise)

    await act(async () => {
      const first =
        result.current.login(credentials)

      await expect(
        result.current.login(credentials)
      ).rejects.toThrow(
        'An authentication operation is already running.'
      )

      gate.resolve(user)

      await first
    })

    expect(loginSession)
      .toHaveBeenCalledTimes(1)
  })

  it('clears authentication errors', async () => {
    const { result } =
      await renderUnauthenticated()

    loginSession.mockRejectedValue(
      new Error('Login failed')
    )

    await act(async () => {
      await expect(
        result.current.login(credentials)
      ).rejects.toBeDefined()
    })

    act(() => {
      result.current.clearError()
    })

    expect(result.current.error).toBeNull()
  })
})


// Registration

describe('Account registration', () => {
  it('registers without automatically logging in', async () => {
    const { result } =
      await renderUnauthenticated()

    await act(async () => {
      await expect(
        result.current.register(
          registrationDetails
        )
      ).resolves.toEqual(user)
    })

    expect(registerAccount)
      .toHaveBeenCalledWith(
        registrationDetails
      )

    expect(loginSession)
      .not.toHaveBeenCalled()

    expect(result.current.isAuthenticated)
      .toBe(false)
  })

  it('handles registration failures', async () => {
    const { result } =
      await renderUnauthenticated()

    const error = new Error(
      'Registration failed'
    )

    registerAccount.mockRejectedValue(error)

    await act(async () => {
      await expect(
        result.current.register(
          registrationDetails
        )
      ).rejects.toBe(error)
    })

    expect(result.current.error).toBeTruthy()

    expect(result.current.user).toBeNull()
  })
})


// Logout

describe('Authentication logout', () => {
  it('clears the authenticated user', async () => {
    const { result } =
      await renderAuthenticated()

    await act(async () => {
      await result.current.logout()
    })

    expect(logoutSession)
      .toHaveBeenCalledTimes(1)

    expect(result.current.user).toBeNull()

    expect(result.current.status)
      .toBe('unauthenticated')

    expect(result.current.isAuthenticated)
      .toBe(false)
  })

  it('clears the user while logout is pending', async () => {
    const { result } =
      await renderAuthenticated()

    const gate = deferred()

    logoutSession.mockReturnValue(gate.promise)

    let operation

    act(() => {
      operation = result.current.logout()
    })

    expect(result.current.status)
      .toBe('signing-out')

    expect(result.current.user).toBeNull()

    await act(async () => {
      gate.resolve()

      await operation
    })
  })

  it('reports unconfirmed server logout', async () => {
    const { result } =
      await renderAuthenticated()

    logoutSession.mockRejectedValue(
      new Error('Network unavailable')
    )

    await act(async () => {
      await expect(
        result.current.logout()
      ).rejects.toBeDefined()
    })

    expect(result.current.status)
      .toBe('logout-failed')

    expect(result.current.user).toBeNull()

    expect(result.current.error)
      .toContain('server logout could not be confirmed')
  })

  it('supports retrying failed logout', async () => {
    const { result } =
      await renderAuthenticated()

    logoutSession.mockRejectedValueOnce(
      new Error('Network unavailable')
    )

    await act(async () => {
      await expect(
        result.current.logout()
      ).rejects.toBeDefined()
    })

    await act(async () => {
      await result.current.logout()
    })

    expect(result.current.status)
      .toBe('unauthenticated')

    expect(result.current.error).toBeNull()

    expect(logoutSession)
      .toHaveBeenCalledTimes(2)
  })
})


// Session invalidation

describe('Authentication invalidation', () => {
    it('does not display an error for initial session invalidation', async () => {
        const gate = deferred()
        restoreSession.mockReturnValue(gate.promise)
        const { result } = renderAuth()
        act(() => {
            publishSessionEvent(
                SESSION_EVENTS.INVALIDATED,
                { broadcast: false }
            )
        })
        await act(async () => {
            gate.resolve(null)
        })
        expect(result.current.user).toBeNull()
        expect(result.current.status)
        .toBe('unauthenticated')
        expect(result.current.error).toBeNull()
        expect(result.current.isAuthenticated)
        .toBe(false)
    })
  it('clears the user after session invalidation', async () => {
    const { result } =
      await renderAuthenticated()

    act(() => {
      publishSessionEvent(
        SESSION_EVENTS.INVALIDATED,
        { broadcast: false }
      )
    })

    expect(result.current.user).toBeNull()

    expect(result.current.status)
      .toBe('unauthenticated')

    expect(result.current.error).toBeTruthy()
  })

  it('ignores local login notifications', async () => {
    const { result } =
      await renderAuthenticated()

    act(() => {
      publishSessionEvent(
        SESSION_EVENTS.LOGIN,
        { broadcast: false }
      )
    })

    expect(result.current.user).toEqual(user)

    expect(result.current.isAuthenticated)
      .toBe(true)
  })

  it('does not accept a stale restoration result', async () => {
    const gate = deferred()

    restoreSession.mockReturnValue(gate.promise)

    const { result } = renderAuth()

    act(() => {
      publishSessionEvent(
        SESSION_EVENTS.INVALIDATED,
        { broadcast: false }
      )
    })

    await act(async () => {
      gate.resolve(user)
    })

    expect(result.current.user).toBeNull()

    expect(result.current.status)
      .toBe('unauthenticated')
  })

  it('rejects registration after a session change', async () => {
    const { result } =
      await renderUnauthenticated()

    const gate = deferred()

    registerAccount.mockReturnValue(gate.promise)

    await act(async () => {
      const operation = result.current.register(
        registrationDetails
      )

      const rejection = expect(operation)
        .rejects.toBeInstanceOf(
          SessionChangedError
        )

      getSessionGeneration.mockReturnValue(2)

      gate.resolve(user)

      await rejection
    })
  })
})
