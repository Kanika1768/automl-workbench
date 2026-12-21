
import { apiClient } from './client'

import { getAccessToken } from './tokenStore'

import { getApiErrorStatus } from './errors'

import {
  getSessionGeneration,
  refreshSession,
  SessionChangedError,
} from './session'


let installed = false


export class RequestRetryRequiredError extends Error {
  constructor() {
    super(
      'Your session has been renewed. Please submit the request again.'
    )

    this.name = 'RequestRetryRequiredError'
  }
}


function assertRequestSession(config) {
  if (
    config?._sessionGeneration !==
    getSessionGeneration()
  ) {
    throw new SessionChangedError()
  }
}


function isAuthenticationRequest(config) {
  return (
    config.url === '/auth' ||
    config.url.startsWith('/auth/')
  )
}


function canAutomaticallyRetry(config) {
  const method = (
    config.method || 'get'
  ).toLowerCase()

  return method === 'get' || method === 'head'
}


export function installAuthInterceptor() {
  if (installed) {
    return
  }

  installed = true

  let failedRefreshGeneration = null

  apiClient.interceptors.request.use(
    (config) => {
        if (config._sessionGeneration === undefined) {
            config._sessionGeneration =
            getSessionGeneration()
        }
        assertRequestSession(config)
        config._requestAccessToken =
        getAccessToken()
        return config
    },
    (error) => {
        throw error
    },
    {
        synchronous: true,
    }
)


  apiClient.interceptors.response.use(
    (response) => {
      assertRequestSession(response.config)

      return response
    },

    async (error) => {
      const config = error.config

      if (!config) {
        throw error
      }

      assertRequestSession(config)

      if (
        getApiErrorStatus(error) !== 401 ||
        config._authRetried ||
        isAuthenticationRequest(config) ||
        !config._requestAccessToken
      ) {
        throw error
      }

      const generation =
        getSessionGeneration()

      const currentToken =
        getAccessToken()

      if (!currentToken) {
        throw error
      }

      if (
        failedRefreshGeneration === generation
      ) {
        throw error
      }

      config._authRetried = true

      if (
        currentToken === config._requestAccessToken
      ) {
        try {
          await refreshSession()
        } catch (refreshError) {
          if (
            generation === getSessionGeneration()
          ) {
            failedRefreshGeneration = generation
          }

          throw refreshError
        }
      }

      assertRequestSession(config)

      if (config.signal?.aborted) {
        throw error
      }

      if (!canAutomaticallyRetry(config)) {
        throw new RequestRetryRequiredError()
      }

      return apiClient.request(config)
    }
  )
}
