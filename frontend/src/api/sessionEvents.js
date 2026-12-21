
export const SESSION_CHANNEL_NAME =
  'automl-workbench-session'

export const SESSION_EVENTS = Object.freeze({
  LOGIN: 'login',
  LOGOUT: 'logout',
  INVALIDATED: 'invalidated',
})

const validEvents = new Set(
  Object.values(SESSION_EVENTS)
)

const listeners = new Set()

let channel = null


function isValidEvent(type) {
  return validEvents.has(type)
}


function notifyListeners(type, remote) {
  for (const listener of [...listeners]) {
    listener({
      type,
      remote,
    })
  }
}


export function startSessionEvents() {
  if (channel) {
    return
  }

  if (
    typeof globalThis.BroadcastChannel !==
    'function'
  ) {
    return
  }

  channel = new BroadcastChannel(
    SESSION_CHANNEL_NAME
  )

  channel.onmessage = (event) => {
    const type = event.data?.type

    if (!isValidEvent(type)) {
      return
    }

    notifyListeners(type, true)
  }
}


export function stopSessionEvents() {
  if (!channel) {
    return
  }

  channel.onmessage = null
  channel.close()

  channel = null
}


export function subscribeToSessionEvents(listener) {
  if (typeof listener !== 'function') {
    throw new TypeError(
      'Session listener must be a function.'
    )
  }

  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}


export function publishSessionEvent(
  type,
  { broadcast = true } = {}
) {
  if (!isValidEvent(type)) {
    throw new TypeError(
      'Invalid session event.'
    )
  }

  notifyListeners(type, false)

  if (broadcast && channel) {
    channel.postMessage({ type })
  }
}
