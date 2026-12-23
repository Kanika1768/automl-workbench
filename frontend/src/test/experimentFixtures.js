
import {
  createDefaultExperimentConfig,
} from '../lib/experimentConfig'

import {
  DATASET_ID,
} from './datasetFixtures'


export const EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174001'

export const SECOND_EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174002'

export const THIRD_EXPERIMENT_ID =
  '123e4567-e89b-12d3-a456-426614174003'


export function makeExperimentConfiguration(
  targetColumn = 'churn',
) {
  return createDefaultExperimentConfig(
    targetColumn,
  )
}


export function makeExperiment(overrides = {}) {
  return {
    id: EXPERIMENT_ID,

    dataset_id: DATASET_ID,

    name: 'Customer churn classification',

    description:
      'Compare classification models for customer churn.',

    configuration:
      makeExperimentConfiguration(),

    created_at: '2026-12-23T10:00:00Z',

    updated_at: '2026-12-23T10:00:00Z',

    ...overrides,
  }
}


export function makeExperimentList(
  experiments = [makeExperiment()],
  overrides = {},
) {
  return {
    experiments,

    total: experiments.length,

    limit: 20,

    offset: 0,

    ...overrides,
  }
}


export function makeExperimentCreateRequest(
  overrides = {},
) {
  return {
    dataset_id: DATASET_ID,

    name: 'Customer churn classification',

    description:
      'Compare classification models for customer churn.',

    configuration:
      makeExperimentConfiguration(),

    ...overrides,
  }
}


export function makeExperimentUpdateRequest(
  overrides = {},
) {
  return {
    name: 'Updated churn experiment',

    description:
      'Updated classification configuration.',

    configuration:
      makeExperimentConfiguration(),

    ...overrides,
  }
}
