
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  DEFAULT_HISTOGRAM_BINS,
  DEFAULT_TOP_CATEGORIES,
  MIN_ANALYSIS_OPTION,
  MAX_ANALYSIS_OPTION,
  ANALYSIS_REQUEST_TIMEOUT,
  getDatasetAnalysis,
  getTargetAnalysis,
} from './analysis'


vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}))


const DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174000'

const ANALYSIS_PATH =
  `/datasets/${DATASET_ID}/analysis`

const ANALYSIS = {
  dataset_id: DATASET_ID,
  overview: {
    row_count: 150,
    column_count: 5,
  },
}

const TARGET_ANALYSIS = {
  dataset_id: DATASET_ID,
  target_column: 'target',
  class_count: 3,
  is_classification_candidate: true,
}


describe('Analysis API configuration', () => {
  it('uses ten histogram bins by default', () => {
    expect(DEFAULT_HISTOGRAM_BINS).toBe(10)
  })

  it('uses ten top categories by default', () => {
    expect(DEFAULT_TOP_CATEGORIES).toBe(10)
  })

  it('defines supported analysis option boundaries', () => {
    expect(MIN_ANALYSIS_OPTION).toBe(1)
    expect(MAX_ANALYSIS_OPTION).toBe(50)
  })

  it('allows two minutes for analysis requests', () => {
    expect(ANALYSIS_REQUEST_TIMEOUT).toBe(120_000)
  })
})


describe('Dataset analysis API', () => {
  it('retrieves analysis using default parameters', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: ANALYSIS,
    })

    expect(
      await getDatasetAnalysis(DATASET_ID),
    ).toEqual(ANALYSIS)

    expect(apiClient.get).toHaveBeenCalledWith(
      ANALYSIS_PATH,
      {
        params: {
          bins: 10,
          top_n: 10,
        },
        signal: undefined,
        timeout: 120_000,
      },
    )

    expect(apiClient.get).toHaveBeenCalledTimes(1)
  })

  it('supports custom analysis parameters', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: ANALYSIS,
    })

    await getDatasetAnalysis(DATASET_ID, {
      bins: 20,
      topN: 30,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      ANALYSIS_PATH,
      expect.objectContaining({
        params: {
          bins: 20,
          top_n: 30,
        },
      }),
    )
  })

  it.each([
    [1, 1],
    [50, 50],
    [1, 50],
    [50, 1],
  ])(
    'accepts valid boundaries: bins=%s, topN=%s',
    async (bins, topN) => {
      apiClient.get.mockResolvedValueOnce({
        data: ANALYSIS,
      })

      await getDatasetAnalysis(DATASET_ID, {
        bins,
        topN,
      })

      expect(apiClient.get).toHaveBeenCalledWith(
        ANALYSIS_PATH,
        expect.objectContaining({
          params: {
            bins,
            top_n: topN,
          },
        }),
      )
    },
  )

  it('preserves defaults for unspecified options', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: ANALYSIS,
    })

    await getDatasetAnalysis(DATASET_ID, {
      bins: 25,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      ANALYSIS_PATH,
      expect.objectContaining({
        params: {
          bins: 25,
          top_n: 10,
        },
      }),
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: ANALYSIS,
    })

    const controller = new AbortController()

    await getDatasetAnalysis(DATASET_ID, {
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      ANALYSIS_PATH,
      expect.objectContaining({
        signal: controller.signal,
        timeout: ANALYSIS_REQUEST_TIMEOUT,
      }),
    )
  })

  it('propagates request failures', async () => {
    const error = new Error('Analysis unavailable')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      getDatasetAnalysis(DATASET_ID),
    ).rejects.toBe(error)

    expect(apiClient.get).toHaveBeenCalledTimes(1)
  })
})


describe('Analysis option validation', () => {
  const invalidOptions = [
    -1,
    0,
    51,
    100,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    '10',
    '',
    null,
    true,
    false,
    {},
    [],
  ]

  it.each(invalidOptions)(
    'rejects invalid histogram bins: %s',
    async (bins) => {
      await expect(
        getDatasetAnalysis(DATASET_ID, {
          bins,
        }),
      ).rejects.toThrow(
        'Histogram bins must be an integer between 1 and 50.',
      )

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it.each(invalidOptions)(
    'rejects invalid category counts: %s',
    async (topN) => {
      await expect(
        getDatasetAnalysis(DATASET_ID, {
          topN,
        }),
      ).rejects.toThrow(
        'Top category count must be an integer between 1 and 50.',
      )

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )
})


describe('Target analysis API', () => {
  it('retrieves classification target analysis', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: TARGET_ANALYSIS,
    })

    expect(
      await getTargetAnalysis(
        DATASET_ID,
        'target',
      ),
    ).toEqual(TARGET_ANALYSIS)

    expect(apiClient.get).toHaveBeenCalledWith(
      `${ANALYSIS_PATH}/target`,
      {
        params: {
          target_column: 'target',
        },
        signal: undefined,
        timeout: 120_000,
      },
    )
  })

  it.each([
    'Customer Churn',
    'target_column',
    'target & label',
    'target?class=yes',
    'target#label',
    'target/label',
    ' target ',
    '目标',
  ])(
    'preserves the exact target column name: %s',
    async (targetColumn) => {
      apiClient.get.mockResolvedValueOnce({
        data: TARGET_ANALYSIS,
      })

      await getTargetAnalysis(
        DATASET_ID,
        targetColumn,
      )

      expect(apiClient.get).toHaveBeenCalledWith(
        `${ANALYSIS_PATH}/target`,
        expect.objectContaining({
          params: {
            target_column: targetColumn,
          },
        }),
      )
    },
  )

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: TARGET_ANALYSIS,
    })

    const controller = new AbortController()

    await getTargetAnalysis(
      DATASET_ID,
      'target',
      {
        signal: controller.signal,
      },
    )

    expect(apiClient.get).toHaveBeenCalledWith(
      `${ANALYSIS_PATH}/target`,
      expect.objectContaining({
        signal: controller.signal,
        timeout: ANALYSIS_REQUEST_TIMEOUT,
      }),
    )
  })

  it('propagates target analysis failures', async () => {
    const error = new Error('Target unavailable')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      getTargetAnalysis(DATASET_ID, 'target'),
    ).rejects.toBe(error)

    expect(apiClient.get).toHaveBeenCalledTimes(1)
  })

  it.each([
    '',
    null,
    undefined,
    123,
    true,
    false,
    {},
    [],
  ])(
    'rejects invalid target columns: %s',
    async (targetColumn) => {
      await expect(
        getTargetAnalysis(
          DATASET_ID,
          targetColumn,
        ),
      ).rejects.toThrow(
        'A target column must be selected.',
      )

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )
})


describe('Analysis dataset ID validation', () => {
  it.each([
    null,
    undefined,
    '',
    123,
    {},
    'invalid-id',
    '../models',
    '../../auth/me',
    'https://example.com',
    `${DATASET_ID}/target`,
    `${DATASET_ID}?bins=50`,
    `${DATASET_ID}#fragment`,
  ])(
    'rejects invalid dataset IDs: %s',
    async (datasetId) => {
      await expect(
        getDatasetAnalysis(datasetId),
      ).rejects.toThrow('Invalid dataset ID.')

      await expect(
        getTargetAnalysis(datasetId, 'target'),
      ).rejects.toThrow('Invalid dataset ID.')

      expect(apiClient.get).not.toHaveBeenCalled()
    },
  )

  it('accepts uppercase UUIDs', async () => {
    const id = DATASET_ID.toUpperCase()

    apiClient.get.mockResolvedValueOnce({
      data: ANALYSIS,
    })

    await getDatasetAnalysis(id)

    expect(apiClient.get).toHaveBeenCalledWith(
      `/datasets/${id}/analysis`,
      expect.any(Object),
    )
  })
})
