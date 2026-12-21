
export const SESSION_LOCK_NAME =
  'automl-workbench-auth-session'


let operationQueue = Promise.resolve()


export function withSessionLock(operation) {
  if (typeof operation !== 'function') {
    throw new TypeError(
      'Session operation must be a function.'
    )
  }

  const execute = async () => {
    const locks = globalThis.navigator?.locks

    if (typeof locks?.request === 'function') {
      return locks.request(
        SESSION_LOCK_NAME,
        { mode: 'exclusive' },
        operation
      )
    }

    return operation()
  }

  const result = operationQueue.then(execute)

  operationQueue = result.then(
    () => undefined,
    () => undefined
  )

  return result
}
