
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getDataset,
} from '../api/datasets'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useDataset(datasetId) {
  const [result, setResult] =
    useState(null)

  const [request, setRequest] =
    useState(() => ({
      datasetId,
      version: 0,
    }))

  const controllerRef = useRef(null)


  // Invalidate the previous request identity
  // whenever the selected dataset changes.

  if (request.datasetId !== datasetId) {
    setRequest({
      datasetId,
      version: request.version + 1,
    })
  }

  const requestVersion = request.version


  // Refresh or retry the current dataset request.

  const reload = useCallback(() => {
    controllerRef.current?.abort()

    setRequest((previous) => ({
      ...previous,
      version: previous.version + 1,
    }))
  }, [])


  // Retrieve dataset metadata.

  useEffect(() => {
    if (!datasetId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadDataset() {
      try {
        const dataset = await getDataset(
          datasetId,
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
          requestVersion,
          dataset,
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
          requestVersion,
          dataset: null,
          error: getApiErrorMessage(
            requestError,
          ),
          status: 'error',
        })
      }
    }

    loadDataset()


    // Cancel obsolete requests when the dataset
    // changes, reload is requested, or the
    // consuming component unmounts.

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


  // Only expose results belonging to the
  // current dataset and request generation.

  const currentResult =
    request.datasetId === datasetId &&
    result?.datasetId === datasetId &&
    result?.requestVersion === requestVersion
      ? result
      : null


  const status = !datasetId
    ? 'idle'
    : currentResult?.status ?? 'loading'


  return {
    dataset: currentResult?.dataset ?? null,
    error: currentResult?.error ?? null,
    status,
    reload,

    isIdle: status === 'idle',
    isLoading: status === 'loading',
    isSuccess: status === 'success',
    isError: status === 'error',
  }
}
