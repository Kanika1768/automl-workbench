
import {
  apiClient,
  authClient,
} from './client'


export async function registerAccount({
  fullName,
  email,
  password,
}) {
  const response = await authClient.post(
    '/auth/register',
    {
      full_name: fullName,
      email,
      password,
    }
  )

  return response.data
}


export async function loginAccount({
  email,
  password,
}) {
  const response = await authClient.post(
    '/auth/browser/login',
    {
      email,
      password,
    }
  )

  return response.data
}


export async function refreshAccount() {
  const response = await authClient.post(
    '/auth/browser/refresh'
  )

  return response.data
}


export async function logoutAccount() {
  await authClient.post(
    '/auth/browser/logout'
  )
}


export async function getCurrentUser() {
  const response = await apiClient.get(
    '/auth/me'
  )

  return response.data
}
