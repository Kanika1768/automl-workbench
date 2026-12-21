
import axios from 'axios'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  loginAccount,
  refreshAccount,
  logoutAccount,
  getCurrentUser,
} from './auth'

import {
  getAccessToken,
  setAccessToken,
} from './tokenStore'

import {
  SessionChangedError,
  getSessionGeneration,
  invalidateSession,
  refreshSession,
  restoreSession,
  loginSession,
  logoutSession,
} from './session'


import { fetchTokenProfile } from './client'

vi.mock('./client', () => ({
  fetchTokenProfile: vi.fn(),
}))



vi.mock('./auth', () => ({
  loginAccount: vi.fn(),
  refreshAccount: vi.fn(),
  logoutAccount: vi.fn(),
  getCurrentUser: vi.fn(),
}))


const credentials = {
  email: 'test@example.com',
  password: 'ExamplePassword123!',
}


const user = {
  id: 'example-user-id',
  full_name: 'Test User',
  email: credentials.email,
  is_active: true,
}


const tokens = {
  access_token: 'new-access-token',
  token_type: 'bearer',
  expires_in: 1800,
}


function createHttpError(status) {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status,
      data: {},
      headers: {},
      statusText: 'Error',
    }
  )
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


beforeEach(() => {
  vi.resetAllMocks()

  invalidateSession()

  loginAccount.mockResolvedValue(tokens)
  refreshAccount.mockResolvedValue(tokens)
  logoutAccount.mockResolvedValue(undefined)
  getCurrentUser.mockResolvedValue(user)
  fetchTokenProfile.mockResolvedValue(user)
})


// Session invalidation

describe('Session invalidation', () => {
  it('clears the access token', () => {
    setAccessToken('old-token')

    invalidateSession()

    expect(getAccessToken()).toBeNull()
  })

  it('increments the session generation', () => {
    const previous = getSessionGeneration()

    invalidateSession()

    expect(getSessionGeneration()).toBe(
      previous + 1
    )
  })

  it('supports repeated invalidation', () => {
    const previous = getSessionGeneration()

    invalidateSession()
    invalidateSession()

    expect(getSessionGeneration()).toBe(
      previous + 2
    )
  })
})


// Refresh management

describe('Session refresh', () => {
  it('refreshes and stores the new access token', async () => {
    const token = await refreshSession()

    expect(token).toBe(tokens.access_token)

    expect(getAccessToken()).toBe(
      tokens.access_token
    )

    expect(refreshAccount).toHaveBeenCalledTimes(1)
  })

  it('replaces an existing access token', async () => {
    setAccessToken('old-token')

    await refreshSession()

    expect(getAccessToken()).toBe(
      tokens.access_token
    )
  })

  it('shares one promise between concurrent callers', async () => {
    const first = refreshSession()
    const second = refreshSession()
    const third = refreshSession()

    expect(first).toBe(second)
    expect(second).toBe(third)

    const results = await Promise.all([
      first,
      second,
      third,
    ])

    expect(results).toEqual([
      tokens.access_token,
      tokens.access_token,
      tokens.access_token,
    ])

    expect(refreshAccount).toHaveBeenCalledTimes(1)
  })

  it('allows another refresh after completion', async () => {
    await refreshSession()

    await refreshSession()

    expect(refreshAccount).toHaveBeenCalledTimes(2)
  })

  it('clears the token after an unauthorized refresh', async () => {
    setAccessToken('old-token')

    refreshAccount.mockRejectedValue(
      createHttpError(401)
    )

    await expect(
      refreshSession()
    ).rejects.toBeDefined()

    expect(getAccessToken()).toBeNull()
  })

  it('invalidates the generation after a 401', async () => {
    const previous = getSessionGeneration()

    refreshAccount.mockRejectedValue(
      createHttpError(401)
    )

    await expect(
      refreshSession()
    ).rejects.toBeDefined()

    expect(getSessionGeneration()).toBe(
      previous + 1
    )
  })


it('clears the token after a temporary server failure', async () => {
  setAccessToken('existing-token')

  const error = createHttpError(503)

  refreshAccount.mockRejectedValue(error)

  await expect(
    refreshSession()
  ).rejects.toBe(error)

  expect(getAccessToken()).toBeNull()
})

  it('propagates network failures', async () => {
    const error = new Error('Network unavailable')

    refreshAccount.mockRejectedValue(error)

    await expect(
      refreshSession()
    ).rejects.toBe(error)
  })


it('blocks another refresh after an uncertain failure', async () => {
  refreshAccount.mockRejectedValueOnce(
    new Error('Temporary failure')
  )

  await expect(
    refreshSession()
  ).rejects.toThrow('Temporary failure')

  await expect(
    refreshSession()
  ).rejects.toBeInstanceOf(
    SessionChangedError
  )

  expect(refreshAccount).toHaveBeenCalledTimes(1)
})


  it.each([
    null,
    {},
    { ...tokens, token_type: 'invalid' },
    { ...tokens, expires_in: 0 },
    { ...tokens, expires_in: -1 },
    { ...tokens, expires_in: 1.5 },
    { ...tokens, expires_in: '1800' },
    { ...tokens, access_token: '' },
    { ...tokens, access_token: null },
  ])('rejects invalid token responses: %j', async (response) => {
    refreshAccount.mockResolvedValue(response)

    await expect(
      refreshSession()
    ).rejects.toThrow(TypeError)

    expect(getAccessToken()).toBeNull()
  })
})


// Session restoration

describe('Session restoration', () => {
  it('restores the session and returns the user', async () => {
    const result = await restoreSession()

    expect(result).toEqual(user)

    expect(getAccessToken()).toBe(
      tokens.access_token
    )

    expect(refreshAccount).toHaveBeenCalledTimes(1)
    expect(getCurrentUser).toHaveBeenCalledTimes(1)
  })

  it('returns null when no valid refresh session exists', async () => {
    refreshAccount.mockRejectedValue(
      createHttpError(401)
    )

    await expect(
      restoreSession()
    ).resolves.toBeNull()

    expect(getAccessToken()).toBeNull()
    expect(getCurrentUser).not.toHaveBeenCalled()
  })

  it('returns null when profile authentication fails', async () => {
    getCurrentUser.mockRejectedValue(
      createHttpError(401)
    )

    await expect(
      restoreSession()
    ).resolves.toBeNull()

    expect(getAccessToken()).toBeNull()
  })

  it('propagates temporary server failures', async () => {
    const error = createHttpError(503)

    refreshAccount.mockRejectedValue(error)

    await expect(
      restoreSession()
    ).rejects.toBe(error)
  })

  it('shares refresh across concurrent restoration calls', async () => {
    const results = await Promise.all([
      restoreSession(),
      restoreSession(),
    ])

    expect(results).toEqual([user, user])

    expect(refreshAccount).toHaveBeenCalledTimes(1)
  })
})


// Login management

describe('Session login', () => {
  it('logs in and returns the user profile', async () => {
    const result = await loginSession(credentials)

    expect(result).toEqual(user)

    expect(loginAccount).toHaveBeenCalledWith(
      credentials
    )

    expect(fetchTokenProfile).toHaveBeenCalledWith(
        tokens.access_token
    )
  })


it('validates the profile before storing the access token', async () => {
  fetchTokenProfile.mockImplementation(async () => {
    expect(getAccessToken()).toBeNull()

    return user
  })

  await loginSession(credentials)

  expect(getAccessToken()).toBe(
    tokens.access_token
  )
})


  it('invalidates the previous local session', async () => {
    setAccessToken('old-token')

    const previous = getSessionGeneration()

    await loginSession(credentials)

    expect(getSessionGeneration()).toBe(
      previous + 1
    )

    expect(getAccessToken()).toBe(
      tokens.access_token
    )
  })

  it('clears the token after failed login', async () => {
    setAccessToken('old-token')

    const error = createHttpError(401)

    loginAccount.mockRejectedValue(error)

    await expect(
      loginSession(credentials)
    ).rejects.toBe(error)

    expect(getAccessToken()).toBeNull()
    expect(getCurrentUser).not.toHaveBeenCalled()
  })

  it('clears the token after profile retrieval failure', async () => {
    const error = createHttpError(503)

    fetchTokenProfile.mockRejectedValue(error)

    await expect(
      loginSession(credentials)
    ).rejects.toBe(error)

    expect(getAccessToken()).toBeNull()
  })

  it('rejects invalid authentication responses', async () => {
    loginAccount.mockResolvedValue({})

    await expect(
      loginSession(credentials)
    ).rejects.toThrow(TypeError)

    expect(getAccessToken()).toBeNull()
  })
})


// Logout management

describe('Session logout', () => {
  it('clears the access token immediately', async () => {
    setAccessToken('old-token')

    const operation = logoutSession()

    expect(getAccessToken()).toBeNull()

    await operation

    expect(logoutAccount).toHaveBeenCalledTimes(1)
  })

  it('increments the session generation', async () => {
    const previous = getSessionGeneration()

    await logoutSession()

    expect(getSessionGeneration()).toBe(
      previous + 1
    )
  })

  it('propagates logout failure without restoring the token', async () => {
    setAccessToken('old-token')

    const error = new Error('Logout failed')

    logoutAccount.mockRejectedValue(error)

    await expect(
      logoutSession()
    ).rejects.toBe(error)

    expect(getAccessToken()).toBeNull()
  })

  it('supports repeated logout operations', async () => {
    await logoutSession()
    await logoutSession()

    expect(logoutAccount).toHaveBeenCalledTimes(2)

    expect(getAccessToken()).toBeNull()
  })
})


// Authentication race conditions

describe('Session race conditions', () => {
  it('rejects refresh results received after invalidation', async () => {
    const gate = deferred()

    refreshAccount.mockReturnValue(gate.promise)

    const operation = refreshSession()

    const rejection = expect(
      operation
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(refreshAccount).toHaveBeenCalledTimes(1)
    })

    invalidateSession()

    gate.resolve(tokens)

    await rejection

    expect(getAccessToken()).toBeNull()
  })

  it('prevents a pending refresh from restoring a logged-out session', async () => {
    const gate = deferred()

    refreshAccount.mockReturnValue(gate.promise)

    const refreshing = refreshSession()

    const rejection = expect(
      refreshing
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(refreshAccount).toHaveBeenCalledTimes(1)
    })

    const loggingOut = logoutSession()

    gate.resolve(tokens)

    await rejection
    await loggingOut

    expect(getAccessToken()).toBeNull()
    expect(logoutAccount).toHaveBeenCalledTimes(1)
  })

  it('rejects a delayed login response after logout', async () => {
    const gate = deferred()

    loginAccount.mockReturnValue(gate.promise)

    const loggingIn = loginSession(credentials)

    const rejection = expect(
      loggingIn
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(loginAccount).toHaveBeenCalledTimes(1)
    })

    const loggingOut = logoutSession()

    gate.resolve(tokens)

    await rejection
    await loggingOut

    expect(getAccessToken()).toBeNull()
    expect(getCurrentUser).not.toHaveBeenCalled()
  })

  it('rejects a stale profile response after invalidation', async () => {
    const gate = deferred()

    getCurrentUser.mockReturnValue(gate.promise)

    const restoring = restoreSession()

    const rejection = expect(
      restoring
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(getCurrentUser).toHaveBeenCalledTimes(1)
    })

    invalidateSession()

    gate.resolve(user)

    await rejection

    expect(getAccessToken()).toBeNull()
  })

  it('does not let an old refresh overwrite a new login', async () => {
    const gate = deferred()

    refreshAccount.mockReturnValue(gate.promise)

    const refreshing = refreshSession()

    const rejection = expect(
      refreshing
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(refreshAccount).toHaveBeenCalledTimes(1)
    })

    loginAccount.mockResolvedValue({
      ...tokens,
      access_token: 'new-login-token',
    })

    const loggingIn = loginSession(credentials)

    gate.resolve({
      ...tokens,
      access_token: 'stale-refresh-token',
    })

    await rejection
    await loggingIn

    expect(getAccessToken()).toBe(
      'new-login-token'
    )
  })
})

describe('Session identity isolation', () => {
  it('accepts a refreshed token for the same user', async () => {
    await loginSession(credentials)

    refreshAccount.mockResolvedValue({
      ...tokens,
      access_token: 'renewed-token',
    })

    await expect(
      refreshSession()
    ).resolves.toBe('renewed-token')

    expect(fetchTokenProfile)
      .toHaveBeenCalledWith('renewed-token')

    expect(getAccessToken()).toBe(
      'renewed-token'
    )
  })

  it('rejects refresh belonging to another account', async () => {
    await loginSession(credentials)

    fetchTokenProfile.mockResolvedValue({
      ...user,
      id: 'different-user-id',
    })

    await expect(
      refreshSession()
    ).rejects.toBeInstanceOf(
      SessionChangedError
    )

    expect(getAccessToken()).toBeNull()
  })

  it('rejects an inactive user profile', async () => {
    fetchTokenProfile.mockResolvedValue({
      ...user,
      is_active: false,
    })

    await expect(
      loginSession(credentials)
    ).rejects.toThrow(TypeError)

    expect(getAccessToken()).toBeNull()
  })

  it('blocks session refresh after logout', async () => {
    await loginSession(credentials)

    await logoutSession()

    await expect(
      refreshSession()
    ).rejects.toBeInstanceOf(
      SessionChangedError
    )

    expect(refreshAccount).not.toHaveBeenCalled()
  })

  it('allows explicit login after a failed refresh', async () => {
    refreshAccount.mockRejectedValue(
      new Error('Refresh failed')
    )

    await expect(
      refreshSession()
    ).rejects.toThrow('Refresh failed')

    await expect(
      loginSession(credentials)
    ).resolves.toEqual(user)

    expect(getAccessToken()).toBe(
      tokens.access_token
    )
  })
})

describe('Logout concurrency protection', () => {
  it('rejects queued logout after a newer login begins', async () => {
    const gate = deferred()

    refreshAccount.mockReturnValue(gate.promise)

    const refreshing = refreshSession()

    const refreshRejection = expect(
      refreshing
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(refreshAccount).toHaveBeenCalledTimes(1)
    })

    const loggingOut = logoutSession()

    const logoutRejection = expect(
      loggingOut
    ).rejects.toBeInstanceOf(SessionChangedError)

    loginAccount.mockResolvedValue({
      ...tokens,
      access_token: 'new-login-token',
    })

    const loggingIn = loginSession(credentials)

    gate.resolve(tokens)

    await refreshRejection
    await logoutRejection
    await loggingIn

    expect(logoutAccount).not.toHaveBeenCalled()

    expect(getAccessToken()).toBe('new-login-token')
  })


  it('rejects logout completion after the session changes', async () => {
    const gate = deferred()

    logoutAccount.mockReturnValue(gate.promise)

    const loggingOut = logoutSession()

    const rejection = expect(
      loggingOut
    ).rejects.toBeInstanceOf(SessionChangedError)

    await vi.waitFor(() => {
      expect(logoutAccount).toHaveBeenCalledTimes(1)
    })

    invalidateSession()

    setAccessToken('new-session-token')

    gate.resolve(undefined)

    await rejection

    expect(getAccessToken()).toBe('new-session-token')
  })
})
