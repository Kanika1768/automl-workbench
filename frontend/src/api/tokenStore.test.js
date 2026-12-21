
import {
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'

import {
  getAccessToken,
  setAccessToken,
  clearAccessToken,
  hasAccessToken,
} from './tokenStore'


describe('Access token store', () => {
  beforeEach(() => {
    clearAccessToken()
  })

  it('starts without an access token', () => {
    expect(getAccessToken()).toBeNull()
  })

  it('reports no active token initially', () => {
    expect(hasAccessToken()).toBe(false)
  })

  it('stores an access token', () => {
    setAccessToken('test-access-token')

    expect(getAccessToken()).toBe(
      'test-access-token'
    )
  })

  it('reports an available token', () => {
    setAccessToken('test-access-token')

    expect(hasAccessToken()).toBe(true)
  })

  it('replaces an existing token', () => {
    setAccessToken('old-token')
    setAccessToken('new-token')

    expect(getAccessToken()).toBe('new-token')
  })

  it('clears an existing token', () => {
    setAccessToken('test-token')
    clearAccessToken()

    expect(getAccessToken()).toBeNull()
    expect(hasAccessToken()).toBe(false)
  })

  it('supports repeated clearing', () => {
    clearAccessToken()
    clearAccessToken()

    expect(getAccessToken()).toBeNull()
  })

  it.each([
    null,
    undefined,
    '',
    ' ',
    '   ',
    123,
    true,
    {},
    [],
  ])('rejects invalid token: %j', (token) => {
    expect(() => {
      setAccessToken(token)
    }).toThrow(TypeError)
  })

  it('preserves the previous token on invalid input', () => {
    setAccessToken('valid-token')

    expect(() => {
      setAccessToken('')
    }).toThrow(TypeError)

    expect(getAccessToken()).toBe('valid-token')
  })

  it('does not persist tokens in browser storage', () => {
    localStorage.clear()
    sessionStorage.clear()

    setAccessToken('memory-only-token')

    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})
