
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  DEFAULT_DATASET_PAGE_SIZE,
  listDatasets,
} from '../api/datasets'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useDatasets() {
  const pageSize = DEFAULT_DATASET_PAGE_SIZE

  const [page, setPage] = useState(1)

  const [datasets, setDatasets] = useState([])

  const [total, setTotal] = useState(0)

  const [status, setStatus] = useState('loading')

  const [error, setError] = useState(null)

  const [requestVersion, setRequestVersion] =
    useState(0)

  const controllerRef = useRef(null)

  const totalPages = Math.max(
    1,
    Math.ceil(total / pageSize),
  )


  const reload = useCallback(
    ({ resetPage = false } = {}) => {
      controllerRef.current?.abort()

      setStatus('loading')
      setError(null)
      setDatasets([])

      if (resetPage) {
        setPage(1)
      }

      setRequestVersion(
        (previous) => previous + 1,
      )
    },
    [],
  )


  const goToPage = useCallback(
    (nextPage) => {
      if (
        !Number.isInteger(nextPage) ||
        nextPage < 1 ||
        nextPage > totalPages ||
        nextPage === page
      ) {
        return
      }

      controllerRef.current?.abort()

      setStatus('loading')
      setError(null)
      setDatasets([])
      setPage(nextPage)
    },
    [page, totalPages],
  )


  useEffect(() => {
    const controller = new AbortController()

    controllerRef.current = controller

    let active = true

    async function loadDatasets() {
      setStatus('loading')
      setError(null)
      setDatasets([])

      try {
        const result = await listDatasets({
          limit: pageSize,
          offset: (page - 1) * pageSize,
          signal: controller.signal,
        })

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        const lastPage = Math.max(
          1,
          Math.ceil(result.total / pageSize),
        )

        setTotal(result.total)

        if (page > lastPage) {
          setPage(lastPage)
          return
        }

        setDatasets(result.datasets)
        setStatus('success')
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          isRequestCancelled(requestError)
        ) {
          return
        }

        setError(
          getApiErrorMessage(requestError),
        )

        setStatus('error')
      }
    }

    loadDatasets()

    return () => {
      active = false
      controller.abort()

      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
      }
    }
  }, [page, pageSize, requestVersion])


  return {
    datasets,
    total,
    page,
    pageSize,
    totalPages,

    status,
    error,

    reload,
    goToPage,

    isLoading: status === 'loading',
    isSuccess: status === 'success',
    isError: status === 'error',

    hasPreviousPage: page > 1,
    hasNextPage: page < totalPages,
  }
}
