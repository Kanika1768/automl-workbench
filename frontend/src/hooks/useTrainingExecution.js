
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  executeTrainingRun,
} from '../api/trainingRuns'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const TERMINAL_RUN_STATUSES = new Set([
  'succeeded',
  'failed',
])

function createInitialState() {
  return {
    status: 'idle',
    run: null,
    error: null,
  }
}

function isValidExperimentId(experimentId) {
  return (
    typeof experimentId === 'string' &&
    UUID_PATTERN.test(experimentId)
  )
}

function isValidTrainingResponse(run, experimentId) {
  return (
    run !== null &&
    typeof run === 'object' &&
    typeof run.id === 'string' &&
    UUID_PATTERN.test(run.id) &&
    typeof run.experiment_id === 'string' &&
    run.experiment_id.toLowerCase() ===
      experimentId.toLowerCase() &&
    TERMINAL_RUN_STATUSES.has(run.status)
  )
}

function getUncertainMessage(error) {
  return (
    `${getApiErrorMessage(
      error,
      'The training request could not be completed.',
    )} ` +
    'Training execution could not be confirmed. ' +
    'Check training history before starting another run.'
  )
}

/**
 * Execute a training run for a single experiment.
 *
 * Mount this hook within an experiment-scoped component
 * keyed by the experiment ID.
 */
export function useTrainingExecution(experimentId) {
  const [state, setState] = useState(
    createInitialState,
  )

  const controllerRef = useRef(null)

  const submissionLockRef = useRef(false)

  const recoveryRequiredRef = useRef(false)

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    }
  }, [])

  async function startTraining({
    searchBudgetSeconds = 0,
  } = {}) {
    if (
      submissionLockRef.current ||
      recoveryRequiredRef.current
    ) {
      return null
    }

    if (!isValidExperimentId(experimentId)) {
      setState({
        status: 'error',
        run: null,
        error: 'Invalid experiment ID.',
      })

      return null
    }

    const controller = new AbortController()

    controllerRef.current = controller
    submissionLockRef.current = true

    setState({
      status: 'submitting',
      run: null,
      error: null,
    })

    try {
      const run = await executeTrainingRun(
        experimentId,
        {
          signal: controller.signal,
          ...(searchBudgetSeconds !== 0
            ? { searchBudgetSeconds }
            : {}),
        },
      )

      if (controller.signal.aborted) {
        return null
      }

      if (
        !isValidTrainingResponse(run, experimentId)
      ) {
        recoveryRequiredRef.current = true

        setState({
          status: 'uncertain',
          run: null,
          error:
            'The server returned an unexpected training response. ' +
            'Check training history before starting another run.',
        })

        return null
      }

      setState({
        status: 'completed',
        run,
        error: null,
      })

      return run
    } catch (requestError) {
      if (controller.signal.aborted) {
        return null
      }

      const status = getApiErrorStatus(
        requestError,
      )

      if (
        requestError instanceof
        RequestRetryRequiredError
      ) {
        setState({
          status: 'error',
          run: null,
          error: requestError.message,
        })

        return null
      }

      if (status === 409) {
        recoveryRequiredRef.current = true

        setState({
          status: 'conflict',
          run: null,
          error: getApiErrorMessage(
            requestError,
            'Another training run is already active.',
          ),
        })

        return null
      }

      if (
        status === null ||
        status === 408 ||
        status >= 500
      ) {
        recoveryRequiredRef.current = true

        setState({
          status: 'uncertain',
          run: null,
          error: getUncertainMessage(
            requestError,
          ),
        })

        return null
      }

      setState({
        status: 'error',
        run: null,
        error: getApiErrorMessage(
          requestError,
          'Unable to start training.',
        ),
      })

      return null
    } finally {
      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
        submissionLockRef.current = false
      }
    }
  }

  function reset() {
    if (
      submissionLockRef.current ||
      recoveryRequiredRef.current
    ) {
      return false
    }

    setState(createInitialState())

    return true
  }

  /**
   * Call only after training history has been checked
   * and the user has explicitly acknowledged recovery.
   */
  function acknowledgeRecovery() {
    if (
      submissionLockRef.current ||
      !recoveryRequiredRef.current
    ) {
      return false
    }

    recoveryRequiredRef.current = false

    setState(createInitialState())

    return true
  }

  const { status, run, error } = state

  const isSubmitting = status === 'submitting'

  const requiresHistoryCheck =
    status === 'conflict' ||
    status === 'uncertain'

  return {
    status,
    run,
    error,

    startTraining,
    reset,
    acknowledgeRecovery,

    isIdle: status === 'idle',
    isSubmitting,
    isCompleted: status === 'completed',
    isError: status === 'error',
    isConflict: status === 'conflict',
    isUncertain: status === 'uncertain',

    isTrainingSuccessful:
      status === 'completed' &&
      run?.status === 'succeeded',

    isTrainingFailed:
      status === 'completed' &&
      run?.status === 'failed',

    requiresHistoryCheck,

    canStartTraining:
      isValidExperimentId(experimentId) &&
      !isSubmitting &&
      !requiresHistoryCheck,
  }
}
