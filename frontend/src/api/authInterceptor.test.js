
import axios from 'axios'

import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  apiClient,
  authClient,
} from './client'

import {
  getAccessToken,
  setAccessToken,
  clearAccessToken,
} from './tokenStore'

import {
  getSessionGeneration,
  refreshSession,
  SessionChangedError,
} from './session'

import {
  installAuthInterceptor,
  RequestRetryRequiredError,
} from './authInterceptor'


vi.mock('./session', () => ({
  getSessionGeneration: vi.fn(),
  refreshSession: vi.fn(),

  SessionChangedError: class extends Error {
    constructor() {
      super('The authentication session has changed.')
      this.name = 'SessionChangedError'
    }
  },
}))


let generation = 0


function successResponse(config) {
  return {
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }
}


function createHttpError(config, status) {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    config,
    undefined,
    {
      status,
      data: {},
      statusText: 'Error',
      headers: {},
      config,
    }
  )
}


function createExpiredTokenAdapter() {
  return vi.fn(async (config) => {
    const authorization =
      config.headers.get('Authorization')

    if (authorization === 'Bearer old-token') {
      throw createHttpError(config, 401)
    }

    return successResponse(config)
  })
}


beforeAll(() => {
  installAuthInterceptor()
})


beforeEach(() => {
  vi.resetAllMocks()

  generation += 1

  clearAccessToken()

  setAccessToken('old-token')

  getSessionGeneration.mockImplementation(
    () => generation
  )

  refreshSession.mockImplementation(async () => {
    setAccessToken('new-token')

    return 'new-token'
  })
})


// Successful requests

describe('Successful protected requests', () => {
  it('returns successful responses normally', async () => {
    const adapter = vi.fn(
      async (config) => successResponse(config)
    )

    const response = await apiClient.get(
      '/datasets',
      { adapter }
    )

    expect(response.status).toBe(200)
    expect(response.data).toEqual({
      success: true,
    })

    expect(refreshSession).not.toHaveBeenCalled()
  })

  it('records the current session generation', async () => {
    const adapter = vi.fn(
      async (config) => successResponse(config)
    )

    await apiClient.get('/datasets', { adapter })

    expect(
      adapter.mock.calls[0][0]._sessionGeneration
    ).toBe(generation)
  })

  it('records the access token used by the request', async () => {
    const adapter = vi.fn(
      async (config) => successResponse(config)
    )

    await apiClient.get('/datasets', { adapter })

    expect(
      adapter.mock.calls[0][0]._requestAccessToken
    ).toBe('old-token')
  })
})


// Automatic retry

describe('Automatic access token renewal', () => {
  it('refreshes and retries an expired GET request', async () => {
    const adapter = createExpiredTokenAdapter()

    const response = await apiClient.get(
      '/datasets',
      { adapter }
    )

    expect(response.status).toBe(200)

    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(adapter).toHaveBeenCalledTimes(2)

    expect(
      adapter.mock.calls[1][0]
        .headers.get('Authorization')
    ).toBe('Bearer new-token')
  })

  it('retries HEAD requests after renewal', async () => {
    const adapter = createExpiredTokenAdapter()

    const response = await apiClient.head(
      '/datasets',
      { adapter }
    )

    expect(response.status).toBe(200)
    expect(adapter).toHaveBeenCalledTimes(2)
  })

  it('does not retry more than once', async () => {
    const adapter = vi.fn(async (config) => {
      throw createHttpError(config, 401)
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(adapter).toHaveBeenCalledTimes(2)
    expect(refreshSession).toHaveBeenCalledTimes(1)
  })

  it('uses an already renewed token without another refresh', async () => {
    const adapter = vi.fn(async (config) => {
      if (!config._authRetried) {
        setAccessToken('already-renewed-token')

        throw createHttpError(config, 401)
      }

      return successResponse(config)
    })

    const response = await apiClient.get(
      '/datasets',
      { adapter }
    )

    expect(response.status).toBe(200)

    expect(refreshSession).not.toHaveBeenCalled()

    expect(
      adapter.mock.calls[1][0]
        .headers.get('Authorization')
    ).toBe('Bearer already-renewed-token')
  })
})


// Mutation safety

describe('Mutation request safety', () => {
  it.each([
    'post',
    'put',
    'patch',
    'delete',
  ])('does not automatically replay %s requests', async (method) => {
    const adapter = createExpiredTokenAdapter()

    await expect(
      apiClient.request({
        url: '/experiments/example/runs',
        method,
        adapter,
      })
    ).rejects.toBeInstanceOf(
      RequestRetryRequiredError
    )

    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(adapter).toHaveBeenCalledTimes(1)

    expect(getAccessToken()).toBe('new-token')
  })
})


// Authentication exclusions

describe('Authentication endpoint exclusions', () => {
  it.each([
    '/auth',
    '/auth/me',
    '/auth/browser/login',
    '/auth/browser/refresh',
    '/auth/browser/logout',
  ])('does not refresh for %s', async (url) => {
    const adapter = vi.fn(async (config) => {
      throw createHttpError(config, 401)
    })

    await expect(
      apiClient.get(url, { adapter })
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(refreshSession).not.toHaveBeenCalled()
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('does not intercept authentication client failures', async () => {
    const adapter = vi.fn(async (config) => {
      throw createHttpError(config, 401)
    })

    await expect(
      authClient.post(
        '/auth/browser/refresh',
        undefined,
        { adapter }
      )
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(refreshSession).not.toHaveBeenCalled()
  })

  it('does not refresh requests sent without an access token', async () => {
    clearAccessToken()

    const adapter = vi.fn(async (config) => {
      throw createHttpError(config, 401)
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(refreshSession).not.toHaveBeenCalled()
  })
})


// Ordinary API errors

describe('Non-authentication failures', () => {
  it.each([
    400,
    403,
    404,
    409,
    413,
    422,
    429,
    500,
    503,
  ])('does not refresh after HTTP %i', async (status) => {
    const adapter = vi.fn(async (config) => {
      throw createHttpError(config, status)
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toMatchObject({
      response: { status },
    })

    expect(refreshSession).not.toHaveBeenCalled()
    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('does not retry ordinary network failures', async () => {
    const adapter = vi.fn(async (config) => {
      throw new axios.AxiosError(
        'Network unavailable',
        'ERR_NETWORK',
        config
      )
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toMatchObject({
      code: 'ERR_NETWORK',
    })

    expect(refreshSession).not.toHaveBeenCalled()
    expect(adapter).toHaveBeenCalledTimes(1)
  })
})


// Failed refresh handling

describe('Refresh failure protection', () => {
  it('propagates a refresh failure', async () => {
    const error = new Error('Refresh failed')

    refreshSession.mockRejectedValue(error)

    const adapter = createExpiredTokenAdapter()

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toBe(error)

    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('blocks additional automatic refresh after failure', async () => {
    refreshSession.mockRejectedValue(
      new Error('Refresh failed')
    )

    const adapter = createExpiredTokenAdapter()

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toThrow('Refresh failed')

    await expect(
      apiClient.get('/models', { adapter })
    ).rejects.toMatchObject({
      response: { status: 401 },
    })

    expect(refreshSession).toHaveBeenCalledTimes(1)
  })

  it('allows refresh in a new session generation', async () => {
    refreshSession.mockRejectedValueOnce(
      new Error('Refresh failed')
    )

    const adapter = createExpiredTokenAdapter()

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toThrow('Refresh failed')

    generation += 1

    const response = await apiClient.get(
      '/datasets',
      { adapter }
    )

    expect(response.status).toBe(200)
    expect(refreshSession).toHaveBeenCalledTimes(2)
  })
})


// Stale request protection

describe('Stale authentication requests', () => {
  it('rejects successful responses from an old session', async () => {
    const adapter = vi.fn(async (config) => {
      generation += 1

      return successResponse(config)
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toBeInstanceOf(SessionChangedError)
  })

  it('does not refresh unauthorized responses from an old session', async () => {
    const adapter = vi.fn(async (config) => {
      generation += 1

      throw createHttpError(config, 401)
    })

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toBeInstanceOf(SessionChangedError)

    expect(refreshSession).not.toHaveBeenCalled()
  })

  it('does not retry after a session changes during refresh', async () => {
    refreshSession.mockImplementation(async () => {
      generation += 1

      setAccessToken('different-session-token')

      return 'different-session-token'
    })

    const adapter = createExpiredTokenAdapter()

    await expect(
      apiClient.get('/datasets', { adapter })
    ).rejects.toBeInstanceOf(SessionChangedError)

    expect(adapter).toHaveBeenCalledTimes(1)
  })

  it('rejects requests explicitly marked with an old generation', async () => {
    const adapter = vi.fn(
      async (config) => successResponse(config)
    )

    await expect(
      apiClient.get('/datasets', {
        adapter,
        _sessionGeneration: generation - 1,
      })
    ).rejects.toBeInstanceOf(SessionChangedError)

    expect(adapter).not.toHaveBeenCalled()
  })
})


// Installation safety

describe('Interceptor installation', () => {
  it('supports repeated installation without duplicate handlers', () => {
    const requestUse = vi.spyOn(
      apiClient.interceptors.request,
      'use'
    )

    const responseUse = vi.spyOn(
      apiClient.interceptors.response,
      'use'
    )

    installAuthInterceptor()
    installAuthInterceptor()

    expect(requestUse).not.toHaveBeenCalled()
    expect(responseUse).not.toHaveBeenCalled()
  })
})

describe('Request session consistency', () => {
  it('captures the token and generation before a session change', async () => {
    const originalGeneration = generation

    const adapter = vi.fn(async (config) => {
      return successResponse(config)
    })

    const operation = apiClient.get('/datasets', {
      adapter,
    })

    const rejection = expect(
      operation
    ).rejects.toBeInstanceOf(SessionChangedError)

    generation += 1

    setAccessToken('different-session-token')

    await rejection

    expect(adapter).toHaveBeenCalledTimes(1)

    const config = adapter.mock.calls[0][0]

    expect(config._sessionGeneration)
      .toBe(originalGeneration)

    expect(config._requestAccessToken)
      .toBe('old-token')

    expect(config.headers.get('Authorization'))
      .toBe('Bearer old-token')
  })


  it('keeps the recorded token consistent after renewal', async () => {
    const adapter = createExpiredTokenAdapter()

    await apiClient.get('/datasets', { adapter })

    expect(adapter).toHaveBeenCalledTimes(2)

    const config = adapter.mock.calls[1][0]

    expect(config._requestAccessToken)
      .toBe('new-token')

    expect(config.headers.get('Authorization'))
      .toBe('Bearer new-token')

    expect(config._sessionGeneration)
      .toBe(generation)
  })
})
