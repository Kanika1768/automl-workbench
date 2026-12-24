
import {
  act,
  renderHook,
} from '@testing-library/react'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  predictModel,
  predictModelBatch,
} from '../api/predictions'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  usePredictionExecution,
} from './usePredictionExecution'

vi.mock('../api/predictions', () => ({
  predictModel: vi.fn(),
  predictModelBatch: vi.fn(),
}))

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const SECOND_MODEL_ID =
  '22222222-2222-4222-8222-222222222222'

const FEATURES = {
  age: 25,
  income: 45000,
  region: 'Urban',
  active: false,
  experience: null,
}

const RECORDS = [
  FEATURES,
  {
    ...FEATURES,
    age: 45,
    active: true,
  },
]

const SINGLE_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.012,
  result: {
    prediction: 0,
    probabilities: [
      {
        label: 0,
        probability: 0.85,
      },
      {
        label: 1,
        probability: 0.15,
      },
    ],
  },
}

const BATCH_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.025,
  prediction_count: 2,
  predictions: [
    SINGLE_RESPONSE.result,
    {
      prediction: 1,
      probabilities: [
        {
          label: 0,
          probability: 0.2,
        },
        {
          label: 1,
          probability: 0.8,
        },
      ],
    },
  ],
}

function createDeferred() {
  let resolve
  let reject

  const promise = new Promise(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise
      reject = rejectPromise
    },
  )

  return {
    promise,
    resolve,
    reject,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('usePredictionExecution', () => {
  it('initializes with an idle execution state', () => {
    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    expect(result.current.isIdle).toBe(true)
    expect(result.current.canExecute).toBe(true)
    expect(result.current.mode).toBeNull()
    expect(result.current.result).toBeNull()
    expect(result.current.error).toBeNull()

    expect(predictModel).not.toHaveBeenCalled()

    expect(
      predictModelBatch,
    ).not.toHaveBeenCalled()
  })

  it('executes a single prediction and exposes its result', async () => {
    const request = createDeferred()

    predictModel.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let execution

    act(() => {
      execution =
        result.current.executeSinglePrediction(
          FEATURES,
        )
    })

    expect(result.current.isSubmitting).toBe(true)
    expect(result.current.canExecute).toBe(false)
    expect(result.current.mode).toBe('single')
    expect(result.current.result).toBeNull()

    expect(predictModel).toHaveBeenCalledWith(
      MODEL_ID,
      FEATURES,
      {
        signal: expect.any(AbortSignal),
      },
    )

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)

      expect(await execution).toEqual(
        SINGLE_RESPONSE,
      )
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.canExecute).toBe(true)

    expect(result.current.result).toEqual(
      SINGLE_RESPONSE,
    )

    expect(result.current.error).toBeNull()
  })

  it('executes batch predictions and preserves result order', async () => {
    predictModelBatch.mockResolvedValue(
      BATCH_RESPONSE,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      const response =
        await result.current.executeBatchPrediction(
          RECORDS,
        )

      expect(response).toEqual(BATCH_RESPONSE)
    })

    expect(
      predictModelBatch,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      RECORDS,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.mode).toBe('batch')

    expect(
      result.current.result.predictions.map(
        (item) => item.prediction,
      ),
    ).toEqual([0, 1])
  })

  it('prevents concurrent single and batch submissions', async () => {
    const request = createDeferred()

    predictModel.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let firstExecution
    let duplicateExecution
    let batchExecution

    act(() => {
      firstExecution =
        result.current.executeSinglePrediction(
          FEATURES,
        )

      duplicateExecution =
        result.current.executeSinglePrediction(
          FEATURES,
        )

      batchExecution =
        result.current.executeBatchPrediction(
          RECORDS,
        )
    })

    expect(
      await duplicateExecution,
    ).toBeNull()

    expect(await batchExecution).toBeNull()

    expect(predictModel).toHaveBeenCalledOnce()

    expect(
      predictModelBatch,
    ).not.toHaveBeenCalled()

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)
      await firstExecution
    })

    expect(result.current.isSuccess).toBe(true)
  })

  it('rejects execution without a valid model ID', async () => {
    const { result } = renderHook(
      () => usePredictionExecution(null),
    )

    expect(result.current.canExecute).toBe(false)

    await act(async () => {
      const response =
        await result.current.executeSinglePrediction(
          FEATURES,
        )

      expect(response).toBeNull()
    })

    expect(result.current.isError).toBe(true)

    expect(result.current.error).toBe(
      'Invalid registered model ID.',
    )

    expect(predictModel).not.toHaveBeenCalled()
  })

  it('exposes an error and permits explicit resubmission', async () => {
    predictModel
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(SINGLE_RESPONSE)

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isError).toBe(true)
    expect(result.current.result).toBeNull()
    expect(result.current.canExecute).toBe(true)

    expect(result.current.error).toBe(
      'Unable to generate predictions.',
    )

    expect(predictModel).toHaveBeenCalledOnce()

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()

    expect(predictModel).toHaveBeenCalledTimes(2)
  })

  it('requires explicit resubmission after session renewal', async () => {
    const error =
      new RequestRetryRequiredError()

    predictModel.mockRejectedValue(error)

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isError).toBe(true)
    expect(result.current.canExecute).toBe(true)

    expect(result.current.error).toBe(
      error.message,
    )

    expect(predictModel).toHaveBeenCalledOnce()
  })

  it('rejects a response belonging to another model', async () => {
    predictModel.mockResolvedValue({
      ...SINGLE_RESPONSE,
      model_id: SECOND_MODEL_ID,
    })

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isError).toBe(true)
    expect(result.current.result).toBeNull()

    expect(result.current.error).toBe(
      'The server returned an unexpected prediction response.',
    )
  })

  it('rejects a malformed single prediction response', async () => {
    predictModel.mockResolvedValue({
      ...SINGLE_RESPONSE,
      result: null,
    })

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isError).toBe(true)
    expect(result.current.result).toBeNull()
  })

  it('rejects a batch response with inconsistent result counts', async () => {
    predictModelBatch.mockResolvedValue({
      ...BATCH_RESPONSE,
      prediction_count: 2,
      predictions: [
        BATCH_RESPONSE.predictions[0],
      ],
    })

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeBatchPrediction(
        RECORDS,
      )
    })

    expect(result.current.isError).toBe(true)
    expect(result.current.result).toBeNull()
  })

  it('clears previous results when another prediction starts', async () => {
    const request = createDeferred()

    predictModel.mockResolvedValue(
      SINGLE_RESPONSE,
    )

    predictModelBatch.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isSuccess).toBe(true)

    let execution

    act(() => {
      execution =
        result.current.executeBatchPrediction(
          RECORDS,
        )
    })

    expect(result.current.isSubmitting).toBe(true)
    expect(result.current.result).toBeNull()
    expect(result.current.mode).toBe('batch')

    await act(async () => {
      request.resolve(BATCH_RESPONSE)
      await execution
    })

    expect(result.current.result).toEqual(
      BATCH_RESPONSE,
    )
  })

  it('resets completed prediction state', async () => {
    predictModel.mockResolvedValue(
      SINGLE_RESPONSE,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    act(() => {
      expect(result.current.reset()).toBe(true)
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.result).toBeNull()
    expect(result.current.mode).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('prevents resetting an active prediction request', async () => {
    const request = createDeferred()

    predictModel.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let execution

    act(() => {
      execution =
        result.current.executeSinglePrediction(
          FEATURES,
        )
    })

    act(() => {
      expect(result.current.reset()).toBe(false)
    })

    expect(result.current.isSubmitting).toBe(true)

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)
      await execution
    })

    expect(result.current.isSuccess).toBe(true)
  })

  it('cancels a pending prediction and ignores its late response', async () => {
    const request = createDeferred()

    predictModel.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let execution

    act(() => {
      execution =
        result.current.executeSinglePrediction(
          FEATURES,
        )
    })

    const signal =
      predictModel.mock.calls[0][2].signal

    act(() => {
      expect(result.current.cancel()).toBe(true)
    })

    expect(signal.aborted).toBe(true)
    expect(result.current.isIdle).toBe(true)
    expect(result.current.canExecute).toBe(true)

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)

      expect(await execution).toBeNull()
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.result).toBeNull()
  })

  it('does not allow a cancelled request to overwrite a newer prediction', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    predictModel
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let firstExecution
    let secondExecution

    act(() => {
      firstExecution =
        result.current.executeSinglePrediction(
          FEATURES,
        )
    })

    act(() => {
      result.current.cancel()
    })

    act(() => {
      secondExecution =
        result.current.executeSinglePrediction({
          ...FEATURES,
          age: 45,
        })
    })

    await act(async () => {
      firstRequest.resolve(SINGLE_RESPONSE)

      expect(await firstExecution).toBeNull()
    })

    expect(result.current.isSubmitting).toBe(true)
    expect(result.current.result).toBeNull()

    const secondResponse = {
      ...SINGLE_RESPONSE,
      result: BATCH_RESPONSE.predictions[1],
    }

    await act(async () => {
      secondRequest.resolve(secondResponse)
      await secondExecution
    })

    expect(result.current.isSuccess).toBe(true)

    expect(result.current.result).toEqual(
      secondResponse,
    )
  })

  it('returns to idle after unexpected request cancellation', async () => {
    predictModel.mockRejectedValue({
      __CANCEL__: true,
    })

    const { result } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    await act(async () => {
      await result.current.executeSinglePrediction(
        FEATURES,
      )
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.canExecute).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.result).toBeNull()
  })

  it('aborts pending predictions on unmount', async () => {
    const request = createDeferred()

    predictModel.mockReturnValue(
      request.promise,
    )

    const { result, unmount } = renderHook(
      () => usePredictionExecution(MODEL_ID),
    )

    let execution

    act(() => {
      execution =
        result.current.executeSinglePrediction(
          FEATURES,
        )
    })

    const signal =
      predictModel.mock.calls[0][2].signal

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)

      expect(await execution).toBeNull()
    })
  })
})
