
import { apiClient } from './client'

import {
  EXPERIMENT_LIMITS,
} from '../lib/experimentConfig'

export const DEFAULT_TRAINING_RUN_PAGE_SIZE = 20
export const MAX_TRAINING_RUN_PAGE_SIZE = 100
export const MAX_TRAINING_RUN_OFFSET = 2_147_483_647

export const TRAINING_RUN_TIMEOUT = 600_000

export const MAX_TRAINING_SEARCH_BUDGET_SECONDS =
  EXPERIMENT_LIMITS.selectedModelsMax *
  EXPERIMENT_LIMITS.optimizationTimeoutMax

export const MAX_TRAINING_RUN_TIMEOUT =
  TRAINING_RUN_TIMEOUT +
  MAX_TRAINING_SEARCH_BUDGET_SECONDS * 1000

export function getTrainingRunTimeout(
  searchBudgetSeconds = 0,
) {
  if (
    !Number.isInteger(searchBudgetSeconds) ||
    searchBudgetSeconds < 0 ||
    searchBudgetSeconds >
      MAX_TRAINING_SEARCH_BUDGET_SECONDS
  ) {
    throw new RangeError(
      `Training search budget must be an integer between 0 and ${MAX_TRAINING_SEARCH_BUDGET_SECONDS} seconds.`,
    )
  }

  return (
    TRAINING_RUN_TIMEOUT +
    searchBudgetSeconds * 1000
  )
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function getTrainingRunsPath(experimentId) {
  if (
    typeof experimentId !== 'string' ||
    !UUID_PATTERN.test(experimentId)
  ) {
    throw new TypeError('Invalid experiment ID.')
  }

  return `/experiments/${experimentId}/runs`
}

function getTrainingRunPath(experimentId, runId) {
  const runsPath = getTrainingRunsPath(experimentId)

  if (
    typeof runId !== 'string' ||
    !UUID_PATTERN.test(runId)
  ) {
    throw new TypeError('Invalid training run ID.')
  }

  return `${runsPath}/${runId}`
}

function validatePagination(limit, offset) {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_TRAINING_RUN_PAGE_SIZE
  ) {
    throw new RangeError(
      'Training run page size must be an integer between 1 and 100.',
    )
  }

  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > MAX_TRAINING_RUN_OFFSET
  ) {
    throw new RangeError(
      'Training run offset must be an integer between 0 and 2147483647.',
    )
  }
}

/**
 * Execute training using the saved experiment configuration.
 */
export async function executeTrainingRun(
  experimentId,
  {
    signal,
    searchBudgetSeconds = 0,
  } = {},
) {
  const response = await apiClient.post(
    getTrainingRunsPath(experimentId),
    undefined,
    {
      signal,
      timeout: getTrainingRunTimeout(
        searchBudgetSeconds,
      ),
    },
  )

  return response.data
}

/**
 * Retrieve paginated training history for an experiment.
 */
export async function listTrainingRuns(
  experimentId,
  {
    limit = DEFAULT_TRAINING_RUN_PAGE_SIZE,
    offset = 0,
    signal,
  } = {},
) {
  const path = getTrainingRunsPath(experimentId)

  validatePagination(limit, offset)

  const response = await apiClient.get(path, {
    params: {
      limit,
      offset,
    },
    signal,
  })

  return response.data
}

/**
 * Retrieve complete results for a specific training run.
 */
export async function getTrainingRun(
  experimentId,
  runId,
  { signal } = {},
) {
  const response = await apiClient.get(
    getTrainingRunPath(experimentId, runId),
    {
      signal,
    },
  )

  return response.data
}
