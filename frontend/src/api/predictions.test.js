
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  MAX_PREDICTION_BATCH_SIZE,
  getModelInputSchema,
  predictModel,
  predictModelBatch,
} from './predictions'

vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const MODEL_PATH = `/models/${MODEL_ID}`

const FEATURES = {
  age: 25,
  income: 45000.5,
  region: 'Urban',
  active: false,
  experience: null,
}

const INPUT_SCHEMA = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  features: [
    {
      name: 'age',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
    {
      name: 'income',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
    {
      name: 'region',
      feature_type: 'categorical',
      required: true,
      nullable: true,
    },
    {
      name: 'active',
      feature_type: 'boolean',
      required: true,
      nullable: true,
    },
    {
      name: 'experience',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
  ],
  feature_schema: {
    feature_columns: [
      'age',
      'income',
      'region',
      'active',
      'experience',
    ],
    numerical_columns: [
      'age',
      'income',
      'experience',
    ],
    categorical_columns: ['region'],
    boolean_columns: ['active'],
  },
  target_column: 'churn',
  excluded_columns: [],
  class_labels: [0, 1],
  supports_probabilities: true,
  max_batch_size: 1000,
}

const SINGLE_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.012,
  result: {
    prediction: 0,
    probabilities: [
      {
        label: 0,
        probability: 0.85,
      },
      {
        label: 1,
        probability: 0.15,
      },
    ],
  },
}

const BATCH_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.025,
  prediction_count: 2,
  predictions: [
    {
      prediction: 0,
      probabilities: [
        {
          label: 0,
          probability: 0.85,
        },
        {
          label: 1,
          probability: 0.15,
        },
      ],
    },
    {
      prediction: 1,
      probabilities: [
        {
          label: 0,
          probability: 0.2,
        },
        {
          label: 1,
          probability: 0.8,
        },
      ],
    },
  ],
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('getModelInputSchema', () => {
  it('retrieves the input schema for a registered model', async () => {
    apiClient.get.mockResolvedValue({
      data: INPUT_SCHEMA,
    })

    const result = await getModelInputSchema(
      MODEL_ID,
    )

    expect(apiClient.get).toHaveBeenCalledOnce()

    expect(apiClient.get).toHaveBeenCalledWith(
      `${MODEL_PATH}/schema`,
      {
        signal: undefined,
      },
    )

    expect(result).toEqual(INPUT_SCHEMA)
  })

  it('forwards the request cancellation signal', async () => {
    const controller = new AbortController()

    apiClient.get.mockResolvedValue({
      data: INPUT_SCHEMA,
    })

    await getModelInputSchema(MODEL_ID, {
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      `${MODEL_PATH}/schema`,
      {
        signal: controller.signal,
      },
    )
  })

  it('propagates API errors without replacing them', async () => {
    const error = new Error(
      'Registered model not found.',
    )

    apiClient.get.mockRejectedValue(error)

    await expect(
      getModelInputSchema(MODEL_ID),
    ).rejects.toBe(error)
  })
})

describe('predictModel', () => {
  it('submits a single prediction with the expected payload', async () => {
    apiClient.post.mockResolvedValue({
      data: SINGLE_RESPONSE,
    })

    const result = await predictModel(
      MODEL_ID,
      FEATURES,
    )

    expect(apiClient.post).toHaveBeenCalledOnce()

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict`,
      {
        features: FEATURES,
      },
      {
        signal: undefined,
      },
    )

    expect(result).toEqual(SINGLE_RESPONSE)
  })

  it('preserves zero, false, empty strings and null values', async () => {
    const features = {
      numerical_zero: 0,
      boolean_false: false,
      categorical_empty: '',
      missing_value: null,
      categorical_number: '001',
    }

    apiClient.post.mockResolvedValue({
      data: SINGLE_RESPONSE,
    })

    await predictModel(MODEL_ID, features)

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict`,
      {
        features,
      },
      {
        signal: undefined,
      },
    )
  })

  it('preserves feature names containing spaces and punctuation', async () => {
    const features = {
      'sepal length (cm)': 5.1,
      'petal width (cm)': 0.2,
    }

    apiClient.post.mockResolvedValue({
      data: SINGLE_RESPONSE,
    })

    await predictModel(MODEL_ID, features)

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict`,
      {
        features,
      },
      {
        signal: undefined,
      },
    )
  })

  it('accepts a feature record with a null prototype', async () => {
    const features = Object.assign(
      Object.create(null),
      FEATURES,
    )

    apiClient.post.mockResolvedValue({
      data: SINGLE_RESPONSE,
    })

    await predictModel(MODEL_ID, features)

    expect(apiClient.post).toHaveBeenCalledOnce()
  })

  it('forwards the request cancellation signal', async () => {
    const controller = new AbortController()

    apiClient.post.mockResolvedValue({
      data: SINGLE_RESPONSE,
    })

    await predictModel(MODEL_ID, FEATURES, {
      signal: controller.signal,
    })

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict`,
      {
        features: FEATURES,
      },
      {
        signal: controller.signal,
      },
    )
  })

  it('returns predictions without probabilities unchanged', async () => {
    const response = {
      ...SINGLE_RESPONSE,
      model_name: 'svm',
      result: {
        prediction: 1,
        probabilities: null,
      },
    }

    apiClient.post.mockResolvedValue({
      data: response,
    })

    const result = await predictModel(
      MODEL_ID,
      FEATURES,
    )

    expect(result).toEqual(response)
    expect(result.result.probabilities).toBeNull()
  })

  it('propagates API errors without retrying prediction', async () => {
    const error = new Error(
      'Prediction operation could not be completed.',
    )

    apiClient.post.mockRejectedValue(error)

    await expect(
      predictModel(MODEL_ID, FEATURES),
    ).rejects.toBe(error)

    expect(apiClient.post).toHaveBeenCalledOnce()
  })
})

describe('prediction feature validation', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['array', []],
    ['string', 'invalid'],
    ['number', 25],
    ['boolean', true],
    ['Date instance', new Date(0)],
    ['Map instance', new Map()],
  ])('rejects a %s feature record', async (_, record) => {
    await expect(
      predictModel(MODEL_ID, record),
    ).rejects.toThrow(TypeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('rejects an empty feature record', async () => {
    await expect(
      predictModel(MODEL_ID, {}),
    ).rejects.toThrow(RangeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it.each([
    ['NaN', NaN],
    ['positive infinity', Infinity],
    ['negative infinity', -Infinity],
    ['undefined', undefined],
    ['nested object', { value: 1 }],
    ['nested array', [1, 2]],
    ['bigint', 1n],
    ['symbol', Symbol('value')],
    ['function', () => 1],
  ])('rejects a feature containing %s', async (_, value) => {
    await expect(
      predictModel(MODEL_ID, {
        feature: value,
      }),
    ).rejects.toThrow(TypeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })
})

describe('predictModelBatch', () => {
  it('submits multiple records in their original order', async () => {
    const records = [
      FEATURES,
      {
        ...FEATURES,
        age: 45,
        active: true,
      },
    ]

    apiClient.post.mockResolvedValue({
      data: BATCH_RESPONSE,
    })

    const result = await predictModelBatch(
      MODEL_ID,
      records,
    )

    expect(apiClient.post).toHaveBeenCalledOnce()

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict/batch`,
      {
        records,
      },
      {
        signal: undefined,
      },
    )

    expect(result).toEqual(BATCH_RESPONSE)
  })

  it('accepts a batch containing one record', async () => {
    apiClient.post.mockResolvedValue({
      data: {
        ...BATCH_RESPONSE,
        prediction_count: 1,
        predictions: [
          BATCH_RESPONSE.predictions[0],
        ],
      },
    })

    const result = await predictModelBatch(
      MODEL_ID,
      [FEATURES],
    )

    expect(result.prediction_count).toBe(1)
    expect(apiClient.post).toHaveBeenCalledOnce()
  })

  it('accepts the maximum supported batch size', async () => {
    const records = Array.from(
      {
        length: MAX_PREDICTION_BATCH_SIZE,
      },
      () => ({ ...FEATURES }),
    )

    apiClient.post.mockResolvedValue({
      data: {
        ...BATCH_RESPONSE,
        prediction_count: MAX_PREDICTION_BATCH_SIZE,
        predictions: records.map(
          () => BATCH_RESPONSE.predictions[0],
        ),
      },
    })

    const result = await predictModelBatch(
      MODEL_ID,
      records,
    )

    expect(result.prediction_count).toBe(1000)

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict/batch`,
      {
        records,
      },
      {
        signal: undefined,
      },
    )
  })

  it('rejects an empty batch', async () => {
    await expect(
      predictModelBatch(MODEL_ID, []),
    ).rejects.toThrow(RangeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('rejects batches exceeding the maximum size', async () => {
    const records = Array.from(
      {
        length: MAX_PREDICTION_BATCH_SIZE + 1,
      },
      () => ({ ...FEATURES }),
    )

    await expect(
      predictModelBatch(MODEL_ID, records),
    ).rejects.toThrow(RangeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['object', FEATURES],
    ['string', 'invalid'],
  ])('rejects %s instead of a records array', async (_, records) => {
    await expect(
      predictModelBatch(MODEL_ID, records),
    ).rejects.toThrow(TypeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('rejects the entire batch when any record is invalid', async () => {
    const records = [
      FEATURES,
      {
        age: Infinity,
      },
    ]

    await expect(
      predictModelBatch(MODEL_ID, records),
    ).rejects.toThrow(TypeError)

    expect(apiClient.post).not.toHaveBeenCalled()
  })

  it('forwards the request cancellation signal', async () => {
    const controller = new AbortController()

    const records = [
      FEATURES,
      {
        ...FEATURES,
        age: 45,
      },
    ]

    apiClient.post.mockResolvedValue({
      data: BATCH_RESPONSE,
    })

    await predictModelBatch(MODEL_ID, records, {
      signal: controller.signal,
    })

    expect(apiClient.post).toHaveBeenCalledWith(
      `${MODEL_PATH}/predict/batch`,
      {
        records,
      },
      {
        signal: controller.signal,
      },
    )
  })

  it('propagates batch prediction API errors', async () => {
    const error = new Error(
      'Registered model artifact is unavailable.',
    )

    apiClient.post.mockRejectedValue(error)

    await expect(
      predictModelBatch(MODEL_ID, [FEATURES]),
    ).rejects.toBe(error)

    expect(apiClient.post).toHaveBeenCalledOnce()
  })
})

describe('registered model ID validation', () => {
  it.each([
    undefined,
    null,
    '',
    'invalid-id',
    123,
    '../models',
    `${MODEL_ID}/predict`,
  ])('rejects invalid model ID %s for every endpoint', async (modelId) => {
    await expect(
      getModelInputSchema(modelId),
    ).rejects.toThrow(TypeError)

    await expect(
      predictModel(modelId, FEATURES),
    ).rejects.toThrow(TypeError)

    await expect(
      predictModelBatch(modelId, [FEATURES]),
    ).rejects.toThrow(TypeError)

    expect(apiClient.get).not.toHaveBeenCalled()
    expect(apiClient.post).not.toHaveBeenCalled()
  })
})
