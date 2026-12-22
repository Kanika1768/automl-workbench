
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
  getTargetAnalysis,
} from '../api/analysis'

import {
  useTargetAnalysis,
} from './useTargetAnalysis'

import {
  DATASET_ID,
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'


vi.mock('../api/analysis', () => ({
  getTargetAnalysis: vi.fn(),
}))


const DATASET_A = DATASET_ID

const DATASET_B =
  '123e4567-e89b-12d3-a456-426614174001'


function makeTargetAnalysis(
  targetColumn = 'churn',
  overrides = {},
) {
  return {
    dataset_id: DATASET_A,
    target_column: targetColumn,
    class_count: 2,
    valid_count: 100,
    is_classification_candidate: true,
    warnings: [],
    blockers: [],
    ...overrides,
  }
}


describe('Target analysis loading', () => {
  it.each([
    [null, 'churn'],
    [DATASET_A, ''],
    [DATASET_A, null],
    [DATASET_A, undefined],
    [DATASET_A, 123],
  ])(
    'remains idle with incomplete selection: %s, %s',
    (datasetId, targetColumn) => {
      const { result } = renderHook(
        () =>
          useTargetAnalysis(
            datasetId,
            targetColumn,
          ),
      )

      expect(result.current.isIdle).toBe(true)
      expect(result.current.analysis).toBeNull()
      expect(result.current.error).toBeNull()

      expect(
        getTargetAnalysis,
      ).not.toHaveBeenCalled()
    },
  )

  it('reports loading during a pending request', () => {
    const request = createDeferred()

    getTargetAnalysis.mockReturnValueOnce(
      request.promise,
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
    )

    expect(result.current.isLoading).toBe(true)
    expect(result.current.analysis).toBeNull()
  })

  it('loads target analysis successfully', async () => {
    const analysis = makeTargetAnalysis()

    getTargetAnalysis.mockResolvedValueOnce(
      analysis,
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.analysis).toEqual(
      analysis,
    )

    expect(result.current.error).toBeNull()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledWith(
      DATASET_A,
      'churn',
      {
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('preserves the exact target column name', async () => {
    const targetColumn = ' Customer Churn & Status '

    getTargetAnalysis.mockResolvedValueOnce(
      makeTargetAnalysis(targetColumn),
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          targetColumn,
        ),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledWith(
      DATASET_A,
      targetColumn,
      expect.any(Object),
    )
  })

  it('preserves classification blockers and warnings', async () => {
    const analysis = makeTargetAnalysis(
      'income',
      {
        is_classification_candidate: false,
        warnings: ['Missing target values.'],
        blockers: ['Too many unique classes.'],
      },
    )

    getTargetAnalysis.mockResolvedValueOnce(
      analysis,
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'income',
        ),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.analysis).toEqual(
      analysis,
    )

    expect(
      result.current.analysis.is_classification_candidate,
    ).toBe(false)
  })
})


describe('Target analysis failures', () => {
  it('handles target analysis failures', async () => {
    getTargetAnalysis.mockRejectedValueOnce(
      new Error('Target analysis failed'),
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeTruthy()
  })

  it('preserves a safe backend validation error', async () => {
    getTargetAnalysis.mockRejectedValueOnce(
      makeApiError(
        400,
        'Target column does not exist.',
      ),
    )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'invalid_column',
        ),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Target column does not exist.',
    )
  })

  it('recovers after an explicit retry', async () => {
    getTargetAnalysis
      .mockRejectedValueOnce(
        new Error('Target unavailable'),
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis(),
      )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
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
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(2)
  })
})


describe('Target analysis request lifecycle', () => {
  it('loads a newly selected target', async () => {
    getTargetAnalysis
      .mockResolvedValueOnce(
        makeTargetAnalysis('churn'),
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis('active'),
      )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      target: 'active',
    })

    expect(result.current.analysis).toBeNull()

    await waitFor(() => {
      expect(
        result.current.analysis?.target_column,
      ).toBe('active')
    })
  })

  it('ignores late responses from previous targets', async () => {
    const oldRequest = createDeferred()

    getTargetAnalysis
      .mockReturnValueOnce(
        oldRequest.promise,
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis('active'),
      )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    const oldSignal =
      getTargetAnalysis.mock.calls[0][2].signal

    rerender({
      target: 'active',
    })

    expect(oldSignal.aborted).toBe(true)

    await waitFor(() => {
      expect(
        result.current.analysis?.target_column,
      ).toBe('active')
    })

    await act(async () => {
      oldRequest.resolve(
        makeTargetAnalysis('churn'),
      )
    })

    expect(
      result.current.analysis.target_column,
    ).toBe('active')
  })

  it('ignores failures from superseded targets', async () => {
    const oldRequest = createDeferred()

    getTargetAnalysis
      .mockReturnValueOnce(
        oldRequest.promise,
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis('active'),
      )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    rerender({
      target: 'active',
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    await act(async () => {
      oldRequest.reject(
        new Error('Old target failed'),
      )
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('reloads when the dataset changes', async () => {
    getTargetAnalysis
      .mockResolvedValueOnce(
        makeTargetAnalysis(),
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis('churn', {
          dataset_id: DATASET_B,
        }),
      )

    const { result, rerender } = renderHook(
      ({ id }) =>
        useTargetAnalysis(id, 'churn'),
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

    await waitFor(() => {
      expect(
        result.current.analysis?.dataset_id,
      ).toBe(DATASET_B)
    })
  })

  it('clears results when the target is removed', async () => {
    getTargetAnalysis.mockResolvedValueOnce(
      makeTargetAnalysis(),
    )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      target: '',
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.analysis).toBeNull()
    expect(result.current.error).toBeNull()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })

  it('aborts pending analysis when selection is cleared', () => {
    const request = createDeferred()

    getTargetAnalysis.mockReturnValueOnce(
      request.promise,
    )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    const signal =
      getTargetAnalysis.mock.calls[0][2].signal

    rerender({
      target: '',
    })

    expect(signal.aborted).toBe(true)
    expect(result.current.isIdle).toBe(true)
  })

  it('refreshes the current target analysis', async () => {
    getTargetAnalysis
      .mockResolvedValueOnce(
        makeTargetAnalysis(),
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis('churn', {
          valid_count: 200,
        }),
      )

    const { result } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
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
        result.current.analysis?.valid_count,
      ).toBe(200)
    })
  })

  it('invalidates old results before reselecting the same target', async () => {
    const freshRequest = createDeferred()

    getTargetAnalysis
      .mockResolvedValueOnce(
        makeTargetAnalysis('churn'),
      )
      .mockReturnValueOnce(
        freshRequest.promise,
      )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      target: '',
    })

    act(() => {
      result.current.reload()
    })

    expect(result.current.isIdle).toBe(true)

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)

    rerender({
      target: 'churn',
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.analysis).toBeNull()

    await act(async () => {
      freshRequest.resolve(
        makeTargetAnalysis('churn', {
          valid_count: 200,
        }),
      )
    })

    expect(result.current.isSuccess).toBe(true)

    expect(
      result.current.analysis.valid_count,
    ).toBe(200)
  })

  it('does not refetch an unchanged target', async () => {
    getTargetAnalysis.mockResolvedValueOnce(
      makeTargetAnalysis(),
    )

    const { result, rerender } = renderHook(
      ({ target }) =>
        useTargetAnalysis(
          DATASET_A,
          target,
        ),
      {
        initialProps: {
          target: 'churn',
        },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({
      target: 'churn',
    })

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })

  it('aborts pending requests on unmount', () => {
    const request = createDeferred()

    getTargetAnalysis.mockReturnValueOnce(
      request.promise,
    )

    const { unmount } = renderHook(
      () =>
        useTargetAnalysis(
          DATASET_A,
          'churn',
        ),
    )

    const signal =
      getTargetAnalysis.mock.calls[0][2].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })
})
