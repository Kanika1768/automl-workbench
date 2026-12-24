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
  getRegisteredModel,
} from '../api/registeredModels'

import {
  useRegisteredModel,
} from './useRegisteredModel'


vi.mock('../api/registeredModels', () => ({
  getRegisteredModel: vi.fn(),
}))


const MODEL_ID_A =
  '11111111-1111-4111-8111-111111111111'

const MODEL_ID_B =
  '22222222-2222-4222-8222-222222222222'


const MODEL_A = {
  id: MODEL_ID_A,
  model_name: 'random_forest',
  version: 1,
  artifact_checksum: 'a'.repeat(64),
  dataset_checksum: 'b'.repeat(64),
}

const MODEL_B = {
  id: MODEL_ID_B,
  model_name: 'logistic_regression',
  version: 2,
  artifact_checksum: 'c'.repeat(64),
  dataset_checksum: 'd'.repeat(64),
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


describe('useRegisteredModel', () => {
  it('remains idle when no model is selected', () => {
    const { result } = renderHook(
      () => useRegisteredModel(undefined),
    )

    expect(result.current.isIdle).toBe(true)
    expect(result.current.model).toBeNull()
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)

    expect(
      getRegisteredModel,
    ).not.toHaveBeenCalled()
  })

  it('retrieves the selected registered model', async () => {
    getRegisteredModel.mockResolvedValue(
      MODEL_A,
    )

    const { result } = renderHook(
      () => useRegisteredModel(MODEL_ID_A),
    )

    expect(result.current.isLoading).toBe(true)

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(getRegisteredModel).toHaveBeenCalledWith(
      MODEL_ID_A,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(result.current.model).toEqual(
      MODEL_A,
    )

    expect(result.current.error).toBeNull()
  })

  it('retrieves new details when the model changes', async () => {
    getRegisteredModel
      .mockResolvedValueOnce(MODEL_A)
      .mockResolvedValueOnce(MODEL_B)

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useRegisteredModel(modelId),
      {
        initialProps: {
          modelId: MODEL_ID_A,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.model).toEqual(
        MODEL_A,
      )
    })

    rerender({
      modelId: MODEL_ID_B,
    })

    expect(result.current.model).toBeNull()
    expect(result.current.isLoading).toBe(true)

    await waitFor(() => {
      expect(result.current.model).toEqual(
        MODEL_B,
      )
    })

    expect(result.current.isSuccess).toBe(true)
  })

  it('clears model details when the selection is removed', async () => {
    getRegisteredModel.mockResolvedValue(
      MODEL_A,
    )

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useRegisteredModel(modelId),
      {
        initialProps: {
          modelId: MODEL_ID_A,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      modelId: undefined,
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.model).toBeNull()
    expect(result.current.error).toBeNull()

    expect(
      getRegisteredModel,
    ).toHaveBeenCalledTimes(1)
  })

  it('refreshes the currently selected model', async () => {
    const refreshedModel = {
      ...MODEL_A,
      artifact_size_bytes: 4096,
    }

    getRegisteredModel
      .mockResolvedValueOnce(MODEL_A)
      .mockResolvedValueOnce(refreshedModel)

    const { result } = renderHook(
      () => useRegisteredModel(MODEL_ID_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.model).toEqual(
        refreshedModel,
      )
    })

    expect(
      getRegisteredModel,
    ).toHaveBeenCalledTimes(2)
  })

  it('exposes request errors and supports retry', async () => {
    getRegisteredModel
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(MODEL_A)

    const { result } = renderHook(
      () => useRegisteredModel(MODEL_ID_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Unable to load registered model details.',
    )

    expect(result.current.model).toBeNull()

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.error).toBeNull()

    expect(result.current.model).toEqual(
      MODEL_A,
    )
  })

  it('ignores stale responses after model selection changes', async () => {
    const firstRequest = createDeferred()

    getRegisteredModel
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValueOnce(MODEL_B)

    const { result, rerender } = renderHook(
      ({ modelId }) =>
        useRegisteredModel(modelId),
      {
        initialProps: {
          modelId: MODEL_ID_A,
        },
      },
    )

    const firstSignal =
      getRegisteredModel.mock.calls[0][1].signal

    rerender({
      modelId: MODEL_ID_B,
    })

    await waitFor(() => {
      expect(result.current.model).toEqual(
        MODEL_B,
      )
    })

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      firstRequest.resolve(MODEL_A)
    })

    expect(result.current.model).toEqual(
      MODEL_B,
    )

    expect(result.current.isSuccess).toBe(true)
  })

  it('ignores stale errors after refreshing model details', async () => {
    const firstRequest = createDeferred()

    getRegisteredModel
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValueOnce(MODEL_A)

    const { result } = renderHook(
      () => useRegisteredModel(MODEL_ID_A),
    )

    const firstSignal =
      getRegisteredModel.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      firstRequest.reject(
        new Error('Obsolete request failed'),
      )
    })

    expect(result.current.error).toBeNull()

    expect(result.current.model).toEqual(
      MODEL_A,
    )
  })

  it('cancels the active request on unmount', () => {
    const request = createDeferred()

    getRegisteredModel.mockReturnValue(
      request.promise,
    )

    const { unmount } = renderHook(
      () => useRegisteredModel(MODEL_ID_A),
    )

    const signal =
      getRegisteredModel.mock.calls[0][1].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })
})