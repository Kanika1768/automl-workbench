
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
} from '@testing-library/react'

import {
  executeTrainingRun,
} from '../api/trainingRuns'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'

import {
  useTrainingExecution,
} from './useTrainingExecution'

vi.mock('../api/trainingRuns', () => ({
  executeTrainingRun: vi.fn(),
}))

const EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174001'

const RUN_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const SUCCESSFUL_RUN = {
  id: RUN_ID,
  experiment_id: EXPERIMENT_ID,
  status: 'succeeded',
  best_model_name: 'random_forest',
  best_cv_score: 0.95,
  error_message: null,
}

const FAILED_RUN = {
  ...SUCCESSFUL_RUN,
  status: 'failed',
  best_model_name: null,
  best_cv_score: null,
  error_message: 'Cross-validation could not be performed.',
}

function renderExecution(
  experimentId = EXPERIMENT_ID,
) {
  return renderHook(
    () => useTrainingExecution(experimentId),
  )
}

async function startTraining(result) {
  let run

  await act(async () => {
    run = await result.current.startTraining()
  })

  return run
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('useTrainingExecution', () => {
  describe('initial state', () => {
    it('starts idle without executing training', () => {
      const { result } = renderExecution()

      expect(result.current.status).toBe('idle')
      expect(result.current.isIdle).toBe(true)
      expect(result.current.run).toBeNull()
      expect(result.current.error).toBeNull()
      expect(result.current.canStartTraining).toBe(true)
      expect(result.current.requiresHistoryCheck).toBe(false)

      expect(executeTrainingRun).not.toHaveBeenCalled()
    })

    it('rejects an invalid experiment identifier', async () => {
      const { result } = renderExecution(
        'invalid-experiment',
      )

      expect(result.current.canStartTraining).toBe(false)

      const run = await startTraining(result)

      expect(run).toBeNull()
      expect(result.current.isError).toBe(true)
      expect(result.current.error).toBe(
        'Invalid experiment ID.',
      )

      expect(executeTrainingRun).not.toHaveBeenCalled()
    })
  })

  describe('training execution', () => {
    it('exposes the submitting state while training is pending', async () => {
      const deferred = createDeferred()

      executeTrainingRun.mockReturnValue(
        deferred.promise,
      )

      const { result } = renderExecution()

      let request

      act(() => {
        request = result.current.startTraining()
      })

      expect(result.current.status).toBe('submitting')
      expect(result.current.isSubmitting).toBe(true)
      expect(result.current.canStartTraining).toBe(false)
      expect(result.current.run).toBeNull()
      expect(result.current.error).toBeNull()

      expect(executeTrainingRun).toHaveBeenCalledExactlyOnceWith(
        EXPERIMENT_ID,
        {
          signal: expect.any(AbortSignal),
        },
      )

      await act(async () => {
        deferred.resolve(SUCCESSFUL_RUN)
        await request
      })

      expect(result.current.isSubmitting).toBe(false)
      expect(result.current.isTrainingSuccessful).toBe(true)
    })

    it('preserves a successful training response', async () => {
      executeTrainingRun.mockResolvedValue(
        SUCCESSFUL_RUN,
      )

      const { result } = renderExecution()

      const run = await startTraining(result)

      expect(run).toEqual(SUCCESSFUL_RUN)
      expect(result.current.run).toEqual(SUCCESSFUL_RUN)
      expect(result.current.status).toBe('completed')
      expect(result.current.isCompleted).toBe(true)
      expect(result.current.isTrainingSuccessful).toBe(true)
      expect(result.current.isTrainingFailed).toBe(false)
      expect(result.current.error).toBeNull()
      expect(result.current.canStartTraining).toBe(true)
    })

    it('distinguishes failed ML execution from request failure', async () => {
      executeTrainingRun.mockResolvedValue(
        FAILED_RUN,
      )

      const { result } = renderExecution()

      const run = await startTraining(result)

      expect(run).toEqual(FAILED_RUN)
      expect(result.current.status).toBe('completed')
      expect(result.current.isTrainingFailed).toBe(true)
      expect(result.current.isTrainingSuccessful).toBe(false)
      expect(result.current.isError).toBe(false)
      expect(result.current.error).toBeNull()
      expect(result.current.run.error_message).toBe(
        FAILED_RUN.error_message,
      )
    })

    it('prevents duplicate submissions before rerendering', async () => {
      const deferred = createDeferred()

      executeTrainingRun.mockReturnValue(
        deferred.promise,
      )

      const { result } = renderExecution()

      let firstRequest
      let secondRequest

      act(() => {
        firstRequest = result.current.startTraining()
        secondRequest = result.current.startTraining()
      })

      expect(executeTrainingRun).toHaveBeenCalledTimes(1)

      await expect(secondRequest).resolves.toBeNull()

      await act(async () => {
        deferred.resolve(SUCCESSFUL_RUN)
        await firstRequest
      })

      expect(result.current.isTrainingSuccessful).toBe(true)
    })

    it('clears previous results when another run starts', async () => {
      executeTrainingRun.mockResolvedValueOnce(
        SUCCESSFUL_RUN,
      )

      const { result } = renderExecution()

      await startTraining(result)

      const deferred = createDeferred()

      executeTrainingRun.mockReturnValueOnce(
        deferred.promise,
      )

      let request

      act(() => {
        request = result.current.startTraining()
      })

      expect(result.current.isSubmitting).toBe(true)
      expect(result.current.run).toBeNull()
      expect(result.current.isTrainingSuccessful).toBe(false)

      await act(async () => {
        deferred.resolve(FAILED_RUN)
        await request
      })

      expect(result.current.isTrainingFailed).toBe(true)
      expect(executeTrainingRun).toHaveBeenCalledTimes(2)
    })
  })

  describe('rejected training requests', () => {
    it.each([
      400,
      401,
      403,
      404,
      422,
      429,
    ])(
      'handles HTTP %i as a rejected request',
      async (status) => {
        executeTrainingRun.mockRejectedValue(
          makeApiError(
            status,
            'Training request rejected.',
          ),
        )

        const { result } = renderExecution()

        const run = await startTraining(result)

        expect(run).toBeNull()
        expect(result.current.status).toBe('error')
        expect(result.current.isError).toBe(true)
        expect(result.current.error).toBe(
          'Training request rejected.',
        )
        expect(result.current.requiresHistoryCheck).toBe(false)
        expect(result.current.canStartTraining).toBe(true)
        expect(executeTrainingRun).toHaveBeenCalledTimes(1)
      },
    )

    it('requires explicit resubmission after session renewal', async () => {
      const error = new RequestRetryRequiredError()

      executeTrainingRun.mockRejectedValue(error)

      const { result } = renderExecution()

      await startTraining(result)

      expect(result.current.isError).toBe(true)
      expect(result.current.error).toBe(error.message)
      expect(result.current.requiresHistoryCheck).toBe(false)
      expect(result.current.canStartTraining).toBe(true)
      expect(executeTrainingRun).toHaveBeenCalledTimes(1)
    })

    it('allows an explicit retry after a rejected request', async () => {
      executeTrainingRun
        .mockRejectedValueOnce(
          makeApiError(400, 'Invalid configuration.'),
        )
        .mockResolvedValueOnce(SUCCESSFUL_RUN)

      const { result } = renderExecution()

      await startTraining(result)

      expect(result.current.isError).toBe(true)

      await startTraining(result)

      expect(result.current.isTrainingSuccessful).toBe(true)
      expect(result.current.error).toBeNull()
      expect(executeTrainingRun).toHaveBeenCalledTimes(2)
    })
  })

  describe('active training conflicts', () => {
    it('requires a history check after HTTP 409', async () => {
      executeTrainingRun.mockRejectedValue(
        makeApiError(
          409,
          'This experiment already has an active training run.',
        ),
      )

      const { result } = renderExecution()

      await startTraining(result)

      expect(result.current.status).toBe('conflict')
      expect(result.current.isConflict).toBe(true)
      expect(result.current.requiresHistoryCheck).toBe(true)
      expect(result.current.canStartTraining).toBe(false)
      expect(result.current.error).toBe(
        'This experiment already has an active training run.',
      )
    })

    it('blocks resubmission and reset during a conflict', async () => {
      executeTrainingRun.mockRejectedValue(
        makeApiError(409, 'Active training run.'),
      )

      const { result } = renderExecution()

      await startTraining(result)
      await startTraining(result)

      act(() => {
        expect(result.current.reset()).toBe(false)
      })

      expect(result.current.isConflict).toBe(true)
      expect(executeTrainingRun).toHaveBeenCalledTimes(1)
    })
  })

  describe('uncertain execution outcomes', () => {
    it.each([
      408,
      500,
      502,
      503,
      504,
    ])(
      'requires recovery after HTTP %i',
      async (status) => {
        executeTrainingRun.mockRejectedValue(
          makeApiError(
            status,
            'Training persistence failed.',
          ),
        )

        const { result } = renderExecution()

        const run = await startTraining(result)

        expect(run).toBeNull()
        expect(result.current.isUncertain).toBe(true)
        expect(result.current.requiresHistoryCheck).toBe(true)
        expect(result.current.canStartTraining).toBe(false)
        expect(result.current.error).toContain(
          'Training execution could not be confirmed.',
        )
        expect(result.current.error).toContain(
          'Check training history',
        )
        expect(executeTrainingRun).toHaveBeenCalledTimes(1)
      },
    )

    it.each([
      'ECONNABORTED',
      'ETIMEDOUT',
      'ERR_NETWORK',
      'ERR_CANCELED',
    ])(
      'treats %s as an uncertain outcome',
      async (code) => {
        executeTrainingRun.mockRejectedValue({
          isAxiosError: true,
          code,
        })

        const { result } = renderExecution()

        await startTraining(result)

        expect(result.current.isUncertain).toBe(true)
        expect(result.current.requiresHistoryCheck).toBe(true)
        expect(result.current.canStartTraining).toBe(false)
        expect(executeTrainingRun).toHaveBeenCalledTimes(1)
      },
    )

    it('handles unexpected errors conservatively', async () => {
      executeTrainingRun.mockRejectedValue(
        new Error('Unexpected failure.'),
      )

      const { result } = renderExecution()

      await startTraining(result)

      expect(result.current.isUncertain).toBe(true)
      expect(result.current.canStartTraining).toBe(false)
    })

    it('blocks repeated training after an uncertain outcome', async () => {
      executeTrainingRun.mockRejectedValue(
        makeApiError(503, 'Persistence unavailable.'),
      )

      const { result } = renderExecution()

      await startTraining(result)
      await startTraining(result)

      act(() => {
        expect(result.current.reset()).toBe(false)
      })

      expect(result.current.isUncertain).toBe(true)
      expect(executeTrainingRun).toHaveBeenCalledTimes(1)
    })
  })

  describe('training response validation', () => {
    it.each([
      ['null response', null],
      ['missing response', undefined],
      ['invalid run ID', {
        ...SUCCESSFUL_RUN,
        id: 'invalid-run',
      }],
      ['different experiment', {
        ...SUCCESSFUL_RUN,
        experiment_id:
          '123e4567-e89b-12d3-a456-426614174099',
      }],
      ['missing experiment ID', {
        ...SUCCESSFUL_RUN,
        experiment_id: undefined,
      }],
      ['pending response', {
        ...SUCCESSFUL_RUN,
        status: 'pending',
      }],
      ['running response', {
        ...SUCCESSFUL_RUN,
        status: 'running',
      }],
      ['unknown status', {
        ...SUCCESSFUL_RUN,
        status: 'unknown',
      }],
    ])(
      'requires recovery for %s',
      async (_description, response) => {
        executeTrainingRun.mockResolvedValue(
          response,
        )

        const { result } = renderExecution()

        const run = await startTraining(result)

        expect(run).toBeNull()
        expect(result.current.run).toBeNull()
        expect(result.current.isUncertain).toBe(true)
        expect(result.current.requiresHistoryCheck).toBe(true)
        expect(result.current.canStartTraining).toBe(false)
        expect(result.current.error).toContain(
          'unexpected training response',
        )
      },
    )

    it('accepts case-insensitive UUID matching', async () => {
      executeTrainingRun.mockResolvedValue({
        ...SUCCESSFUL_RUN,
        experiment_id: EXPERIMENT_ID.toUpperCase(),
      })

      const { result } = renderExecution()

      await startTraining(result)

      expect(result.current.isTrainingSuccessful).toBe(true)
    })
  })

  describe('recovery and reset', () => {
    it.each([
      409,
      503,
    ])(
      'unlocks execution after explicit recovery acknowledgement for HTTP %i',
      async (status) => {
        executeTrainingRun
          .mockRejectedValueOnce(
            makeApiError(status, 'Training unavailable.'),
          )
          .mockResolvedValueOnce(SUCCESSFUL_RUN)

        const { result } = renderExecution()

        await startTraining(result)

        expect(result.current.requiresHistoryCheck).toBe(true)

        act(() => {
          expect(
            result.current.acknowledgeRecovery(),
          ).toBe(true)
        })

        expect(result.current.isIdle).toBe(true)
        expect(result.current.requiresHistoryCheck).toBe(false)
        expect(result.current.canStartTraining).toBe(true)
        expect(result.current.error).toBeNull()

        await startTraining(result)

        expect(result.current.isTrainingSuccessful).toBe(true)
        expect(executeTrainingRun).toHaveBeenCalledTimes(2)
      },
    )

    it('rejects recovery acknowledgement when recovery is unnecessary', () => {
      const { result } = renderExecution()

      act(() => {
        expect(
          result.current.acknowledgeRecovery(),
        ).toBe(false)
      })

      expect(result.current.isIdle).toBe(true)
    })

    it('resets a completed execution to idle', async () => {
      executeTrainingRun.mockResolvedValue(
        SUCCESSFUL_RUN,
      )

      const { result } = renderExecution()

      await startTraining(result)

      act(() => {
        expect(result.current.reset()).toBe(true)
      })

      expect(result.current.isIdle).toBe(true)
      expect(result.current.run).toBeNull()
      expect(result.current.error).toBeNull()
    })

    it('prevents reset and recovery while training is pending', async () => {
      const deferred = createDeferred()

      executeTrainingRun.mockReturnValue(
        deferred.promise,
      )

      const { result } = renderExecution()

      let request

      act(() => {
        request = result.current.startTraining()
      })

      act(() => {
        expect(result.current.reset()).toBe(false)

        expect(
          result.current.acknowledgeRecovery(),
        ).toBe(false)
      })

      expect(result.current.isSubmitting).toBe(true)

      await act(async () => {
        deferred.resolve(SUCCESSFUL_RUN)
        await request
      })

      expect(result.current.isTrainingSuccessful).toBe(true)
    })
  })

  describe('request cleanup', () => {
    it('aborts the client request on unmount', async () => {
      const deferred = createDeferred()

      executeTrainingRun.mockReturnValue(
        deferred.promise,
      )

      const { result, unmount } = renderExecution()

      let request

      act(() => {
        request = result.current.startTraining()
      })

      const signal =
        executeTrainingRun.mock.calls[0][1].signal

      expect(signal.aborted).toBe(false)

      unmount()

      expect(signal.aborted).toBe(true)

      deferred.resolve(SUCCESSFUL_RUN)

      await expect(request).resolves.toBeNull()
    })

    it('ignores a rejected request after unmount', async () => {
      const deferred = createDeferred()

      executeTrainingRun.mockReturnValue(
        deferred.promise,
      )

      const { result, unmount } = renderExecution()

      let request

      act(() => {
        request = result.current.startTraining()
      })

      unmount()

      deferred.reject({
        isAxiosError: true,
        code: 'ERR_CANCELED',
      })

      await expect(request).resolves.toBeNull()
    })
  })
})


// ============================================================
// Optimization-aware execution requests
// ============================================================

describe('Optimization-aware training execution', () => {
  it('forwards the search budget with the abort signal', async () => {
    executeTrainingRun.mockResolvedValue(
      SUCCESSFUL_RUN,
    )

    const { result } = renderExecution()

    await act(async () => {
      await result.current.startTraining({
        searchBudgetSeconds: 180,
      })
    })

    expect(executeTrainingRun)
      .toHaveBeenCalledExactlyOnceWith(
        EXPERIMENT_ID,
        {
          signal: expect.any(AbortSignal),
          searchBudgetSeconds: 180,
        },
      )

    expect(
      result.current.isTrainingSuccessful,
    ).toBe(true)
  })

  it('preserves duplicate submission protection during optimization', async () => {
    const deferred = createDeferred()

    executeTrainingRun.mockReturnValue(
      deferred.promise,
    )

    const { result } = renderExecution()

    let firstRequest
    let secondRequest

    act(() => {
      firstRequest = result.current.startTraining({
        searchBudgetSeconds: 300,
      })

      secondRequest = result.current.startTraining({
        searchBudgetSeconds: 600,
      })
    })

    expect(executeTrainingRun)
      .toHaveBeenCalledExactlyOnceWith(
        EXPERIMENT_ID,
        {
          signal: expect.any(AbortSignal),
          searchBudgetSeconds: 300,
        },
      )

    await expect(secondRequest)
      .resolves.toBeNull()

    await act(async () => {
      deferred.resolve(SUCCESSFUL_RUN)
      await firstRequest
    })

    expect(
      result.current.isTrainingSuccessful,
    ).toBe(true)
  })

  it('requires history recovery after an optimized request times out', async () => {
    executeTrainingRun.mockRejectedValue({
      isAxiosError: true,
      code: 'ECONNABORTED',
      message: 'Training request timed out.',
    })

    const { result } = renderExecution()

    await act(async () => {
      await result.current.startTraining({
        searchBudgetSeconds: 600,
      })
    })

    expect(
      result.current.isUncertain,
    ).toBe(true)

    expect(
      result.current.requiresHistoryCheck,
    ).toBe(true)

    expect(
      result.current.canStartTraining,
    ).toBe(false)

    expect(result.current.error)
      .toContain('Check training history')

    await act(async () => {
      await result.current.startTraining({
        searchBudgetSeconds: 600,
      })
    })

    expect(executeTrainingRun)
      .toHaveBeenCalledTimes(1)
  })
})
