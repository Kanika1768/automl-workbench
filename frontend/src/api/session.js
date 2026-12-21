
import {
  loginAccount,
  refreshAccount,
  logoutAccount,
  getCurrentUser,
} from './auth'

import {
  getAccessToken,
  setAccessToken,
  clearAccessToken,
} from './tokenStore'

import { getApiErrorStatus } from './errors'
import { withSessionLock } from './sessionLock'


import { fetchTokenProfile } from './client'

import {
  SESSION_EVENTS,
  publishSessionEvent,
  subscribeToSessionEvents,
  startSessionEvents,
} from './sessionEvents'


let refreshPromise = null
let sessionGeneration = 0


let currentUserId = null
let synchronizationStarted = false
let refreshBlocked = false


export class SessionChangedError extends Error {
  constructor() {
    super('The authentication session has changed.')
    this.name = 'SessionChangedError'
  }
}


export function getSessionGeneration() {
  return sessionGeneration
}



export function invalidateSession() {
  sessionGeneration += 1

  clearAccessToken()

  currentUserId = null
  refreshPromise = null
  refreshBlocked = false
}

function validateUserIdentity(user) {
  if (
    !user ||
    typeof user.id !== 'string' ||
    user.id.trim().length === 0 ||
    user.is_active !== true
  ) {
    throw new TypeError(
      'Invalid authenticated user profile.'
    )
  }

  return user.id
}


export function startSessionSynchronization() {
  if (synchronizationStarted) {
    return
  }

  startSessionEvents()

  subscribeToSessionEvents(({ remote }) => {
    if (remote) {
      invalidateSession()

      refreshBlocked = true
    }
  })

  synchronizationStarted = true
}


function assertCurrentSession(generation) {
  if (generation !== sessionGeneration) {
    throw new SessionChangedError()
  }
}


function storeTokenResponse(response) {
  if (
    !response ||
    response.token_type !== 'bearer' ||
    !Number.isInteger(response.expires_in) ||
    response.expires_in <= 0
  ) {
    throw new TypeError(
      'Invalid authentication response.'
    )
  }

  setAccessToken(response.access_token)

  return getAccessToken()
}



export function refreshSession({
    notifyOnFailure = true,
} = {}) {
    if (refreshBlocked) {
    return Promise.reject(
      new SessionChangedError()
    )
  }

  if (refreshPromise) {
    return refreshPromise
  }

  const generation = sessionGeneration
  const expectedUserId = currentUserId

  const operation = withSessionLock(async () => {
    assertCurrentSession(generation)

    try {
      const response = await refreshAccount()

      assertCurrentSession(generation)

      if (expectedUserId !== null) {
        const profile = await fetchTokenProfile(
          response?.access_token
        )

        assertCurrentSession(generation)

        const refreshedUserId =
          validateUserIdentity(profile)

        if (refreshedUserId !== expectedUserId) {
          throw new SessionChangedError()
        }
      }

      return storeTokenResponse(response)
    } catch (error) {
      if (generation === sessionGeneration) {
        invalidateSession()

        refreshBlocked = true

        if (notifyOnFailure) {
            publishSessionEvent(
                SESSION_EVENTS.INVALIDATED,
                { broadcast: false }
            )
        }
      }

      throw error
    }
  })

  const pending = operation.finally(() => {
    if (refreshPromise === pending) {
      refreshPromise = null
    }
  })

  refreshPromise = pending

  return pending
}



export async function restoreSession() {
  const generation = sessionGeneration

  try {
    await refreshSession({
        notifyOnFailure: false,
    })

    assertCurrentSession(generation)

    const user = await getCurrentUser()

    assertCurrentSession(generation)

    currentUserId = validateUserIdentity(user)

    return user
  } catch (error) {
    if (generation === sessionGeneration) {
      invalidateSession()

      refreshBlocked = true

      
    }

    if (getApiErrorStatus(error) === 401) {
      return null
    }

    throw error
  }
}



export function loginSession(credentials) {
  invalidateSession()

  const generation = sessionGeneration

  return withSessionLock(async () => {
    assertCurrentSession(generation)

    try {
      const response = await loginAccount(
        credentials
      )

      assertCurrentSession(generation)

      const user = await fetchTokenProfile(
        response?.access_token
      )

      assertCurrentSession(generation)

      const userId = validateUserIdentity(user)

      storeTokenResponse(response)

      currentUserId = userId

      publishSessionEvent(
        SESSION_EVENTS.LOGIN
      )

      return user
    } catch (error) {
      if (generation === sessionGeneration) {
        invalidateSession()

        refreshBlocked = true

        publishSessionEvent(
          SESSION_EVENTS.INVALIDATED,
          { broadcast: false }
        )
      }

      throw error
    }
  })
}




export function logoutSession() {
  invalidateSession()

  const generation = sessionGeneration

  refreshBlocked = true

  publishSessionEvent(
    SESSION_EVENTS.INVALIDATED,
    { broadcast: false }
  )

  return withSessionLock(async () => {
    assertCurrentSession(generation)

    await logoutAccount()

    assertCurrentSession(generation)

    publishSessionEvent(
      SESSION_EVENTS.LOGOUT
    )
  })
}
