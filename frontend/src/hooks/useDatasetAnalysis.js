
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getDatasetAnalysis,
  DEFAULT_HISTOGRAM_BINS,
  DEFAULT_TOP_CATEGORIES,
} from '../api/analysis'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useDatasetAnalysis(
  datasetId,
  {
    bins = DEFAULT_HISTOGRAM_BINS,
    topN = DEFAULT_TOP_CATEGORIES,
  } = {},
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


  useEffect(() => {
    if (!datasetId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadAnalysis() {
      try {
        const analysis = await getDatasetAnalysis(
          datasetId,
          {
            bins,
            topN,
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
          bins,
          topN,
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
          bins,
          topN,
          requestVersion,
          analysis: null,
          error: getApiErrorMessage(
            requestError,
          ),
          status: 'error',
        })
      }
    }


    loadAnalysis()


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
    bins,
    topN,
    requestVersion,
  ])


  const currentResult =
    result?.datasetId === datasetId &&
    result?.bins === bins &&
    result?.topN === topN &&
    result?.requestVersion === requestVersion
      ? result
      : null


  const status = !datasetId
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
