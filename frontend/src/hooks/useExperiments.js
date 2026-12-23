
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  DEFAULT_EXPERIMENT_PAGE_SIZE,
  MAX_EXPERIMENT_OFFSET,
  listExperiments,
} from '../api/experiments'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useExperiments() {
  const pageSize = DEFAULT_EXPERIMENT_PAGE_SIZE

  const [page, setPage] = useState(1)

  const [experiments, setExperiments] =
    useState([])

  const [total, setTotal] = useState(0)

  const [status, setStatus] =
    useState('loading')

  const [error, setError] = useState(null)

  const [requestVersion, setRequestVersion] =
    useState(0)

  const controllerRef = useRef(null)


  const maxAccessiblePage =
    Math.floor(MAX_EXPERIMENT_OFFSET / pageSize) + 1

  const totalPages = Math.min(
    maxAccessiblePage,
    Math.max(
      1,
      Math.ceil(total / pageSize),
    ),
  )


  // ==========================================================
  // Reload the current page or return to the first page.
  // ==========================================================

  const reload = useCallback(
    ({ resetPage = false } = {}) => {
      controllerRef.current?.abort()

      setStatus('loading')
      setError(null)
      setExperiments([])

      if (resetPage) {
        setPage(1)
      }

      setRequestVersion(
        (previous) => previous + 1,
      )
    },
    [],
  )


  // ==========================================================
  // Navigate between valid experiment pages.
  // ==========================================================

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
      setExperiments([])

      setPage(nextPage)
    },
    [page, totalPages],
  )


  // ==========================================================
  // Retrieve experiments from the backend.
  // ==========================================================

  useEffect(() => {
    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadExperiments() {
      setStatus('loading')
      setError(null)
      setExperiments([])

      try {
        const result = await listExperiments({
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


        const lastPage = Math.min(
          maxAccessiblePage,
          Math.max(
            1,
            Math.ceil(result.total / pageSize),
          ),
        )

        setTotal(result.total)


        // The current page may no longer exist after
        // an experiment has been deleted.

        if (page > lastPage) {
          setPage(lastPage)
          return
        }


        setExperiments(result.experiments)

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


    loadExperiments()


    // Cancel obsolete requests when dependencies
    // change or the component unmounts.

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
    page,
    pageSize,
    requestVersion,
    maxAccessiblePage,
  ])


  // ==========================================================
  // Public hook interface.
  // ==========================================================

  return {
    experiments,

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
