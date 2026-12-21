
import axios from 'axios'

import { getAccessToken } from './tokenStore'


export const API_BASE_URL = '/api/v1'

export const DEFAULT_REQUEST_TIMEOUT = 30_000


const defaultConfig = {
  baseURL: API_BASE_URL,
  timeout: DEFAULT_REQUEST_TIMEOUT,
  withCredentials: true,
  allowAbsoluteUrls: false,

  headers: {
    Accept: 'application/json',
  },
}


export const authClient = axios.create(
  defaultConfig
)

export const apiClient = axios.create(
  defaultConfig
)


function validateRequestDestination(config) {
  const url = config.url

  if (
    config.baseURL !== API_BASE_URL ||
    typeof url !== 'string' ||
    !url.startsWith('/') ||
    url.startsWith('//') ||
    /[\\\s#]/.test(url)
  ) {
    throw new TypeError(
      'Invalid API request destination.'
    )
  }

  const destination = new URL(
    `${API_BASE_URL}${url}`,
    window.location.origin
  )

  if (
    destination.origin !== window.location.origin ||
    !destination.pathname.startsWith(
      `${API_BASE_URL}/`
    )
  ) {
    throw new TypeError(
      'Invalid API request destination.'
    )
  }

  config.allowAbsoluteUrls = false

  return config
}


authClient.interceptors.request.use(
  (config) => {
    validateRequestDestination(config)

    config.headers.delete('Authorization')

    return config
  }
)



apiClient.interceptors.request.use(
  (config) => {
    validateRequestDestination(config)

    const token = getAccessToken()

    if (token) {
      config.headers.set(
        'Authorization',
        `Bearer ${token}`
      )
    } else {
      config.headers.delete('Authorization')
    }

    return config
  },

  (error) => {
    throw error
  },

  {
    synchronous: true,
  }
)

const profileClient = axios.create(defaultConfig)

profileClient.interceptors.request.use(
  validateRequestDestination
)


export async function fetchTokenProfile(token) {
  if (
    typeof token !== 'string' ||
    token.trim().length === 0
  ) {
    throw new TypeError(
      'A valid access token is required.'
    )
  }

  const response = await profileClient.get(
    '/auth/me',
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  )

  return response.data
}
