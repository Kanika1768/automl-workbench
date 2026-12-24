
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getModelInputSchema,
} from '../api/predictions'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'

/**
 * Retrieve the original input feature requirements
 * of a selected registered model.
 */
export function useModelInputSchema(modelId) {
  const [result, setResult] = useState(null)

  const [request, setRequest] = useState(() => ({
    modelId,
    version: 0,
  }))

  const controllerRef = useRef(null)

  if (request.modelId !== modelId) {
    setRequest({
      modelId,
      version: request.version + 1,
    })
  }

  const requestVersion = request.version

  const reload = useCallback(() => {
    controllerRef.current?.abort()

    setRequest((previous) => ({
      ...previous,
      version: previous.version + 1,
    }))
  }, [])

  useEffect(() => {
    if (!modelId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true

    async function loadInputSchema() {
      try {
        const schema = await getModelInputSchema(
          modelId,
          {
            signal: controller.signal,
          },
        )

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        setResult({
          modelId,
          requestVersion,
          schema,
          error: null,
          status: 'success',
        })
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        if (isRequestCancelled(requestError)) {
          setResult({
            modelId,
            requestVersion,
            schema: null,
            error: 'The request was cancelled.',
            status: 'error',
          })

          return
        }

        setResult({
          modelId,
          requestVersion,
          schema: null,

          error: getApiErrorMessage(
            requestError,
            'Unable to load model input requirements.',
          ),

          status: 'error',
        })
      }
    }

    loadInputSchema()

    return () => {
      active = false

      controller.abort()

      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
      }
    }
  }, [
    modelId,
    requestVersion,
  ])

  const currentResult =
    request.modelId === modelId &&
    result?.modelId === modelId &&
    result?.requestVersion === requestVersion
      ? result
      : null

  const status = !modelId
    ? 'idle'
    : currentResult?.status ?? 'loading'

  return {
    schema:
      currentResult?.schema ?? null,

    error:
      currentResult?.error ?? null,

    status,

    reload,

    isIdle: status === 'idle',

    isLoading: status === 'loading',

    isSuccess: status === 'success',

    isError: status === 'error',
  }
}
