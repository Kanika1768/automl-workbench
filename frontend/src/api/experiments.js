
import { apiClient } from './client'


export const DEFAULT_EXPERIMENT_PAGE_SIZE = 20

export const MAX_EXPERIMENT_PAGE_SIZE = 100

export const MAX_EXPERIMENT_OFFSET = 2_147_483_647


const EXPERIMENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


/**
 * Construct a safe endpoint for an individual experiment.
 */
function getExperimentPath(experimentId) {
  if (
    typeof experimentId !== 'string' ||
    !EXPERIMENT_ID_PATTERN.test(experimentId)
  ) {
    throw new TypeError('Invalid experiment ID.')
  }

  return `/experiments/${experimentId}`
}


/**
 * Validate pagination against the backend API contract.
 */
function validatePagination(limit, offset) {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_EXPERIMENT_PAGE_SIZE
  ) {
    throw new RangeError(
      `Experiment page size must be an integer between 1 and ${MAX_EXPERIMENT_PAGE_SIZE}.`,
    )
  }

  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > MAX_EXPERIMENT_OFFSET
  ) {
    throw new RangeError(
      `Experiment offset must be an integer between 0 and ${MAX_EXPERIMENT_OFFSET}.`,
    )
  }
}


/**
 * Create an experiment for an owned dataset.
 */
export async function createExperiment(
  payload,
  { signal } = {},
) {
  const response = await apiClient.post(
    '/experiments',
    payload,
    {
      signal,
    },
  )

  return response.data
}


/**
 * Retrieve a paginated collection of owned experiments.
 */
export async function listExperiments({
  limit = DEFAULT_EXPERIMENT_PAGE_SIZE,
  offset = 0,
  signal,
} = {}) {
  validatePagination(limit, offset)

  const response = await apiClient.get(
    '/experiments',
    {
      params: {
        limit,
        offset,
      },
      signal,
    },
  )

  return response.data
}


/**
 * Retrieve the complete configuration of an experiment.
 */
export async function getExperiment(
  experimentId,
  { signal } = {},
) {
  const response = await apiClient.get(
    getExperimentPath(experimentId),
    {
      signal,
    },
  )

  return response.data
}


/**
 * Partially update an experiment without modifying run history.
 */
export async function updateExperiment(
  experimentId,
  payload,
  { signal } = {},
) {
  const response = await apiClient.patch(
    getExperimentPath(experimentId),
    payload,
    {
      signal,
    },
  )

  return response.data
}


/**
 * Delete an experiment.
 *
 * The backend prevents deletion when active training runs
 * or registered models exist.
 */
export async function deleteExperiment(
  experimentId,
  { signal } = {},
) {
  await apiClient.delete(
    getExperimentPath(experimentId),
    {
      signal,
    },
  )
}
