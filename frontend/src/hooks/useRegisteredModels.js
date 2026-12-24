import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  DEFAULT_REGISTERED_MODEL_PAGE_SIZE,
  MAX_REGISTERED_MODEL_OFFSET,
  listRegisteredModels,
} from '../api/registeredModels'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


const PAGE_SIZE =
  DEFAULT_REGISTERED_MODEL_PAGE_SIZE

const MAX_ACCESSIBLE_PAGE =
  Math.floor(
    MAX_REGISTERED_MODEL_OFFSET / PAGE_SIZE,
  ) + 1


function getTotalPages(total) {
  return Math.min(
    MAX_ACCESSIBLE_PAGE,
    Math.max(
      1,
      Math.ceil(total / PAGE_SIZE),
    ),
  )
}


/**
 * Retrieve and manage a paginated collection
 * of owned registered models.
 */
export function useRegisteredModels({
  experimentId,
} = {}) {
  const [request, setRequest] = useState(() => ({
    experimentId,
    page: 1,
    version: 0,
  }))

  const [result, setResult] = useState(null)

  const controllerRef = useRef(null)


  // Reset pagination whenever the experiment
  // filter changes.

  if (request.experimentId !== experimentId) {
    setRequest({
      experimentId,
      page: 1,
      version: request.version + 1,
    })
  }


  const {
    page,
    version: requestVersion,
  } = request


  // Expose only data belonging to the current
  // experiment filter.

  const matchingResult =
    request.experimentId === experimentId &&
    result?.experimentId === experimentId
      ? result
      : null


  const currentResult =
    matchingResult?.page === page &&
    matchingResult?.requestVersion === requestVersion
      ? matchingResult
      : null


  const models = currentResult?.models ?? []

  const total = matchingResult?.total ?? 0

  const status = currentResult?.status ?? 'loading'

  const error = currentResult?.error ?? null

  const totalPages = getTotalPages(total)


  // ==========================================================
  // Reload the current page or return to the first page.
  // ==========================================================

  const reload = useCallback(
    ({ resetPage = false } = {}) => {
      controllerRef.current?.abort()

      setRequest((previous) => ({
        ...previous,
        page: resetPage ? 1 : previous.page,
        version: previous.version + 1,
      }))
    },
    [],
  )


  // ==========================================================
  // Navigate between valid registered model pages.
  // ==========================================================

  const goToPage = useCallback(
    (nextPage) => {
      if (
        !Number.isInteger(nextPage) ||
        nextPage < 1 ||
        nextPage > totalPages ||
        nextPage === page
      ) {
        return false
      }

      controllerRef.current?.abort()

      setRequest((previous) => ({
        ...previous,
        page: nextPage,
        version: previous.version + 1,
      }))

      return true
    },
    [page, totalPages],
  )


  // ==========================================================
  // Retrieve registered models from the backend.
  // ==========================================================

  useEffect(() => {
    const controller = new AbortController()

    controllerRef.current = controller

    let active = true


    async function loadRegisteredModels() {
      try {
        const response = await listRegisteredModels({
          experimentId,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          signal: controller.signal,
        })

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }


        const lastPage = getTotalPages(
          response.total,
        )


        // Deletion may cause the current page
        // to become unavailable.

        if (page > lastPage) {
          setResult({
            experimentId,
            page,
            requestVersion,
            models: [],
            total: response.total,
            status: 'loading',
            error: null,
          })

          setRequest((previous) => ({
            ...previous,
            page: lastPage,
            version: previous.version + 1,
          }))

          return
        }


        setResult({
          experimentId,
          page,
          requestVersion,
          models: response.models,
          total: response.total,
          status: 'success',
          error: null,
        })
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          isRequestCancelled(requestError)
        ) {
          return
        }

        setResult((previous) => ({
          experimentId,
          page,
          requestVersion,
          models: [],

          total:
            previous?.experimentId === experimentId
              ? previous?.total ?? 0
              : 0,

          status: 'error',

          error: getApiErrorMessage(
            requestError,
            'Unable to load registered models.',
          ),
        }))
      }
    }


    loadRegisteredModels()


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
    experimentId,
    page,
    requestVersion,
  ])


  // ==========================================================
  // Public hook interface.
  // ==========================================================

  return {
    models,

    total,
    page,
    pageSize: PAGE_SIZE,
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