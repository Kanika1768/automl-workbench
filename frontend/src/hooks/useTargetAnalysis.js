
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getTargetAnalysis,
} from '../api/analysis'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useTargetAnalysis(
  datasetId,
  targetColumn,
) {
  const [result, setResult] = useState(null)

  const [
    requestVersion,
    setRequestVersion,
  ] = useState(0)

  const controllerRef = useRef(null)


  const reload = useCallback(() => {
    controllerRef.current?.abort()

    setRequestVersion(
      (previous) => previous + 1,
    )
  }, [])


  const hasTarget =
    typeof targetColumn === 'string' &&
    targetColumn.length > 0


  useEffect(() => {
    if (!datasetId || !hasTarget) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadTargetAnalysis() {
      try {
        const analysis = await getTargetAnalysis(
          datasetId,
          targetColumn,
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
          datasetId,
          targetColumn,
          requestVersion,
          analysis,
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
          datasetId,
          targetColumn,
          requestVersion,
          analysis: null,
          error: getApiErrorMessage(
            requestError,
          ),
          status: 'error',
        })
      }
    }


    loadTargetAnalysis()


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
    datasetId,
    targetColumn,
    hasTarget,
    requestVersion,
  ])


  const currentResult =
    result?.datasetId === datasetId &&
    result?.targetColumn === targetColumn &&
    result?.requestVersion === requestVersion
      ? result
      : null


  const status =
    !datasetId || !hasTarget
      ? 'idle'
      : currentResult?.status ?? 'loading'


  return {
    analysis:
      currentResult?.analysis ?? null,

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
