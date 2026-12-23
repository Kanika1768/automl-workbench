
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  DEFAULT_EXPERIMENT_PAGE_SIZE,
  MAX_EXPERIMENT_PAGE_SIZE,
  MAX_EXPERIMENT_OFFSET,
  createExperiment,
  listExperiments,
  getExperiment,
  updateExperiment,
  deleteExperiment,
} from './experiments'


vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))


// ============================================================
// Test fixtures
// ============================================================

const EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174000'

const DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174001'

const EXPERIMENT_PATH =
  `/experiments/${EXPERIMENT_ID}`

const CONFIGURATION = {
  data_preparation: {
    feature_selection: {
      target_column: 'churn',
      excluded_columns: ['customer_id'],
    },
    split: {
      test_size: 0.2,
      random_state: 42,
    },
    preprocessing: {
      numerical_imputation: 'median',
      categorical_imputation: 'most_frequent',
      numerical_scaling: 'standard',
      categorical_fill_value: '__MISSING__',
    },
  },
  training: {
    selected_models: [
      'logistic_regression',
      'random_forest',
    ],
    selection_metric: 'f1_macro',
    random_state: 42,
    cross_validation: {
      n_splits: 5,
      random_state: 42,
    },
  },
}

const CREATE_PAYLOAD = {
  dataset_id: DATASET_ID,
  name: 'Customer churn classification',
  description: 'Compare classification models.',
  configuration: CONFIGURATION,
}

const EXPERIMENT = {
  id: EXPERIMENT_ID,
  ...CREATE_PAYLOAD,
  created_at: '2026-12-23T10:00:00Z',
  updated_at: '2026-12-23T10:00:00Z',
}

const EXPERIMENT_LIST = {
  experiments: [EXPERIMENT],
  total: 1,
  limit: 20,
  offset: 0,
}


beforeEach(() => {
  vi.resetAllMocks()
})


// ============================================================
// API constants
// ============================================================

describe('Experiment API configuration', () => {
  it('uses a default page size of 20', () => {
    expect(DEFAULT_EXPERIMENT_PAGE_SIZE).toBe(20)
  })

  it('supports a maximum page size of 100', () => {
    expect(MAX_EXPERIMENT_PAGE_SIZE).toBe(100)
  })

  it('uses the backend maximum pagination offset', () => {
    expect(MAX_EXPERIMENT_OFFSET).toBe(2_147_483_647)
  })
})


// ============================================================
// Experiment creation
// ============================================================

describe('Experiment creation API', () => {
  it('creates an experiment using the supplied payload', async () => {
    apiClient.post.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    const result = await createExperiment(CREATE_PAYLOAD)

    expect(result).toEqual(EXPERIMENT)

    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      CREATE_PAYLOAD,
      { signal: undefined },
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.post.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    const controller = new AbortController()

    await createExperiment(CREATE_PAYLOAD, {
      signal: controller.signal,
    })

    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      CREATE_PAYLOAD,
      { signal: controller.signal },
    )
  })

  it('preserves a null description', async () => {
    const payload = {
      ...CREATE_PAYLOAD,
      description: null,
    }

    apiClient.post.mockResolvedValueOnce({
      data: {
        ...EXPERIMENT,
        description: null,
      },
    })

    const result = await createExperiment(payload)

    expect(result.description).toBeNull()

    expect(apiClient.post).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      payload,
      { signal: undefined },
    )
  })

  it('propagates creation failures without retrying', async () => {
    const error = new Error('Experiment creation failed')

    apiClient.post.mockRejectedValueOnce(error)

    await expect(
      createExperiment(CREATE_PAYLOAD),
    ).rejects.toBe(error)

    expect(apiClient.post).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment listing
// ============================================================

describe('Experiment listing API', () => {
  it('uses default pagination parameters', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: EXPERIMENT_LIST,
    })

    const result = await listExperiments()

    expect(result).toEqual(EXPERIMENT_LIST)

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      {
        params: {
          limit: 20,
          offset: 0,
        },
        signal: undefined,
      },
    )
  })

  it('supports custom pagination', async () => {
    const response = {
      experiments: [],
      total: 30,
      limit: 10,
      offset: 30,
    }

    apiClient.get.mockResolvedValueOnce({
      data: response,
    })

    const result = await listExperiments({
      limit: 10,
      offset: 30,
    })

    expect(result).toEqual(response)

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      {
        params: {
          limit: 10,
          offset: 30,
        },
        signal: undefined,
      },
    )
  })

  it('returns an empty experiment collection', async () => {
    const response = {
      experiments: [],
      total: 0,
      limit: 20,
      offset: 0,
    }

    apiClient.get.mockResolvedValueOnce({
      data: response,
    })

    expect(
      await listExperiments(),
    ).toEqual(response)
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: EXPERIMENT_LIST,
    })

    const controller = new AbortController()

    await listExperiments({
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      '/experiments',
      {
        params: {
          limit: 20,
          offset: 0,
        },
        signal: controller.signal,
      },
    )
  })

  it.each([
    [1, 0],
    [100, 0],
    [20, 2_147_483_647],
    [100, 2_147_483_647],
  ])(
    'accepts pagination boundaries: limit=%i, offset=%i',
    async (limit, offset) => {
      apiClient.get.mockResolvedValueOnce({
        data: {
          experiments: [],
          total: 0,
          limit,
          offset,
        },
      })

      await listExperiments({ limit, offset })

      expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
        '/experiments',
        {
          params: { limit, offset },
          signal: undefined,
        },
      )
    },
  )

  it.each([
    0,
    -1,
    101,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    '20',
    null,
    true,
    false,
    {},
    [],
  ].map((value) => [value]))(
    'rejects an invalid page size: %s',
    async (limit) => {
      await expect(
        listExperiments({ limit }),
      ).rejects.toThrow(RangeError)

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it.each([
    -1,
    0.5,
    2_147_483_648,
    Number.MAX_SAFE_INTEGER,
    NaN,
    Infinity,
    -Infinity,
    '0',
    null,
    true,
    false,
    {},
    [],
  ].map((value) => [value]))(
    'rejects an invalid offset: %s',
    async (offset) => {
      await expect(
        listExperiments({ offset }),
      ).rejects.toThrow(RangeError)

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it('propagates listing failures without retrying', async () => {
    const error = new Error('Experiment listing failed')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      listExperiments(),
    ).rejects.toBe(error)

    expect(apiClient.get).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment retrieval
// ============================================================

describe('Experiment retrieval API', () => {
  it('retrieves an experiment using its identifier', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    expect(
      await getExperiment(EXPERIMENT_ID),
    ).toEqual(EXPERIMENT)

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      { signal: undefined },
    )
  })

  it('accepts uppercase hexadecimal UUID characters', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    const uppercaseId = EXPERIMENT_ID.toUpperCase()

    await getExperiment(uppercaseId)

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      `/experiments/${uppercaseId}`,
      { signal: undefined },
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    const controller = new AbortController()

    await getExperiment(EXPERIMENT_ID, {
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      { signal: controller.signal },
    )
  })

  it('propagates retrieval failures without retrying', async () => {
    const error = new Error('Experiment not found')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      getExperiment(EXPERIMENT_ID),
    ).rejects.toBe(error)

    expect(apiClient.get).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment updates
// ============================================================

describe('Experiment update API', () => {
  it('updates an experiment using PATCH', async () => {
    const payload = {
      name: 'Updated experiment',
    }

    const updatedExperiment = {
      ...EXPERIMENT,
      ...payload,
    }

    apiClient.patch.mockResolvedValueOnce({
      data: updatedExperiment,
    })

    const result = await updateExperiment(
      EXPERIMENT_ID,
      payload,
    )

    expect(result).toEqual(updatedExperiment)

    expect(apiClient.patch).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      payload,
      { signal: undefined },
    )
  })

  it('supports clearing the experiment description', async () => {
    const payload = {
      description: null,
    }

    apiClient.patch.mockResolvedValueOnce({
      data: {
        ...EXPERIMENT,
        description: null,
      },
    })

    const result = await updateExperiment(
      EXPERIMENT_ID,
      payload,
    )

    expect(result.description).toBeNull()

    expect(apiClient.patch).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      payload,
      { signal: undefined },
    )
  })

  it('forwards a complete replacement configuration', async () => {
    const payload = {
      configuration: {
        ...CONFIGURATION,
        training: {
          ...CONFIGURATION.training,
          selection_metric: 'balanced_accuracy',
        },
      },
    }

    apiClient.patch.mockResolvedValueOnce({
      data: {
        ...EXPERIMENT,
        ...payload,
      },
    })

    const result = await updateExperiment(
      EXPERIMENT_ID,
      payload,
    )

    expect(result.configuration).toEqual(
      payload.configuration,
    )

    expect(apiClient.patch).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      payload,
      { signal: undefined },
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.patch.mockResolvedValueOnce({
      data: EXPERIMENT,
    })

    const controller = new AbortController()

    const payload = {
      name: 'Updated experiment',
    }

    await updateExperiment(
      EXPERIMENT_ID,
      payload,
      { signal: controller.signal },
    )

    expect(apiClient.patch).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      payload,
      { signal: controller.signal },
    )
  })

  it('propagates update failures without retrying', async () => {
    const error = new Error('Experiment update failed')

    apiClient.patch.mockRejectedValueOnce(error)

    await expect(
      updateExperiment(EXPERIMENT_ID, {
        name: 'Updated experiment',
      }),
    ).rejects.toBe(error)

    expect(apiClient.patch).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment deletion
// ============================================================

describe('Experiment deletion API', () => {
  it('deletes an experiment using its identifier', async () => {
    apiClient.delete.mockResolvedValueOnce({
      status: 204,
      data: '',
    })

    await expect(
      deleteExperiment(EXPERIMENT_ID),
    ).resolves.toBeUndefined()

    expect(apiClient.delete).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      { signal: undefined },
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.delete.mockResolvedValueOnce({
      status: 204,
    })

    const controller = new AbortController()

    await deleteExperiment(EXPERIMENT_ID, {
      signal: controller.signal,
    })

    expect(apiClient.delete).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_PATH,
      { signal: controller.signal },
    )
  })

  it.each([
    'Cannot delete an experiment with an active training run.',
    'Cannot delete an experiment containing registered models.',
  ])(
    'preserves deletion conflict errors: %s',
    async (message) => {
      const error = Object.assign(
        new Error(message),
        {
          response: {
            status: 409,
            data: { detail: message },
          },
        },
      )

      apiClient.delete.mockRejectedValueOnce(error)

      await expect(
        deleteExperiment(EXPERIMENT_ID),
      ).rejects.toBe(error)

      expect(apiClient.delete).toHaveBeenCalledTimes(1)
    },
  )

  it('propagates deletion failures without retrying', async () => {
    const error = new Error('Experiment deletion failed')

    apiClient.delete.mockRejectedValueOnce(error)

    await expect(
      deleteExperiment(EXPERIMENT_ID),
    ).rejects.toBe(error)

    expect(apiClient.delete).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment identifier validation
// ============================================================

describe('Experiment identifier validation', () => {
  const invalidIdentifiers = [
    undefined,
    null,
    '',
    ' ',
    123,
    true,
    {},
    [],
    'invalid-uuid',
    '123e4567-e89b-12d3-a456',
    '123e4567-e89b-12d3-a456-42661417400z',
    ` ${EXPERIMENT_ID}`,
    `${EXPERIMENT_ID} `,
    `${EXPERIMENT_ID}/runs`,
    `${EXPERIMENT_ID}?limit=10`,
    `${EXPERIMENT_ID}#fragment`,
    '../datasets',
    '../../auth/me',
    'https://example.com',
    '//example.com',
    '%2e%2e%2fdatasets',
  ]

  describe.each([
    [
      'getExperiment',
      (id) => getExperiment(id),
    ],
    [
      'updateExperiment',
      (id) => updateExperiment(id, {
        name: 'Updated experiment',
      }),
    ],
    [
      'deleteExperiment',
      (id) => deleteExperiment(id),
    ],
  ])('%s', (_name, invoke) => {
    it.each(
      invalidIdentifiers.map((id) => [id]),
    )(
      'rejects an invalid identifier: %s',
      async (id) => {
        await expect(
          invoke(id),
        ).rejects.toThrow('Invalid experiment ID.')

        expect(apiClient.get).not.toHaveBeenCalled()
        expect(apiClient.post).not.toHaveBeenCalled()
        expect(apiClient.patch).not.toHaveBeenCalled()
        expect(apiClient.delete).not.toHaveBeenCalled()
      },
    )
  })
})


// ============================================================
// HTTP error and cancellation propagation
// ============================================================

describe('Experiment API error propagation', () => {
  it.each([
    400,
    401,
    403,
    404,
    409,
    422,
    500,
    503,
  ])(
    'preserves HTTP %i error information',
    async (status) => {
      const error = Object.assign(
        new Error('API request failed'),
        {
          response: {
            status,
            data: {
              detail: 'Experiment operation failed.',
            },
          },
        },
      )

      apiClient.post.mockRejectedValueOnce(error)

      await expect(
        createExperiment(CREATE_PAYLOAD),
      ).rejects.toBe(error)

      expect(apiClient.post).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    [
      'creation',
      'post',
      (signal) => createExperiment(
        CREATE_PAYLOAD,
        { signal },
      ),
    ],
    [
      'listing',
      'get',
      (signal) => listExperiments({ signal }),
    ],
    [
      'retrieval',
      'get',
      (signal) => getExperiment(
        EXPERIMENT_ID,
        { signal },
      ),
    ],
    [
      'update',
      'patch',
      (signal) => updateExperiment(
        EXPERIMENT_ID,
        { name: 'Updated experiment' },
        { signal },
      ),
    ],
    [
      'deletion',
      'delete',
      (signal) => deleteExperiment(
        EXPERIMENT_ID,
        { signal },
      ),
    ],
  ])(
    'preserves cancellation errors during %s',
    async (_operation, method, invoke) => {
      const controller = new AbortController()

      const error = Object.assign(
        new Error('Request cancelled'),
        {
          name: 'CanceledError',
          code: 'ERR_CANCELED',
        },
      )

      apiClient[method].mockRejectedValueOnce(error)

      controller.abort()

      await expect(
        invoke(controller.signal),
      ).rejects.toBe(error)

      expect(apiClient[method]).toHaveBeenCalledTimes(1)
    },
  )
})
