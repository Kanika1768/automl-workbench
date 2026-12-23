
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
  listTrainingRuns,
} from '../api/trainingRuns'

import {
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'

import {
  useTrainingRuns,
} from './useTrainingRuns'

vi.mock('../api/trainingRuns', () => ({
  DEFAULT_TRAINING_RUN_PAGE_SIZE: 20,
  MAX_TRAINING_RUN_OFFSET: 2_147_483_647,
  listTrainingRuns: vi.fn(),
}))

const EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174001'

const RUN_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const SECOND_RUN_ID =
  '123e4567-e89b-12d3-a456-426614174011'

function makeRun(overrides = {}) {
  return {
    id: RUN_ID,
    experiment_id: EXPERIMENT_ID,
    status: 'succeeded',
    best_model_name: 'random_forest',
    best_cv_score: 0.95,
    error_message: null,
    created_at: '2026-12-23T10:00:00Z',
    started_at: '2026-12-23T10:00:00Z',
    completed_at: '2026-12-23T10:00:05Z',
    ...overrides,
  }
}

function makeHistory(
  runs = [makeRun()],
  overrides = {},
) {
  return {
    experiment_id: EXPERIMENT_ID,
    runs,
    total: runs.length,
    limit: 20,
    offset: 0,
    ...overrides,
  }
}

function renderHistory(
  experimentId = EXPERIMENT_ID,
) {
  return renderHook(
    () => useTrainingRuns(experimentId),
  )
}

async function waitForSuccess(result) {
  await waitFor(() => {
    expect(result.current.isSuccess).toBe(true)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('useTrainingRuns', () => {
  it('remains idle without an experiment ID', () => {
    const { result } = renderHistory(null)

    expect(result.current.isIdle).toBe(true)
    expect(result.current.runs).toEqual([])
    expect(result.current.total).toBe(0)
    expect(listTrainingRuns).not.toHaveBeenCalled()
  })

  it('exposes loading state during retrieval', async () => {
    const deferred = createDeferred()

    listTrainingRuns.mockReturnValue(
      deferred.promise,
    )

    const { result } = renderHistory()

    expect(result.current.isLoading).toBe(true)
    expect(result.current.runs).toEqual([])

    await act(async () => {
      deferred.resolve(makeHistory())
    })

    expect(result.current.isSuccess).toBe(true)
  })

  it('loads the latest training history', async () => {
    const history = makeHistory()

    listTrainingRuns.mockResolvedValue(history)

    const { result } = renderHistory()

    await waitForSuccess(result)

    expect(listTrainingRuns).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_ID,
      {
        limit: 20,
        offset: 0,
        signal: expect.any(AbortSignal),
      },
    )

    expect(result.current.runs).toEqual(history.runs)
    expect(result.current.total).toBe(1)
    expect(result.current.page).toBe(1)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.isLatestPage).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('supports empty training history', async () => {
    listTrainingRuns.mockResolvedValue(
      makeHistory([]),
    )

    const { result } = renderHistory()

    await waitForSuccess(result)

    expect(result.current.runs).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.hasActiveRun).toBe(false)
    expect(result.current.hasNextPage).toBe(false)
  })

  it.each([
    'pending',
    'running',
  ])(
    'detects an active %s training run',
    async (status) => {
      const activeRun = makeRun({
        status,
        best_model_name: null,
        best_cv_score: null,
        started_at:
          status === 'pending'
            ? null
            : '2026-12-23T10:00:00Z',
        completed_at: null,
      })

      listTrainingRuns.mockResolvedValue(
        makeHistory([activeRun]),
      )

      const { result } = renderHistory()

      await waitForSuccess(result)

      expect(result.current.hasActiveRun).toBe(true)
      expect(result.current.activeRuns).toEqual([
        activeRun,
      ])
    },
  )

  it('does not classify terminal runs as active', async () => {
    const failedRun = makeRun({
      id: SECOND_RUN_ID,
      status: 'failed',
      best_model_name: null,
      best_cv_score: null,
      error_message: 'Training failed.',
    })

    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun(),
        failedRun,
      ]),
    )

    const { result } = renderHistory()

    await waitForSuccess(result)

    expect(result.current.hasActiveRun).toBe(false)
    expect(result.current.activeRuns).toEqual([])
  })

  it('retrieves the requested history page', async () => {
    const secondPageRun = makeRun({
      id: SECOND_RUN_ID,
    })

    listTrainingRuns
      .mockResolvedValueOnce(
        makeHistory([makeRun()], {
          total: 21,
        }),
      )
      .mockResolvedValueOnce(
        makeHistory([secondPageRun], {
          total: 21,
          offset: 20,
        }),
      )

    const { result } = renderHistory()

    await waitForSuccess(result)

    expect(result.current.totalPages).toBe(2)
    expect(result.current.hasNextPage).toBe(true)

    act(() => {
      expect(result.current.goToPage(2)).toBe(true)
    })

    await waitForSuccess(result)

    expect(listTrainingRuns).toHaveBeenLastCalledWith(
      EXPERIMENT_ID,
      {
        limit: 20,
        offset: 20,
        signal: expect.any(AbortSignal),
      },
    )

    expect(result.current.page).toBe(2)
    expect(result.current.runs).toEqual([
      secondPageRun,
    ])
    expect(result.current.hasPreviousPage).toBe(true)
    expect(result.current.hasNextPage).toBe(false)
    expect(result.current.isLatestPage).toBe(false)
  })

  it('rejects invalid page navigation', async () => {
    listTrainingRuns.mockResolvedValue(
      makeHistory([makeRun()], {
        total: 21,
      }),
    )

    const { result } = renderHistory()

    await waitForSuccess(result)

    act(() => {
      for (const page of [0, -1, 1, 3, 1.5, '2']) {
        expect(
          result.current.goToPage(page),
        ).toBe(false)
      }
    })

    expect(result.current.page).toBe(1)
    expect(listTrainingRuns).toHaveBeenCalledTimes(1)
  })

  it('refreshes history and updates active-run detection', async () => {
    const runningRun = makeRun({
      status: 'running',
      best_model_name: null,
      best_cv_score: null,
      completed_at: null,
    })

    listTrainingRuns
      .mockResolvedValueOnce(
        makeHistory([runningRun]),
      )
      .mockResolvedValueOnce(
        makeHistory([makeRun()]),
      )

    const { result } = renderHistory()

    await waitForSuccess(result)

    expect(result.current.hasActiveRun).toBe(true)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.hasActiveRun).toBe(false)
    expect(result.current.runs[0].status).toBe(
      'succeeded',
    )
    expect(listTrainingRuns).toHaveBeenCalledTimes(2)
  })

  it('refreshes the latest page when requested', async () => {
    listTrainingRuns.mockImplementation(
      async (_experimentId, { offset }) =>
        makeHistory([makeRun()], {
          total: 21,
          offset,
        }),
    )

    const { result } = renderHistory()

    await waitForSuccess(result)

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)

    act(() => {
      result.current.reload({
        resetPage: true,
      })
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(1)
    expect(result.current.isLatestPage).toBe(true)

    expect(listTrainingRuns).toHaveBeenLastCalledWith(
      EXPERIMENT_ID,
      {
        limit: 20,
        offset: 0,
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('corrects a page that is no longer available', async () => {
    listTrainingRuns
      .mockResolvedValueOnce(
        makeHistory([makeRun()], {
          total: 21,
        }),
      )
      .mockResolvedValueOnce(
        makeHistory([], {
          total: 1,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeHistory(),
      )

    const { result } = renderHistory()

    await waitForSuccess(result)

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(1)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.total).toBe(1)
    expect(listTrainingRuns).toHaveBeenCalledTimes(3)
  })

  it('exposes retrieval errors and supports retry', async () => {
    listTrainingRuns
      .mockRejectedValueOnce(
        makeApiError(
          404,
          'Experiment not found.',
        ),
      )
      .mockResolvedValueOnce(
        makeHistory(),
      )

    const { result } = renderHistory()

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Experiment not found.',
    )
    expect(result.current.runs).toEqual([])
    expect(result.current.hasActiveRun).toBe(false)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.error).toBeNull()
    expect(result.current.runs).toHaveLength(1)
  })

  it('clears stale history while refreshing', async () => {
    const deferred = createDeferred()

    listTrainingRuns
      .mockResolvedValueOnce(makeHistory())
      .mockReturnValueOnce(deferred.promise)

    const { result } = renderHistory()

    await waitForSuccess(result)

    act(() => {
      result.current.reload()
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.runs).toEqual([])

    await act(async () => {
      deferred.resolve(makeHistory())
    })

    expect(result.current.isSuccess).toBe(true)
  })

  it('ignores obsolete responses after refreshing', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    const latestRun = makeRun({
      id: SECOND_RUN_ID,
    })

    listTrainingRuns
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result } = renderHistory()

    await waitFor(() => {
      expect(listTrainingRuns).toHaveBeenCalledTimes(1)
    })

    const firstSignal =
      listTrainingRuns.mock.calls[0][1].signal

    act(() => {
      result.current.reload()
    })

    expect(firstSignal.aborted).toBe(true)

    await waitFor(() => {
      expect(listTrainingRuns).toHaveBeenCalledTimes(2)
    })

    await act(async () => {
      secondRequest.resolve(
        makeHistory([latestRun]),
      )
    })

    await act(async () => {
      firstRequest.resolve(makeHistory())
    })

    expect(result.current.runs).toEqual([
      latestRun,
    ])
    expect(result.current.isSuccess).toBe(true)
  })

  it('aborts pending history retrieval on unmount', async () => {
    const deferred = createDeferred()

    listTrainingRuns.mockReturnValue(
      deferred.promise,
    )

    const { unmount } = renderHistory()

    await waitFor(() => {
      expect(listTrainingRuns).toHaveBeenCalledTimes(1)
    })

    const signal =
      listTrainingRuns.mock.calls[0][1].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      deferred.resolve(makeHistory())
    })
  })
})
