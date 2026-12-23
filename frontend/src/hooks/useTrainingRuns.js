
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  DEFAULT_TRAINING_RUN_PAGE_SIZE,
  MAX_TRAINING_RUN_OFFSET,
  listTrainingRuns,
} from '../api/trainingRuns'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'

const PAGE_SIZE =
  DEFAULT_TRAINING_RUN_PAGE_SIZE

const MAX_ACCESSIBLE_PAGE =
  Math.floor(MAX_TRAINING_RUN_OFFSET / PAGE_SIZE) + 1

const ACTIVE_RUN_STATUSES = new Set([
  'pending',
  'running',
])

function getTotalPages(total) {
  return Math.min(
    MAX_ACCESSIBLE_PAGE,
    Math.max(1, Math.ceil(total / PAGE_SIZE)),
  )
}

function createInitialState() {
  return {
    runs: [],
    total: 0,
    status: 'loading',
    error: null,
  }
}

/**
 * Retrieve paginated training history.
 *
 * Mount within an experiment-scoped component
 * keyed by the experiment ID.
 */
export function useTrainingRuns(experimentId) {
  const [page, setPage] = useState(1)

  const [requestVersion, setRequestVersion] =
    useState(0)

  const [state, setState] = useState(
    createInitialState,
  )

  const controllerRef = useRef(null)

  const {
    runs,
    total,
    status,
    error,
  } = state

  const totalPages = getTotalPages(total)

  function prepareRequest() {
    controllerRef.current?.abort()

    setState((previous) => ({
      ...previous,
      runs: [],
      status: 'loading',
      error: null,
    }))
  }

  function reload({ resetPage = false } = {}) {
    prepareRequest()

    if (resetPage) {
      setPage(1)
    }

    setRequestVersion(
      (previous) => previous + 1,
    )
  }

  function goToPage(nextPage) {
    if (
      !Number.isInteger(nextPage) ||
      nextPage < 1 ||
      nextPage > totalPages ||
      nextPage === page
    ) {
      return false
    }

    prepareRequest()

    setPage(nextPage)

    return true
  }

  useEffect(() => {
    if (!experimentId) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let active = true

    async function loadTrainingRuns() {
      try {
        const response = await listTrainingRuns(
          experimentId,
          {
            limit: PAGE_SIZE,
            offset: (page - 1) * PAGE_SIZE,
            signal: controller.signal,
          },
        )

        if (
          !active ||
          controller.signal.aborted
        ) {
          return
        }

        const lastPage = getTotalPages(
          response.total,
        )

        if (page > lastPage) {
          setState({
            runs: [],
            total: response.total,
            status: 'loading',
            error: null,
          })

          setPage(lastPage)

          return
        }

        setState({
          runs: response.runs,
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

        setState((previous) => ({
          ...previous,
          runs: [],
          status: 'error',
          error: getApiErrorMessage(
            requestError,
            'Unable to load training history.',
          ),
        }))
      }
    }

    loadTrainingRuns()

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

  const currentStatus =
    experimentId ? status : 'idle'

  const isSuccess =
    currentStatus === 'success'

  const activeRuns = isSuccess
    ? runs.filter((run) =>
        ACTIVE_RUN_STATUSES.has(run.status),
      )
    : []

  return {
    runs: experimentId ? runs : [],
    total: experimentId ? total : 0,
    page,
    pageSize: PAGE_SIZE,
    totalPages,
    status: currentStatus,
    error: experimentId ? error : null,

    reload,
    goToPage,

    activeRuns,
    hasActiveRun: activeRuns.length > 0,

    isLatestPage: page === 1,

    isIdle: currentStatus === 'idle',
    isLoading: currentStatus === 'loading',
    isSuccess,
    isError: currentStatus === 'error',

    hasPreviousPage: page > 1,
    hasNextPage: page < totalPages,
  }
}
