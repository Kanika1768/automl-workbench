
import {
  act,
  renderHook,
  waitFor,
} from '@testing-library/react'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  getModelInputSchema,
} from '../api/predictions'

import {
  useModelInputSchema,
} from './useModelInputSchema'

vi.mock('../api/predictions', () => ({
  getModelInputSchema: vi.fn(),
}))

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const SECOND_MODEL_ID =
  '22222222-2222-4222-8222-222222222222'

const INPUT_SCHEMA = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  features: [
    {
      name: 'age',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
  ],
  feature_schema: {
    feature_columns: ['age'],
    numerical_columns: ['age'],
    categorical_columns: [],
    boolean_columns: [],
  },
  target_column: 'churn',
  excluded_columns: [],
  class_labels: [0, 1],
  supports_probabilities: true,
  max_batch_size: 1000,
}

const SECOND_SCHEMA = {
  ...INPUT_SCHEMA,
  model_id: SECOND_MODEL_ID,
  model_name: 'svm',
  version: 2,
  supports_probabilities: false,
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

describe('useModelInputSchema', () => {
  it('remains idle when no model is selected', () => {
    const { result } = renderHook(
      () => useModelInputSchema(null),
    )

    expect(result.current.status).toBe('idle')
    expect(result.current.isIdle).toBe(true)
    expect(result.current.schema).toBeNull()
    expect(result.current.error).toBeNull()

    expect(
      getModelInputSchema,
    ).not.toHaveBeenCalled()
  })

  it('loads the selected model input schema', async () => {
    const request = createDeferred()

    getModelInputSchema.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    expect(result.current.isLoading).toBe(true)
    expect(result.current.schema).toBeNull()

    expect(
      getModelInputSchema,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    await act(async () => {
      request.resolve(INPUT_SCHEMA)
    })

    expect(result.current.isSuccess).toBe(true)

    expect(result.current.schema).toEqual(
      INPUT_SCHEMA,
    )

    expect(result.current.error).toBeNull()
  })

  it('exposes an error when schema retrieval fails', async () => {
    getModelInputSchema.mockRejectedValue(
      new Error('Request failed'),
    )

    const { result } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.schema).toBeNull()

    expect(result.current.error).toBe(
      'Unable to load model input requirements.',
    )
  })

  it('allows retrying a failed schema request', async () => {
    getModelInputSchema
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(INPUT_SCHEMA)

    const { result } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.schema).toEqual(
      INPUT_SCHEMA,
    )

    expect(result.current.error).toBeNull()

    expect(
      getModelInputSchema,
    ).toHaveBeenCalledTimes(2)
  })

  it('clears the previous schema when the selected model changes', async () => {
    const secondRequest = createDeferred()

    getModelInputSchema
      .mockResolvedValueOnce(INPUT_SCHEMA)
      .mockReturnValueOnce(secondRequest.promise)

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useModelInputSchema(modelId),
      {
        initialProps: {
          modelId: MODEL_ID,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      modelId: SECOND_MODEL_ID,
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.schema).toBeNull()

    await act(async () => {
      secondRequest.resolve(SECOND_SCHEMA)
    })

    expect(result.current.schema).toEqual(
      SECOND_SCHEMA,
    )
  })

  it('aborts obsolete requests and ignores late responses', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    getModelInputSchema
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useModelInputSchema(modelId),
      {
        initialProps: {
          modelId: MODEL_ID,
        },
      },
    )

    const firstSignal =
      getModelInputSchema.mock.calls[0][1].signal

    rerender({
      modelId: SECOND_MODEL_ID,
    })

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      secondRequest.resolve(SECOND_SCHEMA)
    })

    expect(result.current.schema).toEqual(
      SECOND_SCHEMA,
    )

    await act(async () => {
      firstRequest.resolve(INPUT_SCHEMA)
    })

    expect(result.current.schema).toEqual(
      SECOND_SCHEMA,
    )
  })

  it('returns to idle when model selection is cleared', async () => {
    getModelInputSchema.mockResolvedValue(
      INPUT_SCHEMA,
    )

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useModelInputSchema(modelId),
      {
        initialProps: {
          modelId: MODEL_ID,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      modelId: null,
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.schema).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('aborts pending schema requests on unmount', async () => {
    const request = createDeferred()

    getModelInputSchema.mockReturnValue(
      request.promise,
    )

    const { unmount } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    const signal =
      getModelInputSchema.mock.calls[0][1].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      request.resolve(INPUT_SCHEMA)
    })
  })

  it('exposes a recoverable error for unexpected cancellation', async () => {
    getModelInputSchema.mockRejectedValue({
      __CANCEL__: true,
    })

    const { result } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'The request was cancelled.',
    )
  })

  it('replaces a pending request when reloaded', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    getModelInputSchema
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result } = renderHook(
      () => useModelInputSchema(MODEL_ID),
    )

    const firstSignal =
      getModelInputSchema.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      firstRequest.resolve(INPUT_SCHEMA)
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.schema).toBeNull()

    await act(async () => {
      secondRequest.resolve(INPUT_SCHEMA)
    })

    expect(result.current.isSuccess).toBe(true)

    expect(result.current.schema).toEqual(
      INPUT_SCHEMA,
    )
  })
})
