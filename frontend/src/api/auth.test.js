
import {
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
  registerAccount,
  loginAccount,
  refreshAccount,
  logoutAccount,
  getCurrentUser,
} from './auth'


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
  access_token: 'test-access-token',
  token_type: 'bearer',
  expires_in: 1800,
}


describe('Authentication API functions', () => {
  it('registers a user with the correct payload', async () => {
    const post = vi.spyOn(authClient, 'post')
      .mockResolvedValue({ data: user })

    const result = await registerAccount({
      fullName: 'Test User',
      ...credentials,
    })

    expect(post).toHaveBeenCalledWith(
      '/auth/register',
      {
        full_name: 'Test User',
        ...credentials,
      }
    )

    expect(result).toEqual(user)
  })

  it('logs in through the browser endpoint', async () => {
    const post = vi.spyOn(authClient, 'post')
      .mockResolvedValue({ data: tokens })

    const result = await loginAccount(credentials)

    expect(post).toHaveBeenCalledWith(
      '/auth/browser/login',
      credentials
    )

    expect(result).toEqual(tokens)
  })

  it('refreshes without sending a token in the body', async () => {
    const post = vi.spyOn(authClient, 'post')
      .mockResolvedValue({ data: tokens })

    const result = await refreshAccount()

    expect(post).toHaveBeenCalledWith(
      '/auth/browser/refresh'
    )

    expect(result).toEqual(tokens)
  })

  it('logs out without sending a token in the body', async () => {
    const post = vi.spyOn(authClient, 'post')
      .mockResolvedValue({ status: 204 })

    const result = await logoutAccount()

    expect(post).toHaveBeenCalledWith(
      '/auth/browser/logout'
    )

    expect(result).toBeUndefined()
  })

  it('retrieves the profile using the protected client', async () => {
    const get = vi.spyOn(apiClient, 'get')
      .mockResolvedValue({ data: user })

    const result = await getCurrentUser()

    expect(get).toHaveBeenCalledWith('/auth/me')

    expect(result).toEqual(user)
  })

  it.each([
    ['registration', () => registerAccount({
      fullName: 'Test User',
      ...credentials,
    })],
    ['login', () => loginAccount(credentials)],
    ['refresh', () => refreshAccount()],
    ['logout', () => logoutAccount()],
  ])('propagates %s failures', async (_, operation) => {
    const error = new Error('Request failed')

    vi.spyOn(authClient, 'post')
      .mockRejectedValue(error)

    await expect(operation()).rejects.toBe(error)
  })

  it('propagates profile retrieval failures', async () => {
    const error = new Error('Profile request failed')

    vi.spyOn(apiClient, 'get')
      .mockRejectedValue(error)

    await expect(getCurrentUser()).rejects.toBe(error)
  })
})
