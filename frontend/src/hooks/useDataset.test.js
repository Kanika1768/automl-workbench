
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  renderHook,
  waitFor,
} from '@testing-library/react'

import {
  useDataset,
} from './useDataset'

import {
  getDataset,
} from '../api/datasets'

import {
  DATASET_ID,
  makeDataset,
  makeApiError,
  createDeferred,
} from '../test/datasetFixtures'


vi.mock('../api/datasets', () => ({
  getDataset: vi.fn(),
}))


const SECOND_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const THIRD_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174011'


beforeEach(() => {
  vi.resetAllMocks()
})


// ============================================================
// Test helpers
// ============================================================

function renderDatasetHook(
  datasetId = DATASET_ID,
) {
  return renderHook(
    ({ id }) => useDataset(id),
    {
      initialProps: {
        id: datasetId,
      },
    },
  )
}


function expectState(
  result,
  status,
  {
    dataset = null,
    error = null,
  } = {},
) {
  expect(result.current).toMatchObject({
    dataset,
    error,
    status,

    isIdle: status === 'idle',
    isLoading: status === 'loading',
    isSuccess: status === 'success',
    isError: status === 'error',
  })

  expect(
    result.current.reload,
  ).toEqual(expect.any(Function))
}


async function waitForRequest(count = 1) {
  await waitFor(() => {
    expect(getDataset)
      .toHaveBeenCalledTimes(count)
  })
}


async function resolveRequest(
  deferred,
  value,
) {
  await act(async () => {
    deferred.resolve(value)
  })
}


async function rejectRequest(
  deferred,
  error,
) {
  await act(async () => {
    deferred.reject(error)
  })
}


// ============================================================
// Idle state
// ============================================================

describe('Single dataset idle behavior', () => {
  it.each([
    undefined,
    null,
    '',
  ])(
    'remains idle without a dataset ID: %j',
    (datasetId) => {
      const { result } = renderHook(
        () => useDataset(datasetId),
      )

      expectState(result, 'idle')

      expect(
        getDataset,
      ).not.toHaveBeenCalled()
    },
  )


  it('does not request a dataset when reloading while idle', () => {
    const { result } =
      renderDatasetHook(null)

    act(() => {
      result.current.reload()
    })

    expectState(result, 'idle')

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('starts retrieving metadata when a dataset is selected', async () => {
    const dataset = makeDataset()

    getDataset.mockResolvedValueOnce(
      dataset,
    )

    const { result, rerender } =
      renderDatasetHook(null)

    expectState(result, 'idle')

    rerender({
      id: DATASET_ID,
    })

    await waitFor(() => {
      expectState(result, 'success', {
        dataset,
      })
    })

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Loading and successful retrieval
// ============================================================

describe('Single dataset retrieval', () => {
  it('exposes loading state during a pending request', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result } =
      renderDatasetHook()

    expectState(result, 'loading')

    await waitForRequest()
  })


  it('requests the correct dataset with an abort signal', async () => {
    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    renderDatasetHook()

    await waitForRequest()

    expect(
      getDataset,
    ).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      getDataset.mock.calls[0][1]
        .signal.aborted,
    ).toBe(false)
  })


  it('exposes the metadata returned by the API', async () => {
    const dataset = makeDataset({
      name: 'Customer retention',
      row_count: 2500,
    })

    getDataset.mockResolvedValueOnce(
      dataset,
    )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset,
      })
    })

    expect(
      result.current.dataset,
    ).toBe(dataset)
  })


  it('transitions from loading to success', async () => {
    const deferred = createDeferred()

    const dataset = makeDataset()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result } =
      renderDatasetHook()

    expectState(result, 'loading')

    await waitForRequest()

    await resolveRequest(
      deferred,
      dataset,
    )

    expectState(result, 'success', {
      dataset,
    })
  })


  it('does not refetch when the dataset ID remains unchanged', async () => {
    const dataset = makeDataset()

    getDataset.mockResolvedValueOnce(
      dataset,
    )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset,
      })
    })

    rerender({
      id: DATASET_ID,
    })

    rerender({
      id: DATASET_ID,
    })

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)

    expectState(result, 'success', {
      dataset,
    })
  })


  it('preserves a stable reload callback', async () => {
    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    const { result, rerender } =
      renderDatasetHook()

    const originalReload =
      result.current.reload

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })

    rerender({
      id: DATASET_ID,
    })

    expect(
      result.current.reload,
    ).toBe(originalReload)
  })
})


// ============================================================
// API error handling
// ============================================================

describe('Single dataset error handling', () => {
  it.each([
    [400, 'The request could not be processed.'],
    [401, 'Authentication is required.'],
    [403, 'You do not have permission to perform this action.'],
    [404, 'The requested resource was not found.'],
    [409, 'The request conflicts with the current resource state.'],
    [422, 'Please check the information you entered.'],
    [429, 'Too many requests. Please try again later.'],
    [500, 'An unexpected server error occurred.'],
    [502, 'The server is temporarily unavailable.'],
    [503, 'The service is temporarily unavailable.'],
    [504, 'The server took too long to respond.'],
  ])(
    'normalizes HTTP %s errors',
    async (status, message) => {
      getDataset.mockRejectedValueOnce(
        makeApiError(status),
      )

      const { result } =
        renderDatasetHook()

      await waitFor(() => {
        expectState(result, 'error', {
          error: message,
        })
      })
    },
  )


  it('preserves a safe backend error detail', async () => {
    getDataset.mockRejectedValueOnce(
      makeApiError(
        404,
        'Dataset not found.',
      ),
    )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'error', {
        error: 'Dataset not found.',
      })
    })
  })


  it('does not expose internal server error details', async () => {
    getDataset.mockRejectedValueOnce(
      makeApiError(
        500,
        'Internal database connection details',
      ),
    )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'error', {
        error:
          'An unexpected server error occurred.',
      })
    })
  })


  it('handles a network failure', async () => {
    getDataset.mockRejectedValueOnce({
      isAxiosError: true,
    })

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'error', {
        error:
          'Unable to connect to the server. Please check your connection.',
      })
    })
  })


  it.each([
    'ECONNABORTED',
    'ETIMEDOUT',
  ])(
    'handles request timeout %s',
    async (code) => {
      getDataset.mockRejectedValueOnce({
        isAxiosError: true,
        code,
      })

      const { result } =
        renderDatasetHook()

      await waitFor(() => {
        expectState(result, 'error', {
          error:
            'The request timed out. Please try again.',
        })
      })
    },
  )


  it('handles unexpected non-Axios errors', async () => {
    getDataset.mockRejectedValueOnce(
      new Error('Unexpected failure'),
    )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'error', {
        error:
          'Something went wrong. Please try again.',
      })
    })
  })


  it('handles a synchronous API exception', async () => {
    getDataset.mockImplementationOnce(
      () => {
        throw new TypeError(
          'Invalid dataset ID.',
        )
      },
    )

    const { result } =
      renderDatasetHook('invalid-id')

    await waitFor(() => {
      expectState(result, 'error', {
        error:
          'Something went wrong. Please try again.',
      })
    })
  })
})


// ============================================================
// Refresh and retry
// ============================================================

describe('Single dataset refresh and retry', () => {
  it('retrieves updated metadata after reload', async () => {
    const original = makeDataset()

    const updated = makeDataset({
      name: 'Updated dataset',
    })

    getDataset
      .mockResolvedValueOnce(original)
      .mockResolvedValueOnce(updated)

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: original,
      })
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: updated,
      })
    })

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(2)
  })


  it('clears old metadata while refreshing', async () => {
    const deferred = createDeferred()

    const dataset = makeDataset()

    getDataset
      .mockResolvedValueOnce(dataset)
      .mockReturnValueOnce(
        deferred.promise,
      )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset,
      })
    })

    act(() => {
      result.current.reload()
    })

    expectState(result, 'loading')

    await waitForRequest(2)
  })


  it('recovers from a failed request', async () => {
    const dataset = makeDataset()

    getDataset
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(dataset)

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isError,
      ).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expectState(result, 'success', {
        dataset,
      })
    })

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(2)
  })


  it('clears the previous error while retrying', async () => {
    const deferred = createDeferred()

    getDataset
      .mockRejectedValueOnce(
        makeApiError(404),
      )
      .mockReturnValueOnce(
        deferred.promise,
      )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isError,
      ).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    expectState(result, 'loading')

    await waitForRequest(2)
  })


  it('exposes a new error when refreshing fails', async () => {
    getDataset
      .mockResolvedValueOnce(
        makeDataset(),
      )
      .mockRejectedValueOnce(
        makeApiError(
          404,
          'Dataset is no longer available.',
        ),
      )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expectState(result, 'error', {
        error:
          'Dataset is no longer available.',
      })
    })
  })


  it('uses an independent abort signal for each request', async () => {
    getDataset
      .mockResolvedValueOnce(
        makeDataset(),
      )
      .mockResolvedValueOnce(
        makeDataset(),
      )

    const { result } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })

    const firstSignal =
      getDataset.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    const secondSignal =
      getDataset.mock.calls[1][1].signal

    expect(
      secondSignal,
    ).not.toBe(firstSignal)

    expect(
      firstSignal.aborted,
    ).toBe(true)

    expect(
      secondSignal.aborted,
    ).toBe(false)

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })
  })
})


// ============================================================
// Dataset switching
// ============================================================

describe('Single dataset switching', () => {
  it('retrieves the newly selected dataset', async () => {
    const first = makeDataset()

    const second = makeDataset({
      id: SECOND_DATASET_ID,
      name: 'Loan approval',
    })

    getDataset
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second)

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: first,
      })
    })

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: second,
      })
    })

    expect(
      getDataset,
    ).toHaveBeenNthCalledWith(
      2,
      SECOND_DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('does not display previous metadata during dataset switching', async () => {
    const deferred = createDeferred()

    getDataset
      .mockResolvedValueOnce(
        makeDataset(),
      )
      .mockReturnValueOnce(
        deferred.promise,
      )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })

    rerender({
      id: SECOND_DATASET_ID,
    })

    expectState(result, 'loading')

    await waitForRequest(2)
  })


  it('clears metadata when dataset selection is removed', async () => {
    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isSuccess,
      ).toBe(true)
    })

    rerender({
      id: null,
    })

    expectState(result, 'idle')

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })


  it('clears previous errors when switching datasets', async () => {
    const deferred = createDeferred()

    getDataset
      .mockRejectedValueOnce(
        makeApiError(404),
      )
      .mockReturnValueOnce(
        deferred.promise,
      )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isError,
      ).toBe(true)
    })

    rerender({
      id: SECOND_DATASET_ID,
    })

    expectState(result, 'loading')

    await waitForRequest(2)
  })


  it('does not reuse stale metadata during A to B to A switching', async () => {
    const secondRequest = createDeferred()

    const thirdRequest = createDeferred()

    const original = makeDataset({
      name: 'Original dataset A',
    })

    const updated = makeDataset({
      name: 'Updated dataset A',
    })

    getDataset
      .mockResolvedValueOnce(original)
      .mockReturnValueOnce(
        secondRequest.promise,
      )
      .mockReturnValueOnce(
        thirdRequest.promise,
      )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: original,
      })
    })

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    rerender({
      id: DATASET_ID,
    })

    expectState(result, 'loading')

    await waitForRequest(3)

    await resolveRequest(
      thirdRequest,
      updated,
    )

    expectState(result, 'success', {
      dataset: updated,
    })
  })


  it('does not reuse stale errors during A to B to A switching', async () => {
    const secondRequest = createDeferred()

    const thirdRequest = createDeferred()

    getDataset
      .mockRejectedValueOnce(
        makeApiError(404),
      )
      .mockReturnValueOnce(
        secondRequest.promise,
      )
      .mockReturnValueOnce(
        thirdRequest.promise,
      )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expect(
        result.current.isError,
      ).toBe(true)
    })

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    rerender({
      id: DATASET_ID,
    })

    expectState(result, 'loading')

    await waitForRequest(3)
  })


  it('retrieves fresh metadata during A to idle to A switching', async () => {
    const deferred = createDeferred()

    const original = makeDataset()

    const updated = makeDataset({
      name: 'Refreshed dataset',
    })

    getDataset
      .mockResolvedValueOnce(original)
      .mockReturnValueOnce(
        deferred.promise,
      )

    const { result, rerender } =
      renderDatasetHook()

    await waitFor(() => {
      expectState(result, 'success', {
        dataset: original,
      })
    })

    rerender({
      id: null,
    })

    expectState(result, 'idle')

    rerender({
      id: DATASET_ID,
    })

    expectState(result, 'loading')

    await waitForRequest(2)

    await resolveRequest(
      deferred,
      updated,
    )

    expectState(result, 'success', {
      dataset: updated,
    })
  })
})


// ============================================================
// Cancellation and stale response protection
// ============================================================

describe('Single dataset request lifecycle', () => {
  it('aborts a pending request on unmount', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { unmount } =
      renderDatasetHook()

    await waitForRequest()

    const signal =
      getDataset.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })


  it('aborts the previous request when switching datasets', async () => {
    const first = createDeferred()

    const second = createDeferred()

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { rerender } =
      renderDatasetHook()

    await waitForRequest()

    const signal =
      getDataset.mock.calls[0][1].signal

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    expect(signal.aborted).toBe(true)
  })


  it('aborts a pending request when selection is cleared', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    const signal =
      getDataset.mock.calls[0][1].signal

    rerender({
      id: null,
    })

    expect(signal.aborted).toBe(true)

    expectState(result, 'idle')
  })


  it('aborts a pending request before reloading', async () => {
    const first = createDeferred()

    const second = createDeferred()

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } =
      renderDatasetHook()

    await waitForRequest()

    const signal =
      getDataset.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    expect(signal.aborted).toBe(true)

    await waitForRequest(2)
  })


  it('ignores a stale successful response after dataset switching', async () => {
    const first = createDeferred()

    const second = createDeferred()

    const latestDataset = makeDataset({
      id: SECOND_DATASET_ID,
      name: 'Latest dataset',
    })

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    await resolveRequest(
      second,
      latestDataset,
    )

    await resolveRequest(
      first,
      makeDataset(),
    )

    expectState(result, 'success', {
      dataset: latestDataset,
    })
  })


  it('ignores a stale failed response after dataset switching', async () => {
    const first = createDeferred()

    const second = createDeferred()

    const latestDataset = makeDataset({
      id: SECOND_DATASET_ID,
    })

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    await resolveRequest(
      second,
      latestDataset,
    )

    await rejectRequest(
      first,
      makeApiError(500),
    )

    expectState(result, 'success', {
      dataset: latestDataset,
    })
  })


  it('ignores stale successful responses after reload', async () => {
    const first = createDeferred()

    const second = createDeferred()

    const updated = makeDataset({
      name: 'Updated dataset',
    })

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } =
      renderDatasetHook()

    await waitForRequest()

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    await resolveRequest(
      second,
      updated,
    )

    await resolveRequest(
      first,
      makeDataset(),
    )

    expectState(result, 'success', {
      dataset: updated,
    })
  })


  it('ignores stale failed responses after reload', async () => {
    const first = createDeferred()

    const second = createDeferred()

    const updated = makeDataset()

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } =
      renderDatasetHook()

    await waitForRequest()

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    await resolveRequest(
      second,
      updated,
    )

    await rejectRequest(
      first,
      makeApiError(503),
    )

    expectState(result, 'success', {
      dataset: updated,
    })
  })


  it('ignores successful responses after selection is cleared', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    rerender({
      id: null,
    })

    await resolveRequest(
      deferred,
      makeDataset(),
    )

    expectState(result, 'idle')
  })


  it('ignores failed responses after selection is cleared', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    rerender({
      id: null,
    })

    await rejectRequest(
      deferred,
      makeApiError(404),
    )

    expectState(result, 'idle')
  })


  it('ignores a successful response after unmount', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result, unmount } =
      renderDatasetHook()

    await waitForRequest()

    const previousResult =
      result.current

    unmount()

    await resolveRequest(
      deferred,
      makeDataset(),
    )

    expect(
      result.current,
    ).toBe(previousResult)
  })


  it('ignores a failed response after unmount', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result, unmount } =
      renderDatasetHook()

    await waitForRequest()

    const previousResult =
      result.current

    unmount()

    await rejectRequest(
      deferred,
      makeApiError(500),
    )

    expect(
      result.current,
    ).toBe(previousResult)
  })


  it('does not expose request cancellation as an API error', async () => {
    const deferred = createDeferred()

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    const { result } =
      renderDatasetHook()

    await waitForRequest()

    await rejectRequest(
      deferred,
      {
        isAxiosError: true,
        code: 'ERR_CANCELED',
      },
    )

    expectState(result, 'loading')
  })


  it('preserves the latest dataset during rapid A to B to C switching', async () => {
    const first = createDeferred()

    const second = createDeferred()

    const third = createDeferred()

    const latestDataset = makeDataset({
      id: THIRD_DATASET_ID,
      name: 'Dataset C',
    })

    getDataset
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise)

    const { result, rerender } =
      renderDatasetHook()

    await waitForRequest()

    rerender({
      id: SECOND_DATASET_ID,
    })

    await waitForRequest(2)

    rerender({
      id: THIRD_DATASET_ID,
    })

    await waitForRequest(3)

    await resolveRequest(
      third,
      latestDataset,
    )

    await rejectRequest(
      second,
      makeApiError(500),
    )

    await resolveRequest(
      first,
      makeDataset(),
    )

    expectState(result, 'success', {
      dataset: latestDataset,
    })

    expect(
      getDataset.mock.calls[0][1]
        .signal.aborted,
    ).toBe(true)

    expect(
      getDataset.mock.calls[1][1]
        .signal.aborted,
    ).toBe(true)

    expect(
      getDataset.mock.calls[2][1]
        .signal.aborted,
    ).toBe(false)
  })
})
