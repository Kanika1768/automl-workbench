
import { apiClient } from './client'
export const MAX_PREDICTION_BATCH_SIZE = 1_000

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getModelPath(modelId) {
  if (
    typeof modelId !== 'string' ||
    !UUID_PATTERN.test(modelId)
  ) {
    throw new TypeError(
      'Invalid registered model ID.',
    )
  }

  return `/models/${modelId}`
}

function validateFeatureRecord(record) {
  if (
    record === null ||
    typeof record !== 'object' ||
    Array.isArray(record)
  ) {
    throw new TypeError(
      'Prediction features must be an object.',
    )
  }

  const prototype = Object.getPrototypeOf(record)

  if (
    prototype !== Object.prototype &&
    prototype !== null
  ) {
    throw new TypeError(
      'Prediction features must be a plain object.',
    )
  }

  if (Object.keys(record).length === 0) {
    throw new RangeError(
      'At least one prediction feature is required.',
    )
  }

  for (const value of Object.values(record)) {
    if (value === null) {
      continue
    }

    if (
      typeof value === 'string' ||
      typeof value === 'boolean'
    ) {
      continue
    }

    if (
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      continue
    }

    throw new TypeError(
      'Prediction features must contain finite numbers, strings, booleans or null.',
    )
  }
}

export async function getModelInputSchema(
  modelId,
  { signal } = {},
) {
  const modelPath = getModelPath(modelId)

  const response = await apiClient.get(
    `${modelPath}/schema`,
    {
      signal,
    },
  )

  return response.data
}

export async function predictModel(
  modelId,
  features,
  { signal } = {},
) {
  const modelPath = getModelPath(modelId)

  validateFeatureRecord(features)

  const response = await apiClient.post(
    `${modelPath}/predict`,
    {
      features,
    },
    {
      signal,
    },
  )

  return response.data
}

export async function predictModelBatch(
  modelId,
  records,
  { signal } = {},
) {
  const modelPath = getModelPath(modelId)

  if (!Array.isArray(records)) {
    throw new TypeError(
      'Prediction records must be an array.',
    )
  }

  if (
    records.length < 1 ||
    records.length > MAX_PREDICTION_BATCH_SIZE
  ) {
    throw new RangeError(
      `Prediction batches must contain between 1 and ${MAX_PREDICTION_BATCH_SIZE} records.`,
    )
  }

  for (const record of records) {
    validateFeatureRecord(record)
  }

  const response = await apiClient.post(
    `${modelPath}/predict/batch`,
    {
      records,
    },
    {
      signal,
    },
  )

  return response.data
}
