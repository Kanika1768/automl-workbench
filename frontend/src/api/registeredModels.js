import { apiClient } from './client'


export const DEFAULT_REGISTERED_MODEL_PAGE_SIZE = 20

export const MAX_REGISTERED_MODEL_PAGE_SIZE = 100

export const MAX_REGISTERED_MODEL_OFFSET = 2_147_483_647


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


/**
 * Construct a safe endpoint for a registered model.
 */
function getRegisteredModelPath(modelId) {
  if (
    typeof modelId !== 'string' ||
    !UUID_PATTERN.test(modelId)
  ) {
    throw new TypeError('Invalid registered model ID.')
  }

  return `/models/${modelId}`
}


/**
 * Validate pagination against the backend API contract.
 */
function validatePagination(limit, offset) {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_REGISTERED_MODEL_PAGE_SIZE
  ) {
    throw new RangeError(
      `Registered model page size must be an integer between 1 and ${MAX_REGISTERED_MODEL_PAGE_SIZE}.`,
    )
  }

  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > MAX_REGISTERED_MODEL_OFFSET
  ) {
    throw new RangeError(
      `Registered model offset must be an integer between 0 and ${MAX_REGISTERED_MODEL_OFFSET}.`,
    )
  }
}


/**
 * Retrieve a paginated collection of owned registered models.
 *
 * Optionally restrict the collection to an experiment.
 */
export async function listRegisteredModels({
  experimentId,
  limit = DEFAULT_REGISTERED_MODEL_PAGE_SIZE,
  offset = 0,
  signal,
} = {}) {
  validatePagination(limit, offset)

  const params = {
    limit,
    offset,
  }

  if (experimentId !== undefined) {
    if (
      typeof experimentId !== 'string' ||
      !UUID_PATTERN.test(experimentId)
    ) {
      throw new TypeError('Invalid experiment ID.')
    }

    params.experiment_id = experimentId
  }

  const response = await apiClient.get(
    '/models',
    {
      params,
      signal,
    },
  )

  return response.data
}


/**
 * Retrieve complete metadata for an owned registered model.
 */
export async function getRegisteredModel(
  modelId,
  { signal } = {},
) {
  const response = await apiClient.get(
    getRegisteredModelPath(modelId),
    {
      signal,
    },
  )

  return response.data
}


/**
 * Retrieve a verified fitted pipeline as a binary artifact.
 *
 * Browser download handling belongs to the presentation layer.
 */
export async function downloadRegisteredModel(
  modelId,
  { signal } = {},
) {
  const response = await apiClient.get(
    `${getRegisteredModelPath(modelId)}/download`,
    {
      signal,
      responseType: 'blob',
      headers: {
        Accept: 'application/octet-stream',
      },
    },
  )

  return {
    blob: response.data,
    contentDisposition:
      response.headers?.['content-disposition'] ?? null,
  }
}


/**
 * Delete an owned registered model.
 *
 * The backend preserves the associated training run
 * and experiment version counter.
 */
export async function deleteRegisteredModel(
  modelId,
  { signal } = {},
) {
  await apiClient.delete(
    getRegisteredModelPath(modelId),
    {
      signal,
    },
  )
}