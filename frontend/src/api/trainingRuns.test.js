
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  DEFAULT_TRAINING_RUN_PAGE_SIZE,
  MAX_TRAINING_RUN_PAGE_SIZE,
  MAX_TRAINING_RUN_OFFSET,
  TRAINING_RUN_TIMEOUT,
  MAX_TRAINING_SEARCH_BUDGET_SECONDS,
  MAX_TRAINING_RUN_TIMEOUT,
  getTrainingRunTimeout,
  executeTrainingRun,
  listTrainingRuns,
  getTrainingRun,
} from './trainingRuns'

vi.mock('./client', () => ({
  apiClient: {
    post: vi.fn(),
    get: vi.fn(),
  },
}))

const EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174001'

const RUN_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const RUNS_PATH =
  `/experiments/${EXPERIMENT_ID}/runs`

const RUN_PATH =
  `${RUNS_PATH}/${RUN_ID}`

const SUCCESSFUL_RUN = {
  id: RUN_ID,
  experiment_id: EXPERIMENT_ID,
  status: 'succeeded',
  best_model_name: 'random_forest',
  best_cv_score: 0.95,
}

const FAILED_RUN = {
  id: RUN_ID,
  experiment_id: EXPERIMENT_ID,
  status: 'failed',
  best_model_name: null,
  best_cv_score: null,
  error_message: 'Training could not be completed.',
}

const RUN_LIST = {
  experiment_id: EXPERIMENT_ID,
  runs: [SUCCESSFUL_RUN],
  total: 1,
  limit: 20,
  offset: 0,
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('training run API constants', () => {
  it('matches the backend pagination limits', () => {
    expect(DEFAULT_TRAINING_RUN_PAGE_SIZE).toBe(20)
    expect(MAX_TRAINING_RUN_PAGE_SIZE).toBe(100)
    expect(MAX_TRAINING_RUN_OFFSET).toBe(2_147_483_647)
  })

  it('provides a dedicated training timeout', () => {
    expect(TRAINING_RUN_TIMEOUT).toBe(600_000)
  })
})

describe('executeTrainingRun', () => {
  it('executes training without a request body', async () => {
    apiClient.post.mockResolvedValue({
      data: SUCCESSFUL_RUN,
    })

    const result = await executeTrainingRun(
      EXPERIMENT_ID,
    )

    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(
      RUNS_PATH,
      undefined,
      {
        signal: undefined,
        timeout: TRAINING_RUN_TIMEOUT,
      },
    )

    expect(result).toEqual(SUCCESSFUL_RUN)
  })

  it('forwards the abort signal', async () => {
    const controller = new AbortController()

    apiClient.post.mockResolvedValue({
      data: SUCCESSFUL_RUN,
    })

    await executeTrainingRun(EXPERIMENT_ID, {
      signal: controller.signal,
    })

    expect(apiClient.post).toHaveBeenCalledWith(
      RUNS_PATH,
      undefined,
      {
        signal: controller.signal,
        timeout: TRAINING_RUN_TIMEOUT,
      },
    )
  })

  it('preserves a failed training run response', async () => {
    apiClient.post.mockResolvedValue({
      data: FAILED_RUN,
    })

    const result = await executeTrainingRun(
      EXPERIMENT_ID,
    )

    expect(result).toEqual(FAILED_RUN)
    expect(result.status).toBe('failed')
  })

  it.each([
    400,
    401,
    404,
    409,
    422,
    500,
    503,
  ])(
    'propagates HTTP %i without resubmitting training',
    async (status) => {
      const error = {
        isAxiosError: true,
        response: {
          status,
          data: {
            detail: 'Training request failed.',
          },
        },
      }

      apiClient.post.mockRejectedValue(error)

      await expect(
        executeTrainingRun(EXPERIMENT_ID),
      ).rejects.toBe(error)

      expect(apiClient.post).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    'ECONNABORTED',
    'ERR_NETWORK',
    'ERR_CANCELED',
  ])(
    'propagates %s without automatically retrying',
    async (code) => {
      const error = {
        isAxiosError: true,
        code,
      }

      apiClient.post.mockRejectedValue(error)

      await expect(
        executeTrainingRun(EXPERIMENT_ID),
      ).rejects.toBe(error)

      expect(apiClient.post).toHaveBeenCalledTimes(1)
    },
  )
})

describe('listTrainingRuns', () => {
  it('retrieves history with default pagination', async () => {
    apiClient.get.mockResolvedValue({
      data: RUN_LIST,
    })

    const result = await listTrainingRuns(
      EXPERIMENT_ID,
    )

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      RUNS_PATH,
      {
        params: {
          limit: 20,
          offset: 0,
        },
        signal: undefined,
      },
    )

    expect(result).toEqual(RUN_LIST)
  })

  it('forwards custom pagination and abort signal', async () => {
    const controller = new AbortController()

    apiClient.get.mockResolvedValue({
      data: RUN_LIST,
    })

    await listTrainingRuns(EXPERIMENT_ID, {
      limit: 10,
      offset: 20,
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      RUNS_PATH,
      {
        params: {
          limit: 10,
          offset: 20,
        },
        signal: controller.signal,
      },
    )
  })

  it('accepts maximum pagination values', async () => {
    apiClient.get.mockResolvedValue({
      data: RUN_LIST,
    })

    await listTrainingRuns(EXPERIMENT_ID, {
      limit: MAX_TRAINING_RUN_PAGE_SIZE,
      offset: MAX_TRAINING_RUN_OFFSET,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      RUNS_PATH,
      {
        params: {
          limit: 100,
          offset: 2_147_483_647,
        },
        signal: undefined,
      },
    )
  })

  it('preserves an empty training history', async () => {
    const emptyHistory = {
      ...RUN_LIST,
      runs: [],
      total: 0,
    }

    apiClient.get.mockResolvedValue({
      data: emptyHistory,
    })

    await expect(
      listTrainingRuns(EXPERIMENT_ID),
    ).resolves.toEqual(emptyHistory)
  })

  it.each([
    0,
    -1,
    101,
    1.5,
    '20',
    null,
    NaN,
    Infinity,
  ])(
    'rejects invalid page size %s',
    async (limit) => {
      await expect(
        listTrainingRuns(EXPERIMENT_ID, {
          limit,
        }),
      ).rejects.toThrow(RangeError)

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it.each([
    -1,
    2_147_483_648,
    1.5,
    '0',
    null,
    NaN,
    Infinity,
  ])(
    'rejects invalid offset %s',
    async (offset) => {
      await expect(
        listTrainingRuns(EXPERIMENT_ID, {
          offset,
        }),
      ).rejects.toThrow(RangeError)

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it('propagates history retrieval errors', async () => {
    const error = new Error(
      'Unable to retrieve training history.',
    )

    apiClient.get.mockRejectedValue(error)

    await expect(
      listTrainingRuns(EXPERIMENT_ID),
    ).rejects.toBe(error)
  })
})

describe('getTrainingRun', () => {
  it('retrieves a specific training run', async () => {
    apiClient.get.mockResolvedValue({
      data: SUCCESSFUL_RUN,
    })

    const result = await getTrainingRun(
      EXPERIMENT_ID,
      RUN_ID,
    )

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      RUN_PATH,
      {
        signal: undefined,
      },
    )

    expect(result).toEqual(SUCCESSFUL_RUN)
  })

  it('forwards the abort signal', async () => {
    const controller = new AbortController()

    apiClient.get.mockResolvedValue({
      data: SUCCESSFUL_RUN,
    })

    await getTrainingRun(
      EXPERIMENT_ID,
      RUN_ID,
      {
        signal: controller.signal,
      },
    )

    expect(apiClient.get).toHaveBeenCalledWith(
      RUN_PATH,
      {
        signal: controller.signal,
      },
    )
  })

  it('propagates training run retrieval errors', async () => {
    const error = new Error(
      'Training run not found.',
    )

    apiClient.get.mockRejectedValue(error)

    await expect(
      getTrainingRun(EXPERIMENT_ID, RUN_ID),
    ).rejects.toBe(error)
  })
})

describe('training run identifier validation', () => {
  const invalidIds = [
    undefined,
    null,
    '',
    123,
    'invalid-uuid',
    '../experiments',
    `${EXPERIMENT_ID}/runs`,
    `${EXPERIMENT_ID}?limit=100`,
  ]

  it.each(invalidIds)(
    'rejects invalid experiment ID %s across all endpoints',
    async (experimentId) => {
      await expect(
        executeTrainingRun(experimentId),
      ).rejects.toThrow('Invalid experiment ID.')

      await expect(
        listTrainingRuns(experimentId),
      ).rejects.toThrow('Invalid experiment ID.')

      await expect(
        getTrainingRun(experimentId, RUN_ID),
      ).rejects.toThrow('Invalid experiment ID.')

      expect(apiClient.post).not.toHaveBeenCalled()
      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it.each(invalidIds)(
    'rejects invalid training run ID %s',
    async (runId) => {
      await expect(
        getTrainingRun(EXPERIMENT_ID, runId),
      ).rejects.toThrow('Invalid training run ID.')

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// Configuration-aware training timeout
// ============================================================

describe('getTrainingRunTimeout', () => {
  it('preserves the standard training timeout', () => {
    expect(getTrainingRunTimeout()).toBe(600_000)
    expect(getTrainingRunTimeout(0)).toBe(600_000)
  })

  it.each([
    [60, 660_000],
    [180, 780_000],
    [300, 900_000],
    [600, 1_200_000],
  ])(
    'includes a search budget of %i seconds',
    (searchBudgetSeconds, expectedTimeout) => {
      expect(
        getTrainingRunTimeout(searchBudgetSeconds),
      ).toBe(expectedTimeout)
    },
  )

  it('enforces the maximum supported timeout', () => {
    expect(
      MAX_TRAINING_SEARCH_BUDGET_SECONDS,
    ).toBe(600)

    expect(
      MAX_TRAINING_RUN_TIMEOUT,
    ).toBe(1_200_000)

    expect(
      getTrainingRunTimeout(
        MAX_TRAINING_SEARCH_BUDGET_SECONDS,
      ),
    ).toBe(MAX_TRAINING_RUN_TIMEOUT)
  })

  it.each([
    -1,
    601,
    1.5,
    '60',
    true,
    null,
    NaN,
    Infinity,
  ])(
    'rejects an invalid search budget %j',
    (searchBudgetSeconds) => {
      expect(() =>
        getTrainingRunTimeout(searchBudgetSeconds),
      ).toThrow(RangeError)
    },
  )
})

describe('optimized training request timeout', () => {
  it('extends the request timeout without changing the request body', async () => {
    const controller = new AbortController()

    apiClient.post.mockResolvedValue({
      data: SUCCESSFUL_RUN,
    })

    const result = await executeTrainingRun(
      EXPERIMENT_ID,
      {
        signal: controller.signal,
        searchBudgetSeconds: 180,
      },
    )

    expect(apiClient.post)
      .toHaveBeenCalledExactlyOnceWith(
        RUNS_PATH,
        undefined,
        {
          signal: controller.signal,
          timeout: 780_000,
        },
      )

    expect(result).toEqual(SUCCESSFUL_RUN)
  })

  it('rejects invalid search budgets before submitting a request', async () => {
    await expect(
      executeTrainingRun(EXPERIMENT_ID, {
        searchBudgetSeconds: 601,
      }),
    ).rejects.toThrow(RangeError)

    expect(apiClient.post)
      .not.toHaveBeenCalled()
  })

  it('does not resubmit optimized training after a request timeout', async () => {
    const error = {
      isAxiosError: true,
      code: 'ECONNABORTED',
    }

    apiClient.post.mockRejectedValue(error)

    await expect(
      executeTrainingRun(EXPERIMENT_ID, {
        searchBudgetSeconds: 300,
      }),
    ).rejects.toBe(error)

    expect(apiClient.post)
      .toHaveBeenCalledTimes(1)
  })
})
