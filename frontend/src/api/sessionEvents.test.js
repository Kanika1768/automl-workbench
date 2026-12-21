
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  SESSION_CHANNEL_NAME,
  SESSION_EVENTS,
  startSessionEvents,
  stopSessionEvents,
  subscribeToSessionEvents,
  publishSessionEvent,
} from './sessionEvents'


let channels
let subscriptions


class MockBroadcastChannel {
  constructor(name) {
    this.name = name
    this.onmessage = null
    this.postMessage = vi.fn()
    this.close = vi.fn()

    channels.push(this)
  }

  receive(data) {
    this.onmessage?.({ data })
  }
}


function subscribe(listener = vi.fn()) {
  const unsubscribe =
    subscribeToSessionEvents(listener)

  subscriptions.push(unsubscribe)

  return { listener, unsubscribe }
}


beforeEach(() => {
  channels = []
  subscriptions = []

  vi.stubGlobal(
    'BroadcastChannel',
    MockBroadcastChannel
  )
})


afterEach(() => {
  stopSessionEvents()

  for (const unsubscribe of subscriptions) {
    unsubscribe()
  }

  vi.unstubAllGlobals()
})


describe('Session event lifecycle', () => {
  it('creates the expected broadcast channel', () => {
    startSessionEvents()

    expect(channels).toHaveLength(1)

    expect(channels[0].name).toBe(
      SESSION_CHANNEL_NAME
    )
  })

  it('does not create duplicate channels', () => {
    startSessionEvents()
    startSessionEvents()

    expect(channels).toHaveLength(1)
  })

  it('closes the active channel', () => {
    startSessionEvents()

    stopSessionEvents()

    expect(
      channels[0].close
    ).toHaveBeenCalledTimes(1)

    expect(channels[0].onmessage).toBeNull()
  })

  it('supports repeated stopping', () => {
    expect(() => {
      stopSessionEvents()
      stopSessionEvents()
    }).not.toThrow()
  })

  it('supports restarting after stopping', () => {
    startSessionEvents()
    stopSessionEvents()
    startSessionEvents()

    expect(channels).toHaveLength(2)
  })

  it('supports browsers without BroadcastChannel', () => {
    vi.stubGlobal(
      'BroadcastChannel',
      undefined
    )

    expect(() => {
      startSessionEvents()
    }).not.toThrow()

    expect(channels).toHaveLength(0)
  })
})


describe('Local session notifications', () => {
  it.each(Object.values(SESSION_EVENTS))(
    'notifies local listeners about %s',
    (type) => {
      const { listener } = subscribe()

      publishSessionEvent(type)

      expect(listener).toHaveBeenCalledWith({
        type,
        remote: false,
      })
    }
  )

  it('notifies multiple subscribers', () => {
    const first = subscribe()
    const second = subscribe()

    publishSessionEvent(
      SESSION_EVENTS.LOGOUT
    )

    expect(first.listener)
      .toHaveBeenCalledTimes(1)

    expect(second.listener)
      .toHaveBeenCalledTimes(1)
  })

  it('supports unsubscribing listeners', () => {
    const { listener, unsubscribe } =
      subscribe()

    unsubscribe()

    publishSessionEvent(
      SESSION_EVENTS.LOGOUT
    )

    expect(listener).not.toHaveBeenCalled()
  })

  it.each([
    null,
    undefined,
    '',
    123,
    {},
  ])('rejects invalid listeners: %j', (listener) => {
    expect(() => {
      subscribeToSessionEvents(listener)
    }).toThrow(TypeError)
  })

  it.each([
    null,
    undefined,
    '',
    'unknown',
    123,
  ])('rejects invalid events: %j', (type) => {
    expect(() => {
      publishSessionEvent(type)
    }).toThrow(TypeError)
  })
})


describe('Cross-tab session notifications', () => {
  it.each(Object.values(SESSION_EVENTS))(
    'broadcasts the %s event',
    (type) => {
      startSessionEvents()

      publishSessionEvent(type)

      expect(
        channels[0].postMessage
      ).toHaveBeenCalledWith({ type })
    }
  )

  it('supports local-only notifications', () => {
    startSessionEvents()

    const { listener } = subscribe()

    publishSessionEvent(
      SESSION_EVENTS.INVALIDATED,
      { broadcast: false }
    )

    expect(listener).toHaveBeenCalledTimes(1)

    expect(
      channels[0].postMessage
    ).not.toHaveBeenCalled()
  })

  it.each(Object.values(SESSION_EVENTS))(
    'receives remote %s events',
    (type) => {
      startSessionEvents()

      const { listener } = subscribe()

      channels[0].receive({ type })

      expect(listener).toHaveBeenCalledWith({
        type,
        remote: true,
      })
    }
  )

  it.each([
    null,
    undefined,
    '',
    {},
    { type: 'unknown' },
    { type: 123 },
  ])('ignores malformed messages: %j', (data) => {
    startSessionEvents()

    const { listener } = subscribe()

    channels[0].receive(data)

    expect(listener).not.toHaveBeenCalled()
  })

  it('does not rebroadcast received events', () => {
    startSessionEvents()

    subscribe()

    channels[0].receive({
      type: SESSION_EVENTS.LOGOUT,
    })

    expect(
      channels[0].postMessage
    ).not.toHaveBeenCalled()
  })

  it('does not forward additional message properties', () => {
    startSessionEvents()

    const { listener } = subscribe()

    channels[0].receive({
      type: SESSION_EVENTS.LOGIN,
      access_token: 'unexpected-token',
      password: 'unexpected-password',
    })

    expect(listener).toHaveBeenCalledWith({
      type: SESSION_EVENTS.LOGIN,
      remote: true,
    })
  })
})
