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
  listRegisteredModels,
} from '../api/registeredModels'

import {
  useRegisteredModels,
} from './useRegisteredModels'


vi.mock('../api/registeredModels', () => ({
  DEFAULT_REGISTERED_MODEL_PAGE_SIZE: 20,
  MAX_REGISTERED_MODEL_OFFSET: 2_147_483_647,
  listRegisteredModels: vi.fn(),
}))


const EXPERIMENT_ID =
  '11111111-1111-4111-8111-111111111111'

const MODEL_A = {
  id: '22222222-2222-4222-8222-222222222222',
  experiment_id: EXPERIMENT_ID,
  model_name: 'random_forest',
  version: 1,
}

const MODEL_B = {
  id: '33333333-3333-4333-8333-333333333333',
  experiment_id: EXPERIMENT_ID,
  model_name: 'logistic_regression',
  version: 2,
}


function createResponse(
  models = [],
  total = models.length,
  offset = 0,
) {
  return {
    models,
    total,
    limit: 20,
    offset,
  }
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


describe('useRegisteredModels', () => {
  it('loads the first page of registered models', async () => {
    listRegisteredModels.mockResolvedValue(
      createResponse([MODEL_A, MODEL_B]),
    )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    expect(result.current.isLoading).toBe(true)

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(listRegisteredModels).toHaveBeenCalledWith({
      experimentId: undefined,
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })

    expect(result.current.models).toEqual([
      MODEL_A,
      MODEL_B,
    ])

    expect(result.current.total).toBe(2)
    expect(result.current.page).toBe(1)
    expect(result.current.pageSize).toBe(20)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.hasPreviousPage).toBe(false)
    expect(result.current.hasNextPage).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('handles an empty registry successfully', async () => {
    listRegisteredModels.mockResolvedValue(
      createResponse(),
    )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.models).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.totalPages).toBe(1)
  })

  it('navigates between valid pages', async () => {
    listRegisteredModels
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 25),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_B], 25, 20),
      )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.hasNextPage).toBe(true)

    act(() => {
      expect(
        result.current.goToPage(2),
      ).toBe(true)
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_B,
      ])
    })

    expect(listRegisteredModels).toHaveBeenLastCalledWith({
      experimentId: undefined,
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })

    expect(result.current.page).toBe(2)
    expect(result.current.totalPages).toBe(2)
    expect(result.current.hasPreviousPage).toBe(true)
    expect(result.current.hasNextPage).toBe(false)
  })

  it('rejects invalid page navigation', async () => {
    listRegisteredModels.mockResolvedValue(
      createResponse([MODEL_A], 25),
    )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      for (const page of [
        0,
        -1,
        1,
        3,
        1.5,
        '2',
        NaN,
      ]) {
        expect(
          result.current.goToPage(page),
        ).toBe(false)
      }
    })

    expect(result.current.page).toBe(1)

    expect(
      listRegisteredModels,
    ).toHaveBeenCalledTimes(1)
  })

  it('reloads the current page', async () => {
    listRegisteredModels
      .mockResolvedValueOnce(
        createResponse([MODEL_A]),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_B]),
      )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_B,
      ])
    })

    expect(
      listRegisteredModels,
    ).toHaveBeenCalledTimes(2)

    expect(result.current.page).toBe(1)
  })

  it('supports resetting pagination during reload', async () => {
    listRegisteredModels
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 25),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_B], 25, 20),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 25),
      )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_B,
      ])
    })

    act(() => {
      result.current.reload({
        resetPage: true,
      })
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_A,
      ])
    })

    expect(result.current.page).toBe(1)

    expect(listRegisteredModels).toHaveBeenLastCalledWith({
      experimentId: undefined,
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })

  it('filters models by experiment and resets pagination', async () => {
    listRegisteredModels
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 25),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_B], 25, 20),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_A]),
      )

    const { result, rerender } = renderHook(
      ({ experimentId }) =>
        useRegisteredModels({
          experimentId,
        }),
      {
        initialProps: {
          experimentId: undefined,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_B,
      ])
    })

    rerender({
      experimentId: EXPERIMENT_ID,
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)

      expect(result.current.models).toEqual([
        MODEL_A,
      ])
    })

    expect(result.current.page).toBe(1)
    expect(result.current.total).toBe(1)

    expect(listRegisteredModels).toHaveBeenLastCalledWith({
      experimentId: EXPERIMENT_ID,
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })

  it('corrects pagination when deletion removes the last page', async () => {
    listRegisteredModels
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 21),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_B], 21, 20),
      )
      .mockResolvedValueOnce(
        createResponse([], 20, 20),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_A], 20),
      )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.models).toEqual([
        MODEL_B,
      ])
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.page).toBe(1)
      expect(result.current.isSuccess).toBe(true)

      expect(result.current.models).toEqual([
        MODEL_A,
      ])
    })

    expect(result.current.total).toBe(20)
    expect(result.current.totalPages).toBe(1)

    expect(
      listRegisteredModels,
    ).toHaveBeenCalledTimes(4)
  })

  it('exposes request errors and supports retry', async () => {
    listRegisteredModels
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(
        createResponse([MODEL_A]),
      )

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Unable to load registered models.',
    )

    expect(result.current.models).toEqual([])

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.error).toBeNull()

    expect(result.current.models).toEqual([
      MODEL_A,
    ])
  })

  it('ignores obsolete responses after reload', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    listRegisteredModels
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result } = renderHook(
      () => useRegisteredModels(),
    )

    const firstSignal =
      listRegisteredModels.mock.calls[0][0].signal

    act(() => {
      result.current.reload()
    })

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      secondRequest.resolve(
        createResponse([MODEL_B]),
      )
    })

    expect(result.current.models).toEqual([
      MODEL_B,
    ])

    await act(async () => {
      firstRequest.resolve(
        createResponse([MODEL_A]),
      )
    })

    expect(result.current.models).toEqual([
      MODEL_B,
    ])

    expect(result.current.isSuccess).toBe(true)
  })

  it('ignores obsolete errors after a filter change', async () => {
    const firstRequest = createDeferred()

    listRegisteredModels
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValueOnce(
        createResponse([MODEL_B]),
      )

    const { result, rerender } = renderHook(
      ({ experimentId }) =>
        useRegisteredModels({
          experimentId,
        }),
      {
        initialProps: {
          experimentId: undefined,
        },
      },
    )

    const firstSignal =
      listRegisteredModels.mock.calls[0][0].signal

    rerender({
      experimentId: EXPERIMENT_ID,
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

    expect(result.current.models).toEqual([
      MODEL_B,
    ])
  })

  it('cancels the active request on unmount', () => {
    const request = createDeferred()

    listRegisteredModels.mockReturnValue(
      request.promise,
    )

    const { unmount } = renderHook(
      () => useRegisteredModels(),
    )

    const signal =
      listRegisteredModels.mock.calls[0][0].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })
})