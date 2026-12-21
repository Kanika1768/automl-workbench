
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  API_BASE_URL,
  DEFAULT_REQUEST_TIMEOUT,
  apiClient,
  authClient,
} from './client'

import {
  setAccessToken,
  clearAccessToken,
} from './tokenStore'


function createMockAdapter() {
  return vi.fn(async (config) => ({
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }))
}


describe('Axios client configuration', () => {
  it('uses the correct API base URL', () => {
    expect(API_BASE_URL).toBe('/api/v1')

    expect(apiClient.defaults.baseURL).toBe(
      API_BASE_URL
    )

    expect(authClient.defaults.baseURL).toBe(
      API_BASE_URL
    )
  })

  it('uses a 30-second default timeout', () => {
    expect(DEFAULT_REQUEST_TIMEOUT).toBe(30_000)

    expect(apiClient.defaults.timeout).toBe(30_000)
    expect(authClient.defaults.timeout).toBe(30_000)
  })

  it('enables credential handling', () => {
    expect(
      apiClient.defaults.withCredentials
    ).toBe(true)

    expect(
      authClient.defaults.withCredentials
    ).toBe(true)
  })

  it('disables absolute URL overrides by default', () => {
    expect(
      apiClient.defaults.allowAbsoluteUrls
    ).toBe(false)

    expect(
      authClient.defaults.allowAbsoluteUrls
    ).toBe(false)
  })

  it('uses separate Axios instances', () => {
    expect(apiClient).not.toBe(authClient)
  })

  it('constructs the expected API URL', () => {
    expect(
      apiClient.getUri({ url: '/datasets' })
    ).toBe('/api/v1/datasets')
  })
})


describe('Axios request interceptors', () => {
  let adapter

  beforeEach(() => {
    clearAccessToken()
    adapter = createMockAdapter()
  })

  afterEach(() => {
    clearAccessToken()
  })

  it('attaches the current bearer token', async () => {
    setAccessToken('test-access-token')

    await apiClient.get('/datasets', { adapter })

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.get('Authorization')
    ).toBe('Bearer test-access-token')
  })

  it('does not attach a token when logged out', async () => {
    await apiClient.get('/datasets', { adapter })

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.has('Authorization')
    ).toBe(false)
  })

  it('uses the latest access token', async () => {
    setAccessToken('old-token')

    await apiClient.get('/datasets', { adapter })

    setAccessToken('new-token')

    await apiClient.get('/datasets', { adapter })

    const firstConfig = adapter.mock.calls[0][0]
    const secondConfig = adapter.mock.calls[1][0]

    expect(
      firstConfig.headers.get('Authorization')
    ).toBe('Bearer old-token')

    expect(
      secondConfig.headers.get('Authorization')
    ).toBe('Bearer new-token')
  })

  it('removes stale authorization headers', async () => {
    await apiClient.get('/datasets', {
      adapter,
      headers: {
        Authorization: 'Bearer stale-token',
      },
    })

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.has('Authorization')
    ).toBe(false)
  })

  it('replaces manually supplied authorization', async () => {
    setAccessToken('current-token')

    await apiClient.get('/datasets', {
      adapter,
      headers: {
        Authorization: 'Bearer old-token',
      },
    })

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.get('Authorization')
    ).toBe('Bearer current-token')
  })

  it('does not automatically attach JWT to auth requests', async () => {
    setAccessToken('test-access-token')

    await authClient.post(
      '/auth/browser/refresh',
      undefined,
      { adapter }
    )

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.has('Authorization')
    ).toBe(false)
  })

  it('preserves custom request timeouts', async () => {
    await apiClient.post(
      '/experiments/example/runs',
      {},
      {
        adapter,
        timeout: 300_000,
      }
    )

    const config = adapter.mock.calls[0][0]

    expect(config.timeout).toBe(300_000)
  })

  it('preserves unrelated request headers', async () => {
    setAccessToken('test-token')

    await apiClient.get('/datasets', {
      adapter,
      headers: {
        'X-Test-Header': 'example',
      },
    })

    const config = adapter.mock.calls[0][0]

    expect(
      config.headers.get('X-Test-Header')
    ).toBe('example')

    expect(
      config.headers.get('Authorization')
    ).toBe('Bearer test-token')
  })
})

describe('API destination security', () => {
  it.each([
    'https://example.com/collect',
    '//example.com/collect',
    '/\\example.com/collect',
    '/../../outside',
    'datasets',
    '',
    '/datasets#fragment',
    '/data sets',
  ])('rejects invalid destination: %s', async (url) => {
    const adapter = createMockAdapter()

    await expect(
      apiClient.get(url, { adapter })
    ).rejects.toThrow(
      'Invalid API request destination.'
    )

    expect(adapter).not.toHaveBeenCalled()
  })

  it('rejects external base URL overrides', async () => {
    const adapter = createMockAdapter()

    await expect(
      apiClient.get('/datasets', {
        adapter,
        baseURL: 'https://example.com',
      })
    ).rejects.toThrow(
      'Invalid API request destination.'
    )

    expect(adapter).not.toHaveBeenCalled()
  })

  it('rejects external authentication destinations', async () => {
    const adapter = createMockAdapter()

    await expect(
      authClient.post(
        'https://example.com/login',
        {},
        { adapter }
      )
    ).rejects.toThrow(
      'Invalid API request destination.'
    )

    expect(adapter).not.toHaveBeenCalled()
  })

  it('removes manually supplied authentication headers', async () => {
    const adapter = createMockAdapter()

    await authClient.post(
      '/auth/browser/refresh',
      undefined,
      {
        adapter,
        headers: {
          Authorization: 'Bearer stale-token',
        },
      }
    )

    expect(
      adapter.mock.calls[0][0]
        .headers.has('Authorization')
    ).toBe(false)
  })

  it('allows valid API paths with query parameters', async () => {
    const adapter = createMockAdapter()

    await apiClient.get(
      '/datasets?limit=10&offset=0',
      { adapter }
    )

    expect(adapter).toHaveBeenCalledTimes(1)
  })
})
