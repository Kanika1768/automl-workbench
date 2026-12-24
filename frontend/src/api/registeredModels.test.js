import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  DEFAULT_REGISTERED_MODEL_PAGE_SIZE,
  MAX_REGISTERED_MODEL_PAGE_SIZE,
  MAX_REGISTERED_MODEL_OFFSET,
  listRegisteredModels,
  getRegisteredModel,
  downloadRegisteredModel,
  deleteRegisteredModel,
} from './registeredModels'


vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    delete: vi.fn(),
  },
}))


const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const EXPERIMENT_ID =
  '22222222-2222-4222-8222-222222222222'

const TRAINING_RUN_ID =
  '33333333-3333-4333-8333-333333333333'


const MODEL_SUMMARY = {
  id: MODEL_ID,
  experiment_id: EXPERIMENT_ID,
  training_run_id: TRAINING_RUN_ID,
  model_name: 'random_forest',
  version: 1,
  best_cv_score: 0.92,
  selection_metric: 'accuracy',
  artifact_size_bytes: 2048,
  serialization_format: 'joblib',
  class_labels: [0, 1],
  created_at: '2026-12-24T10:00:00Z',
}


const MODEL_LIST = {
  models: [MODEL_SUMMARY],
  total: 1,
  limit: 20,
  offset: 0,
}


beforeEach(() => {
  vi.resetAllMocks()
})


// ============================================================
// Pagination constants
// ============================================================


describe('Registered model API constants', () => {
  it('matches the backend pagination constraints', () => {
    expect(DEFAULT_REGISTERED_MODEL_PAGE_SIZE).toBe(20)

    expect(MAX_REGISTERED_MODEL_PAGE_SIZE).toBe(100)

    expect(MAX_REGISTERED_MODEL_OFFSET).toBe(
      2_147_483_647,
    )
  })
})


// ============================================================
// Registered model listing
// ============================================================


describe('listRegisteredModels', () => {
  it('retrieves models using default pagination', async () => {
    apiClient.get.mockResolvedValue({
      data: MODEL_LIST,
    })

    const result = await listRegisteredModels()

    expect(apiClient.get).toHaveBeenCalledWith(
      '/models',
      {
        params: {
          limit: 20,
          offset: 0,
        },
        signal: undefined,
      },
    )

    expect(result).toEqual(MODEL_LIST)
  })

  it('supports custom pagination and cancellation', async () => {
    const controller = new AbortController()

    const response = {
      models: [],
      total: 25,
      limit: 10,
      offset: 30,
    }

    apiClient.get.mockResolvedValue({
      data: response,
    })

    const result = await listRegisteredModels({
      limit: 10,
      offset: 30,
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/models',
      {
        params: {
          limit: 10,
          offset: 30,
        },
        signal: controller.signal,
      },
    )

    expect(result).toEqual(response)
  })

  it('supports filtering by experiment', async () => {
    apiClient.get.mockResolvedValue({
      data: MODEL_LIST,
    })

    await listRegisteredModels({
      experimentId: EXPERIMENT_ID,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/models',
      {
        params: {
          limit: 20,
          offset: 0,
          experiment_id: EXPERIMENT_ID,
        },
        signal: undefined,
      },
    )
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
  ])('rejects invalid page size %s', async (limit) => {
    await expect(
      listRegisteredModels({ limit }),
    ).rejects.toThrow(RangeError)

    expect(apiClient.get).not.toHaveBeenCalled()
  })

  it.each([
    -1,
    2_147_483_648,
    1.5,
    '0',
    null,
    NaN,
    Infinity,
  ])('rejects invalid offset %s', async (offset) => {
    await expect(
      listRegisteredModels({ offset }),
    ).rejects.toThrow(RangeError)

    expect(apiClient.get).not.toHaveBeenCalled()
  })

  it.each([
    {
      limit: 1,
      offset: 0,
    },
    {
      limit: 100,
      offset: 2_147_483_647,
    },
  ])('accepts valid pagination boundaries %o', async ({
    limit,
    offset,
  }) => {
    apiClient.get.mockResolvedValue({
      data: {
        models: [],
        total: 0,
        limit,
        offset,
      },
    })

    await listRegisteredModels({
      limit,
      offset,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/models',
      {
        params: {
          limit,
          offset,
        },
        signal: undefined,
      },
    )
  })

  it.each([
    '',
    'invalid-id',
    '../experiments',
    null,
    123,
  ])('rejects invalid experiment ID %s', async (
    experimentId,
  ) => {
    await expect(
      listRegisteredModels({
        experimentId,
      }),
    ).rejects.toThrow('Invalid experiment ID.')

    expect(apiClient.get).not.toHaveBeenCalled()
  })

  it('propagates request failures', async () => {
    const error = new Error('Network failure')

    apiClient.get.mockRejectedValue(error)

    await expect(
      listRegisteredModels(),
    ).rejects.toBe(error)
  })
})


// ============================================================
// Registered model details
// ============================================================


describe('getRegisteredModel', () => {
  it('retrieves complete model metadata', async () => {
    const controller = new AbortController()

    const modelDetail = {
      ...MODEL_SUMMARY,
      artifact_checksum: 'a'.repeat(64),
      dataset_checksum: 'b'.repeat(64),
      environment_metadata: {
        python: '3.11.18',
      },
    }

    apiClient.get.mockResolvedValue({
      data: modelDetail,
    })

    const result = await getRegisteredModel(
      MODEL_ID,
      {
        signal: controller.signal,
      },
    )

    expect(apiClient.get).toHaveBeenCalledWith(
      `/models/${MODEL_ID}`,
      {
        signal: controller.signal,
      },
    )

    expect(result).toEqual(modelDetail)
  })

  it('propagates model retrieval failures', async () => {
    const error = new Error('Model not found')

    apiClient.get.mockRejectedValue(error)

    await expect(
      getRegisteredModel(MODEL_ID),
    ).rejects.toBe(error)
  })
})


// ============================================================
// Registered model artifact download
// ============================================================


describe('downloadRegisteredModel', () => {
  it('retrieves binary artifacts and filename metadata', async () => {
    const controller = new AbortController()

    const blob = new Blob(
      ['serialized-model'],
      {
        type: 'application/octet-stream',
      },
    )

    const contentDisposition =
      'attachment; filename="random_forest_v1.joblib"'

    apiClient.get.mockResolvedValue({
      data: blob,
      headers: {
        'content-disposition': contentDisposition,
      },
    })

    const result = await downloadRegisteredModel(
      MODEL_ID,
      {
        signal: controller.signal,
      },
    )

    expect(apiClient.get).toHaveBeenCalledWith(
      `/models/${MODEL_ID}/download`,
      {
        signal: controller.signal,
        responseType: 'blob',
        headers: {
          Accept: 'application/octet-stream',
        },
      },
    )

    expect(result.blob).toBe(blob)

    expect(result.contentDisposition).toBe(
      contentDisposition,
    )
  })

  it('handles missing filename metadata', async () => {
    const blob = new Blob(['model'])

    apiClient.get.mockResolvedValue({
      data: blob,
      headers: {},
    })

    const result = await downloadRegisteredModel(
      MODEL_ID,
    )

    expect(result).toEqual({
      blob,
      contentDisposition: null,
    })
  })

  it('propagates artifact download failures', async () => {
    const error = new Error('Artifact unavailable')

    apiClient.get.mockRejectedValue(error)

    await expect(
      downloadRegisteredModel(MODEL_ID),
    ).rejects.toBe(error)
  })
})


// ============================================================
// Registered model deletion
// ============================================================


describe('deleteRegisteredModel', () => {
  it('deletes a model using the authenticated API client', async () => {
    const controller = new AbortController()

    apiClient.delete.mockResolvedValue({
      status: 204,
    })

    const result = await deleteRegisteredModel(
      MODEL_ID,
      {
        signal: controller.signal,
      },
    )

    expect(apiClient.delete).toHaveBeenCalledWith(
      `/models/${MODEL_ID}`,
      {
        signal: controller.signal,
      },
    )

    expect(result).toBeUndefined()
  })

  it('propagates deletion failures', async () => {
    const error = new Error('Deletion unavailable')

    apiClient.delete.mockRejectedValue(error)

    await expect(
      deleteRegisteredModel(MODEL_ID),
    ).rejects.toBe(error)
  })
})


// ============================================================
// Shared model identifier validation
// ============================================================


describe('Registered model identifier validation', () => {
  it.each([
    getRegisteredModel,
    downloadRegisteredModel,
    deleteRegisteredModel,
  ])('rejects invalid model IDs in %s', async (
    operation,
  ) => {
    const invalidIds = [
      '',
      'invalid-id',
      '../models',
      `${MODEL_ID}/download`,
      null,
      undefined,
      123,
    ]

    for (const modelId of invalidIds) {
      await expect(
        operation(modelId),
      ).rejects.toThrow(
        'Invalid registered model ID.',
      )
    }

    expect(apiClient.get).not.toHaveBeenCalled()

    expect(apiClient.delete).not.toHaveBeenCalled()
  })
})