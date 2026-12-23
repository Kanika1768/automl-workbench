
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getExperiment,
} from '../api/experiments'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useExperiment(experimentId) {
  const [result, setResult] = useState(null)

  const [request, setRequest] = useState(() => ({
    experimentId,
    version: 0,
  }))

  const controllerRef = useRef(null)


  // Reset request identity whenever the selected
  // experiment changes.

  if (request.experimentId !== experimentId) {
    setRequest({
      experimentId,
      version: request.version + 1,
    })
  }


  const requestVersion = request.version


  // ==========================================================
  // Refresh the currently selected experiment.
  // ==========================================================

  const reload = useCallback(() => {
    controllerRef.current?.abort()

    setRequest((previous) => ({
      ...previous,
      version: previous.version + 1,
    }))
  }, [])


  // ==========================================================
  // Retrieve the selected experiment.
  // ==========================================================

  useEffect(() => {
    if (!experimentId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadExperiment() {
      try {
        const experiment = await getExperiment(
          experimentId,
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
          experimentId,
          requestVersion,
          experiment,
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
          experimentId,
          requestVersion,
          experiment: null,

          error: getApiErrorMessage(
            requestError,
          ),

          status: 'error',
        })
      }
    }


    loadExperiment()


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
    experimentId,
    requestVersion,
  ])


  // ==========================================================
  // Expose only the current request's result.
  // ==========================================================

  const currentResult =
    request.experimentId === experimentId &&
    result?.experimentId === experimentId &&
    result?.requestVersion === requestVersion
      ? result
      : null


  const status = !experimentId
    ? 'idle'
    : currentResult?.status ?? 'loading'


  return {
    experiment:
      currentResult?.experiment ?? null,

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
