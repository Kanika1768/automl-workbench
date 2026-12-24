import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getRegisteredModel,
} from '../api/registeredModels'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


/**
 * Retrieve complete metadata for an individual
 * registered machine learning model.
 */
export function useRegisteredModel(modelId) {
  const [result, setResult] = useState(null)

  const [request, setRequest] = useState(() => ({
    modelId,
    version: 0,
  }))

  const controllerRef = useRef(null)


  // Reset request identity whenever the selected
  // registered model changes.

  if (request.modelId !== modelId) {
    setRequest({
      modelId,
      version: request.version + 1,
    })
  }


  const requestVersion = request.version


  // ==========================================================
  // Refresh the currently selected registered model.
  // ==========================================================

  const reload = useCallback(() => {
    controllerRef.current?.abort()

    setRequest((previous) => ({
      ...previous,
      version: previous.version + 1,
    }))
  }, [])


  // ==========================================================
  // Retrieve the selected registered model.
  // ==========================================================

  useEffect(() => {
    if (!modelId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadRegisteredModel() {
      try {
        const model = await getRegisteredModel(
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
          model,
          error: null,
          status: 'success',
        })
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          isRequestCancelled(requestError)
        ) {
          return
        }

        setResult({
          modelId,
          requestVersion,
          model: null,

          error: getApiErrorMessage(
            requestError,
            'Unable to load registered model details.',
          ),

          status: 'error',
        })
      }
    }


    loadRegisteredModel()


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


  // ==========================================================
  // Expose only the current request's result.
  // ==========================================================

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
    model:
      currentResult?.model ?? null,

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