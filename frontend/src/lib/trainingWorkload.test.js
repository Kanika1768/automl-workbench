import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  createDefaultTrainingConfig,
} from './experimentConfig'

import {
  getTrainingWorkload,
} from './trainingWorkload'


// ============================================================
// Test fixtures
// ============================================================

function makeConfiguration() {
  return {
    training: createDefaultTrainingConfig(),
  }
}


// ============================================================
// Training workload estimation
// ============================================================

describe('getTrainingWorkload', () => {
  it('calculates the default standard training workload', () => {
    const configuration = makeConfiguration()

    expect(
      getTrainingWorkload(configuration),
    ).toEqual({
      isValid: true,
      strategy: 'standard',
      optimizationEnabled: false,
      modelCount: 5,
      foldCount: 5,
      validFoldCount: true,
      trialsPerModel: 0,
      baselineFits: 25,
      additionalTrials: 0,
      plannedFits: 25,
      searchBudgetSeconds: 0,
    })
  })

  it('includes baseline evaluation and additional optimization trials', () => {
    const configuration = makeConfiguration()

    configuration.training.optimization.enabled =
      true

    expect(
      getTrainingWorkload(configuration),
    ).toMatchObject({
      isValid: true,
      strategy: 'optimized',
      optimizationEnabled: true,
      baselineFits: 25,
      trialsPerModel: 15,
      additionalTrials: 75,
      plannedFits: 400,
      searchBudgetSeconds: 300,
    })
  })

  it('calculates the workload for a subset of algorithms', () => {
    const configuration = makeConfiguration()

    configuration.training.selected_models = [
      'logistic_regression',
      'random_forest',
    ]

    configuration.training.cross_validation.n_splits =
      3

    configuration.training.optimization = {
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    }

    expect(
      getTrainingWorkload(configuration),
    ).toMatchObject({
      isValid: true,
      modelCount: 2,
      foldCount: 3,
      baselineFits: 6,
      additionalTrials: 24,
      plannedFits: 78,
      searchBudgetSeconds: 180,
    })
  })

  it('calculates the maximum supported workload', () => {
    const configuration = makeConfiguration()

    configuration.training.cross_validation.n_splits =
      10

    configuration.training.optimization = {
      enabled: true,
      n_trials: 30,
      timeout_seconds: 120,
    }

    expect(
      getTrainingWorkload(configuration),
    ).toMatchObject({
      isValid: true,
      baselineFits: 50,
      additionalTrials: 150,
      plannedFits: 1550,
      searchBudgetSeconds: 600,
    })
  })

  it('supports historical standard configurations', () => {
    const configuration = makeConfiguration()

    delete configuration.training.optimization

    expect(
      getTrainingWorkload(configuration),
    ).toMatchObject({
      isValid: true,
      strategy: 'standard',
      plannedFits: 25,
      additionalTrials: 0,
      searchBudgetSeconds: 0,
    })

    expect(
      configuration.training.optimization,
    ).toBeUndefined()
  })

  it.each([
    [[]],
    [['unsupported_model']],
    [['logistic_regression', 'logistic_regression']],
  ])(
    'rejects invalid algorithm selections %j',
    (selectedModels) => {
      const configuration = makeConfiguration()

      configuration.training.selected_models =
        selectedModels

      expect(
        getTrainingWorkload(configuration),
      ).toMatchObject({
        isValid: false,
        baselineFits: null,
        plannedFits: null,
        additionalTrials: null,
        searchBudgetSeconds: null,
      })
    },
  )

  it.each([1, 11, 2.5, '5'])(
    'rejects invalid fold count %j',
    (foldCount) => {
      const configuration = makeConfiguration()

      configuration.training.cross_validation.n_splits =
        foldCount

      expect(
        getTrainingWorkload(configuration),
      ).toMatchObject({
        isValid: false,
        validFoldCount: false,
        plannedFits: null,
      })
    },
  )

  it.each([
    [null],
    [{
      enabled: true,
      n_trials: 31,
      timeout_seconds: 60,
    }],
    [{
      enabled: false,
      n_trials: 15,
      timeout_seconds: 121,
    }],
    [{
      enabled: 'true',
      n_trials: 15,
      timeout_seconds: 60,
    }],
  ])(
    'rejects invalid optimization settings %j',
    (optimization) => {
      const configuration = makeConfiguration()

      configuration.training.optimization =
        optimization

      expect(
        getTrainingWorkload(configuration),
      ).toMatchObject({
        isValid: false,
        strategy: null,
        plannedFits: null,
        additionalTrials: null,
        searchBudgetSeconds: null,
      })
    },
  )

  it('handles missing training configuration safely', () => {
    expect(
      getTrainingWorkload(null),
    ).toMatchObject({
      isValid: false,
      strategy: null,
      modelCount: 0,
      plannedFits: null,
    })
  })

  it('does not mutate the saved configuration', () => {
    const configuration = makeConfiguration()

    configuration.training.optimization.enabled =
      true

    const original = structuredClone(configuration)

    getTrainingWorkload(configuration)

    expect(configuration).toEqual(original)
  })
})