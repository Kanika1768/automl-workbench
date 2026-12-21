
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getDataset,
  getDatasetPreview,
} from '../api/datasets'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useDatasetPreview(datasetId) {
  const [result, setResult] = useState(null)

  const [requestVersion, setRequestVersion] =
    useState(0)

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

    async function loadPreview() {
      try {
        const [metadata, preview] =
          await Promise.all([
            getDataset(datasetId, {
              signal: controller.signal,
            }),

            getDatasetPreview(datasetId, {
              signal: controller.signal,
            }),
          ])

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        setResult({
          datasetId,
          requestVersion,
          metadata,
          preview,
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

        controller.abort()

        setResult({
          datasetId,
          requestVersion,
          metadata: null,
          preview: null,
          error: getApiErrorMessage(
            requestError,
          ),
          status: 'error',
        })
      }
    }

    loadPreview()

    return () => {
      active = false
      controller.abort()

      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
      }
    }
  }, [datasetId, requestVersion])


  const currentResult =
    datasetId &&
    result?.datasetId === datasetId &&
    result?.requestVersion === requestVersion
      ? result
      : null

  const status = !datasetId
    ? 'idle'
    : currentResult?.status ?? 'loading'


  return {
    metadata: currentResult?.metadata ?? null,

    preview: currentResult?.preview ?? null,

    error: currentResult?.error ?? null,

    status,
    reload,

    isLoading: status === 'loading',
    isSuccess: status === 'success',
    isError: status === 'error',
  }
}
