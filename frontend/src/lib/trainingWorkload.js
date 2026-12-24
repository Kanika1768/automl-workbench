import {
  EXPERIMENT_LIMITS,
  SUPPORTED_MODELS,
  createDefaultOptimizationConfig,
} from './experimentConfig'

import {
  validateOptimizationConfig,
} from './experimentValidation'


// ============================================================
// Training workload estimation
// ============================================================

export function getTrainingWorkload(configuration) {
  const training = configuration?.training

  const selectedModels = Array.isArray(
    training?.selected_models,
  )
    ? training.selected_models
    : []

  const modelCount = selectedModels.length

  const foldCount =
    training?.cross_validation?.n_splits

  const optimization =
    training?.optimization === undefined
      ? createDefaultOptimizationConfig()
      : training.optimization

  const validModels =
    modelCount >= EXPERIMENT_LIMITS.selectedModelsMin &&
    modelCount <= EXPERIMENT_LIMITS.selectedModelsMax &&
    new Set(selectedModels).size === modelCount &&
    selectedModels.every(
      (modelName) =>
        SUPPORTED_MODELS.includes(modelName),
    )

  const validFoldCount =
    Number.isInteger(foldCount) &&
    foldCount >= 2 &&
    foldCount <= 10

  const validOptimization =
    Object.keys(
      validateOptimizationConfig(optimization),
    ).length === 0

  const isValid =
    validModels &&
    validFoldCount &&
    validOptimization

  const optimizationEnabled =
    optimization?.enabled === true

  const strategy =
    !training || !validOptimization
      ? null
      : optimizationEnabled
        ? 'optimized'
        : 'standard'

  const trialsPerModel =
    validOptimization
      ? optimizationEnabled
        ? optimization.n_trials
        : 0
      : null

  const baselineFits =
    validModels && validFoldCount
      ? modelCount * foldCount
      : null

  const additionalTrials =
    isValid
      ? modelCount * trialsPerModel
      : null

  const plannedFits =
    isValid
      ? baselineFits * (1 + trialsPerModel)
      : null

  const searchBudgetSeconds =
    isValid
      ? optimizationEnabled
        ? modelCount * optimization.timeout_seconds
        : 0
      : null

  return {
    isValid,
    strategy,
    optimizationEnabled,
    modelCount,
    foldCount,
    validFoldCount,
    trialsPerModel,
    baselineFits,
    additionalTrials,
    plannedFits,
    searchBudgetSeconds,
  }
}