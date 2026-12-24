
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  predictModel,
  predictModelBatch,
} from '../api/predictions'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function createInitialState() {
  return {
    status: 'idle',
    mode: null,
    result: null,
    error: null,
  }
}

function isValidModelId(modelId) {
  return (
    typeof modelId === 'string' &&
    UUID_PATTERN.test(modelId)
  )
}

function isValidPredictionResponse(
  response,
  modelId,
  mode,
  expectedCount,
) {
  if (
    response === null ||
    typeof response !== 'object' ||
    typeof response.model_id !== 'string' ||
    response.model_id.toLowerCase() !==
      modelId.toLowerCase()
  ) {
    return false
  }

  if (mode === 'single') {
    return (
      response.result !== null &&
      typeof response.result === 'object' &&
      !Array.isArray(response.result) &&
      Object.hasOwn(
        response.result,
        'prediction',
      )
    )
  }

  return (
    Array.isArray(response.predictions) &&
    response.prediction_count === expectedCount &&
    response.predictions.length === expectedCount &&
    response.predictions.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        Object.hasOwn(item, 'prediction'),
    )
  )
}

/**
 * Execute predictions for one registered model.
 *
 * Mount within a model-scoped component keyed
 * by the registered model ID.
 */
export function usePredictionExecution(modelId) {
  const [state, setState] = useState(
    createInitialState,
  )

  const controllerRef = useRef(null)

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    }
  }, [])

  async function executePrediction(
    mode,
    input,
  ) {
    if (controllerRef.current) {
      return null
    }

    if (!isValidModelId(modelId)) {
      setState({
        status: 'error',
        mode,
        result: null,
        error: 'Invalid registered model ID.',
      })

      return null
    }

    const controller = new AbortController()

    controllerRef.current = controller

    setState({
      status: 'submitting',
      mode,
      result: null,
      error: null,
    })

    try {
      const response =
        mode === 'single'
          ? await predictModel(
              modelId,
              input,
              {
                signal: controller.signal,
              },
            )
          : await predictModelBatch(
              modelId,
              input,
              {
                signal: controller.signal,
              },
            )

      if (
        controller.signal.aborted ||
        controllerRef.current !== controller
      ) {
        return null
      }

      const expectedCount =
        mode === 'single'
          ? 1
          : input.length

      if (
        !isValidPredictionResponse(
          response,
          modelId,
          mode,
          expectedCount,
        )
      ) {
        setState({
          status: 'error',
          mode,
          result: null,
          error:
            'The server returned an unexpected prediction response.',
        })

        return null
      }

      setState({
        status: 'success',
        mode,
        result: response,
        error: null,
      })

      return response
    } catch (requestError) {
      if (
        controller.signal.aborted ||
        controllerRef.current !== controller
      ) {
        return null
      }

      if (isRequestCancelled(requestError)) {
        setState(createInitialState())

        return null
      }

      setState({
        status: 'error',
        mode,
        result: null,

        error: getApiErrorMessage(
          requestError,
          'Unable to generate predictions.',
        ),
      })

      return null
    } finally {
      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
      }
    }
  }

  function executeSinglePrediction(features) {
    return executePrediction(
      'single',
      features,
    )
  }

  function executeBatchPrediction(records) {
    return executePrediction(
      'batch',
      records,
    )
  }

  function reset() {
    if (controllerRef.current) {
      return false
    }

    setState(createInitialState())

    return true
  }

  function cancel() {
    const controller = controllerRef.current

    if (!controller) {
      return false
    }

    controllerRef.current = null

    controller.abort()

    setState(createInitialState())

    return true
  }

  const {
    status,
    mode,
    result,
    error,
  } = state

  return {
    status,
    mode,
    result,
    error,

    executeSinglePrediction,
    executeBatchPrediction,

    reset,
    cancel,

    isIdle: status === 'idle',

    isSubmitting: status === 'submitting',

    isSuccess: status === 'success',

    isError: status === 'error',

    canExecute:
      isValidModelId(modelId) &&
      status !== 'submitting',
  }
}
