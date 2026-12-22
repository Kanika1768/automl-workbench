
import {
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
  getDatasetAnalysis,
} from '../api/analysis'

import {
  useDatasetAnalysis,
} from './useDatasetAnalysis'

import {
  DATASET_ID,
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'


vi.mock('../api/analysis', () => ({
  getDatasetAnalysis: vi.fn(),
  DEFAULT_HISTOGRAM_BINS: 10,
  DEFAULT_TOP_CATEGORIES: 10,
}))


const DATASET_A = DATASET_ID

const DATASET_B =
  '123e4567-e89b-12d3-a456-426614174001'


function makeAnalysis(
  datasetId = DATASET_A,
  rowCount = 150,
) {
  return {
    dataset_id: datasetId,
    analyzed_at: '2026-12-22T10:00:00Z',
    overview: {
      row_count: rowCount,
      column_count: 5,
    },
  }
}


describe('Dataset analysis loading', () => {
  it('remains idle without a dataset ID', () => {
    const { result } = renderHook(
      () => useDatasetAnalysis(null),
    )

    expect(result.current.isIdle).toBe(true)
    expect(result.current.status).toBe('idle')
    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeNull()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('reports loading while a request is pending', () => {
    const request = createDeferred()

    getDatasetAnalysis.mockReturnValueOnce(
      request.promise,
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    expect(result.current.isLoading).toBe(true)
    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('loads analysis successfully', async () => {
    const analysis = makeAnalysis()

    getDatasetAnalysis.mockResolvedValueOnce(
      analysis,
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.analysis).toEqual(
      analysis,
    )

    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it('uses default analysis parameters', async () => {
    getDatasetAnalysis.mockResolvedValueOnce(
      makeAnalysis(),
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledWith(
      DATASET_A,
      {
        bins: 10,
        topN: 10,
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('forwards custom analysis parameters', async () => {
    getDatasetAnalysis.mockResolvedValueOnce(
      makeAnalysis(),
    )

    const { result } = renderHook(
      () =>
        useDatasetAnalysis(DATASET_A, {
          bins: 20,
          topN: 30,
        }),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledWith(
      DATASET_A,
      {
        bins: 20,
        topN: 30,
        signal: expect.any(AbortSignal),
      },
    )
  })
})


describe('Dataset analysis failures', () => {
  it('displays an analysis failure', async () => {
    getDatasetAnalysis.mockRejectedValueOnce(
      new Error('Analysis failed'),
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeTruthy()
    expect(result.current.isLoading).toBe(false)
  })

  it('preserves a safe backend error message', async () => {
    getDatasetAnalysis.mockRejectedValueOnce(
      makeApiError(
        404,
        'Dataset not found.',
      ),
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Dataset not found.',
    )
  })

  it('does not expose internal server errors', async () => {
    getDatasetAnalysis.mockRejectedValueOnce(
      makeApiError(
        500,
        'Internal database connection details',
      ),
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBeTruthy()

    expect(result.current.error).not.toContain(
      'Internal database connection details',
    )
  })

  it('recovers after an explicit retry', async () => {
    getDatasetAnalysis.mockRejectedValueOnce(
      new Error('Analysis failed'),
    )

    getDatasetAnalysis.mockResolvedValueOnce(
      makeAnalysis(),
    )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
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

    expect(result.current.error).toBeNull()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(2)
  })
})


describe('Dataset analysis request lifecycle', () => {
  it('loads a newly selected dataset', async () => {
    getDatasetAnalysis
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_A),
      )
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_B),
      )

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetAnalysis(id),
      {
        initialProps: {
          id: DATASET_A,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      id: DATASET_B,
    })

    expect(result.current.analysis).toBeNull()

    await waitFor(() => {
      expect(
        result.current.analysis?.dataset_id,
      ).toBe(DATASET_B)
    })
  })

  it('ignores late responses from an old dataset', async () => {
    const oldRequest = createDeferred()

    getDatasetAnalysis
      .mockReturnValueOnce(
        oldRequest.promise,
      )
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_B),
      )

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetAnalysis(id),
      {
        initialProps: {
          id: DATASET_A,
        },
      },
    )

    const oldSignal =
      getDatasetAnalysis.mock.calls[0][1].signal

    rerender({
      id: DATASET_B,
    })

    expect(oldSignal.aborted).toBe(true)

    await waitFor(() => {
      expect(
        result.current.analysis?.dataset_id,
      ).toBe(DATASET_B)
    })

    await act(async () => {
      oldRequest.resolve(
        makeAnalysis(DATASET_A),
      )
    })

    expect(
      result.current.analysis.dataset_id,
    ).toBe(DATASET_B)
  })

  it('ignores errors from superseded requests', async () => {
    const oldRequest = createDeferred()

    getDatasetAnalysis
      .mockReturnValueOnce(
        oldRequest.promise,
      )
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_B),
      )

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetAnalysis(id),
      {
        initialProps: {
          id: DATASET_A,
        },
      },
    )

    rerender({
      id: DATASET_B,
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    await act(async () => {
      oldRequest.reject(
        new Error('Outdated request failed'),
      )
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it.each([
    [20, 10],
    [10, 30],
    [20, 30],
  ])(
    'reloads after settings change: bins=%s, topN=%s',
    async (bins, topN) => {
      const oldRequest = createDeferred()

      getDatasetAnalysis
        .mockReturnValueOnce(
          oldRequest.promise,
        )
        .mockResolvedValueOnce(
          makeAnalysis(),
        )

      const { result, rerender } = renderHook(
        (options) =>
          useDatasetAnalysis(
            DATASET_A,
            options,
          ),
        {
          initialProps: {
            bins: 10,
            topN: 10,
          },
        },
      )

      const oldSignal =
        getDatasetAnalysis.mock.calls[0][1].signal

      rerender({
        bins,
        topN,
      })

      expect(oldSignal.aborted).toBe(true)

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true)
      })

      expect(
        getDatasetAnalysis,
      ).toHaveBeenLastCalledWith(
        DATASET_A,
        {
          bins,
          topN,
          signal: expect.any(AbortSignal),
        },
      )
    },
  )

  it('does not refetch when settings remain unchanged', async () => {
    getDatasetAnalysis.mockResolvedValueOnce(
      makeAnalysis(),
    )

    const { result, rerender } = renderHook(
      (options) =>
        useDatasetAnalysis(
          DATASET_A,
          options,
        ),
      {
        initialProps: {
          bins: 10,
          topN: 10,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      bins: 10,
      topN: 10,
    })

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })

  it('refreshes the current analysis', async () => {
    getDatasetAnalysis
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_A, 150),
      )
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_A, 200),
      )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.analysis).toBeNull()

    await waitFor(() => {
      expect(
        result.current.analysis?.overview.row_count,
      ).toBe(200)
    })
  })

  it('aborts a pending request before reloading', async () => {
    const oldRequest = createDeferred()

    getDatasetAnalysis
      .mockReturnValueOnce(
        oldRequest.promise,
      )
      .mockResolvedValueOnce(
        makeAnalysis(DATASET_A, 200),
      )

    const { result } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    const oldSignal =
      getDatasetAnalysis.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    expect(oldSignal.aborted).toBe(true)

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    await act(async () => {
      oldRequest.resolve(
        makeAnalysis(DATASET_A, 150),
      )
    })

    expect(
      result.current.analysis.overview.row_count,
    ).toBe(200)
  })

  it('clears visible analysis when the dataset is removed', async () => {
    getDatasetAnalysis.mockResolvedValueOnce(
      makeAnalysis(),
    )

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetAnalysis(id),
      {
        initialProps: {
          id: DATASET_A,
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      id: null,
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('aborts pending analysis on unmount', () => {
    const request = createDeferred()

    getDatasetAnalysis.mockReturnValueOnce(
      request.promise,
    )

    const { unmount } = renderHook(
      () => useDatasetAnalysis(DATASET_A),
    )

    const signal =
      getDatasetAnalysis.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })
})
