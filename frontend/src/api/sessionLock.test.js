
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  SESSION_LOCK_NAME,
  withSessionLock,
} from './sessionLock'


function deferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}


describe('Session operation locking', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('executes a session operation', async () => {
    const operation = vi.fn(async () => 'success')

    const result = await withSessionLock(operation)

    expect(result).toBe('success')
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('supports synchronous operation results', async () => {
    await expect(
      withSessionLock(() => 42)
    ).resolves.toBe(42)
  })

  it.each([
    null,
    undefined,
    '',
    123,
    {},
  ])('rejects invalid operations: %j', (operation) => {
    expect(() => {
      withSessionLock(operation)
    }).toThrow(TypeError)
  })

  it('serializes concurrent operations', async () => {
    const gate = deferred()
    const events = []

    const first = withSessionLock(async () => {
      events.push('first-start')

      await gate.promise

      events.push('first-end')
    })

    const second = withSessionLock(async () => {
      events.push('second-start')
      events.push('second-end')
    })

    await Promise.resolve()

    expect(events).toEqual(['first-start'])

    gate.resolve()

    await Promise.all([first, second])

    expect(events).toEqual([
      'first-start',
      'first-end',
      'second-start',
      'second-end',
    ])
  })

  it('propagates operation failures', async () => {
    const error = new Error('Operation failed')

    await expect(
      withSessionLock(async () => {
        throw error
      })
    ).rejects.toBe(error)
  })

  it('continues processing after a failure', async () => {
    const first = withSessionLock(async () => {
      throw new Error('First operation failed')
    })

    const second = withSessionLock(
      async () => 'second succeeded'
    )

    await expect(first).rejects.toThrow(
      'First operation failed'
    )

    await expect(second).resolves.toBe(
      'second succeeded'
    )
  })

  it('continues after a synchronous exception', async () => {
    await expect(
      withSessionLock(() => {
        throw new Error('Synchronous failure')
      })
    ).rejects.toThrow('Synchronous failure')

    await expect(
      withSessionLock(() => 'recovered')
    ).resolves.toBe('recovered')
  })

  it('uses Web Locks when available', async () => {
    const request = vi.fn(
      async (_name, _options, callback) => callback()
    )

    vi.stubGlobal('navigator', {
      locks: { request },
    })

    const operation = vi.fn(async () => 'locked')

    await expect(
      withSessionLock(operation)
    ).resolves.toBe('locked')

    expect(request).toHaveBeenCalledWith(
      SESSION_LOCK_NAME,
      { mode: 'exclusive' },
      operation
    )
  })

  it('propagates Web Locks failures', async () => {
    const error = new Error('Lock unavailable')

    const request = vi.fn()
      .mockRejectedValue(error)

    vi.stubGlobal('navigator', {
      locks: { request },
    })

    const operation = vi.fn()

    await expect(
      withSessionLock(operation)
    ).rejects.toBe(error)

    expect(operation).not.toHaveBeenCalled()
  })

  it('falls back when Web Locks is unavailable', async () => {
    vi.stubGlobal('navigator', {
      locks: undefined,
    })

    await expect(
      withSessionLock(async () => 'fallback')
    ).resolves.toBe('fallback')
  })
})
