
import {
  EXPERIMENT_LIMITS,
  SUPPORTED_MODELS,
  SUPPORTED_SELECTION_METRICS,
  NUMERICAL_IMPUTATION_OPTIONS,
  CATEGORICAL_IMPUTATION_OPTIONS,
  NUMERICAL_SCALING_OPTIONS,
  HYPERPARAMETER_DEFINITIONS,
} from './experimentConfig'


// ============================================================
// Shared validation helpers
// ============================================================

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


function isRecord(value) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (
      Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null
    )
  )
}


function isNonBlankString(value) {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  )
}


function isValidUuid(value) {
  return (
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  )
}


function stringLength(value) {
  return Array.from(value).length
}


function isNumberInRange(value, min, max) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  )
}


function isIntegerInRange(value, min, max) {
  return (
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  )
}


function isSupportedOption(value, options) {
  return options.some(
    (option) => option.value === value,
  )
}


function validateObject(value, path, allowedKeys, errors) {
  if (!isRecord(value)) {
    errors[path] = 'A valid configuration object is required.'
    return false
  }

  const unexpectedKeys = Object.keys(value).filter(
    (key) => !allowedKeys.includes(key),
  )

  if (unexpectedKeys.length > 0) {
    errors[path] = 'Unsupported configuration fields are present.'
  }

  return true
}


function validateRandomState(value, path, errors) {
  if (
    !isIntegerInRange(
      value,
      EXPERIMENT_LIMITS.randomStateMin,
      EXPERIMENT_LIMITS.randomStateMax,
    )
  ) {
    errors[path] =
      'Random seed must be an integer between 0 and 4294967295.'
  }
}


// ============================================================
// Experiment details
// ============================================================

export function validateExperimentDetails(
  form,
  dataset,
) {
  const errors = {}

  if (!isRecord(form)) {
    return {
      form: 'A valid experiment form is required.',
    }
  }

  if (!isNonBlankString(form.name)) {
    errors.name = 'Experiment name is required.'
  } else if (
    stringLength(form.name.trim()) >
    EXPERIMENT_LIMITS.nameMaxLength
  ) {
    errors.name =
      'Experiment name cannot exceed 150 characters.'
  }

  if (
    form.description !== null &&
    form.description !== undefined
  ) {
    if (typeof form.description !== 'string') {
      errors.description =
        'Description must be a string.'
    } else if (
      stringLength(form.description.trim()) >
      EXPERIMENT_LIMITS.descriptionMaxLength
    ) {
      errors.description =
        'Description cannot exceed 2000 characters.'
    }
  }

  if (!isValidUuid(form.dataset_id)) {
    errors.dataset_id = 'Select a valid dataset.'
  } else if (
    !isRecord(dataset) ||
    typeof dataset.id !== 'string' ||
    dataset.id.toLowerCase() !==
      form.dataset_id.toLowerCase()
  ) {
    errors.dataset_id =
      'The selected dataset metadata is unavailable.'
  }

  return errors
}


// ============================================================
// Feature selection
// ============================================================

export function validateFeatureSelection(
  featureSelection,
  columnNames,
) {
  const errors = {}

  const path =
    'configuration.data_preparation.feature_selection'

  if (
    !validateObject(
      featureSelection,
      path,
      ['target_column', 'excluded_columns'],
      errors,
    )
  ) {
    return errors
  }

  const {
    target_column: targetColumn,
    excluded_columns: excludedColumns,
  } = featureSelection

  if (!isNonBlankString(targetColumn)) {
    errors[`${path}.target_column`] =
      'Select a target column.'
  }

  if (!Array.isArray(excludedColumns)) {
    errors[`${path}.excluded_columns`] =
      'Excluded columns must be an array.'
  } else {
    if (
      Array.from(excludedColumns).some(
        (column) => !isNonBlankString(column),
      )
    ) {
      errors[`${path}.excluded_columns`] =
        'Excluded column names cannot be blank.'
    } else if (
      new Set(excludedColumns).size !==
      excludedColumns.length
    ) {
      errors[`${path}.excluded_columns`] =
        'Excluded columns must be unique.'
    } else if (
      excludedColumns.includes(targetColumn)
    ) {
      errors[`${path}.excluded_columns`] =
        'The target column cannot also be excluded.'
    }
  }

  if (
    !Array.isArray(columnNames) ||
    columnNames.length === 0 ||
    Array.from(columnNames).some(
      (column) => !isNonBlankString(column),
    ) ||
    new Set(columnNames).size !== columnNames.length
  ) {
    errors[path] =
      'Valid dataset column metadata is required.'

    return errors
  }

  if (
    isNonBlankString(targetColumn) &&
    !columnNames.includes(targetColumn)
  ) {
    errors[`${path}.target_column`] =
      'The target column does not exist in the dataset.'
  }

  if (
    Array.isArray(excludedColumns) &&
    !errors[`${path}.excluded_columns`]
  ) {
    if (
      excludedColumns.some(
        (column) => !columnNames.includes(column),
      )
    ) {
      errors[`${path}.excluded_columns`] =
        'One or more excluded columns do not exist.'
    }
  }

  if (
    !errors[`${path}.target_column`] &&
    !errors[`${path}.excluded_columns`]
  ) {
    const excluded = new Set(excludedColumns)

    const remainingFeatures = columnNames.filter(
      (column) =>
        column !== targetColumn &&
        !excluded.has(column),
    )

    if (remainingFeatures.length === 0) {
      errors[`${path}.excluded_columns`] =
        'At least one input feature must remain selected.'
    }
  }

  return errors
}


// ============================================================
// Preprocessing configuration
// ============================================================

export function validatePreprocessingConfig(config) {
  const errors = {}

  const path =
    'configuration.data_preparation.preprocessing'

  if (
    !validateObject(
      config,
      path,
      [
        'numerical_imputation',
        'categorical_imputation',
        'numerical_scaling',
        'categorical_fill_value',
      ],
      errors,
    )
  ) {
    return errors
  }

  if (
    !isSupportedOption(
      config.numerical_imputation,
      NUMERICAL_IMPUTATION_OPTIONS,
    )
  ) {
    errors[`${path}.numerical_imputation`] =
      'Select a supported numerical imputation strategy.'
  }

  if (
    !isSupportedOption(
      config.categorical_imputation,
      CATEGORICAL_IMPUTATION_OPTIONS,
    )
  ) {
    errors[`${path}.categorical_imputation`] =
      'Select a supported categorical imputation strategy.'
  }

  if (
    !isSupportedOption(
      config.numerical_scaling,
      NUMERICAL_SCALING_OPTIONS,
    )
  ) {
    errors[`${path}.numerical_scaling`] =
      'Select a supported numerical scaling strategy.'
  }

  if (
    !isNonBlankString(config.categorical_fill_value)
  ) {
    errors[`${path}.categorical_fill_value`] =
      'Categorical fill value cannot be blank.'
  } else if (
    stringLength(config.categorical_fill_value) >
    EXPERIMENT_LIMITS.categoricalFillMaxLength
  ) {
    errors[`${path}.categorical_fill_value`] =
      'Categorical fill value cannot exceed 100 characters.'
  }

  return errors
}


// ============================================================
// Train-test split
// ============================================================

export function validateSplitConfig(config) {
  const errors = {}

  const path =
    'configuration.data_preparation.split'

  if (
    !validateObject(
      config,
      path,
      ['test_size', 'random_state'],
      errors,
    )
  ) {
    return errors
  }

  if (
    !isNumberInRange(
      config.test_size,
      EXPERIMENT_LIMITS.testSizeMin,
      EXPERIMENT_LIMITS.testSizeMax,
    )
  ) {
    errors[`${path}.test_size`] =
      'Test size must be between 10% and 40%.'
  }

  validateRandomState(
    config.random_state,
    `${path}.random_state`,
    errors,
  )

  return errors
}


// ============================================================
// Model selection
// ============================================================

export function validateSelectedModels(selectedModels) {
  const path =
    'configuration.training.selected_models'

  if (
    !Array.isArray(selectedModels) ||
    selectedModels.length <
      EXPERIMENT_LIMITS.selectedModelsMin ||
    selectedModels.length >
      EXPERIMENT_LIMITS.selectedModelsMax
  ) {
    return {
      [path]: 'Select between one and five models.',
    }
  }

  if (
    Array.from(selectedModels).some(
      (model) => !SUPPORTED_MODELS.includes(model),
    )
  ) {
    return {
      [path]: 'One or more selected models are unsupported.',
    }
  }

  if (
    new Set(selectedModels).size !==
    selectedModels.length
  ) {
    return {
      [path]: 'Selected models must be unique.',
    }
  }

  return {}
}


// ============================================================
// Algorithm-specific hyperparameter validation
// ============================================================

function validateHyperparameterValue(value, definition) {
  if (value === null && definition.nullable) {
    return null
  }

  if (definition.type === 'select') {
    return definition.options.includes(value)
      ? null
      : 'Select a supported option.'
  }

  if (
    definition.type === 'number-or-select' &&
    definition.options.includes(value)
  ) {
    return null
  }

  if (definition.type === 'integer') {
    return isIntegerInRange(
      value,
      definition.min,
      definition.max,
    )
      ? null
      : `Enter an integer between ${definition.min} and ${definition.max}.`
  }

  if (
    definition.type === 'number' ||
    definition.type === 'number-or-select'
  ) {
    return isNumberInRange(
      value,
      definition.min,
      definition.max,
    )
      ? null
      : `Enter a number between ${definition.min} and ${definition.max}.`
  }

  return 'Unsupported hyperparameter definition.'
}


export function validateModelHyperparameters(
  modelName,
  hyperparameters,
) {
  const errors = {}

  const basePath =
    'configuration.training.hyperparameters'

  if (!SUPPORTED_MODELS.includes(modelName)) {
    return {
      [basePath]: 'Unsupported classification model.',
    }
  }

  const path = `${basePath}.${modelName}`

  const definitions =
    HYPERPARAMETER_DEFINITIONS[modelName]

  if (
    !validateObject(
      hyperparameters,
      path,
      Object.keys(definitions),
      errors,
    )
  ) {
    return errors
  }

  for (const [parameter, definition] of Object.entries(
    definitions,
  )) {
    const error = validateHyperparameterValue(
      hyperparameters[parameter],
      definition,
    )

    if (error) {
      errors[`${path}.${parameter}`] = error
    }
  }

  return errors
}


export function validateHyperparameters(hyperparameters) {
  const errors = {}

  const path =
    'configuration.training.hyperparameters'

  if (
    !validateObject(
      hyperparameters,
      path,
      SUPPORTED_MODELS,
      errors,
    )
  ) {
    return errors
  }

  for (const modelName of SUPPORTED_MODELS) {
    Object.assign(
      errors,
      validateModelHyperparameters(
        modelName,
        hyperparameters[modelName],
      ),
    )
  }

  return errors
}


// ============================================================
// Evaluation configuration
// ============================================================

export function validateCrossValidationConfig(config) {
  const errors = {}

  const path =
    'configuration.training.cross_validation'

  if (
    !validateObject(
      config,
      path,
      ['n_splits', 'random_state'],
      errors,
    )
  ) {
    return errors
  }

  if (
    !isIntegerInRange(
      config.n_splits,
      EXPERIMENT_LIMITS.crossValidationMin,
      EXPERIMENT_LIMITS.crossValidationMax,
    )
  ) {
    errors[`${path}.n_splits`] =
      'Cross-validation folds must be an integer between 2 and 10.'
  }

  validateRandomState(
    config.random_state,
    `${path}.random_state`,
    errors,
  )

  return errors
}


export function validateEvaluationConfig(training) {
  const errors = {}

  const path = 'configuration.training'

  if (!isRecord(training)) {
    return {
      [path]: 'A valid training configuration is required.',
    }
  }

  if (
    !SUPPORTED_SELECTION_METRICS.includes(
      training.selection_metric,
    )
  ) {
    errors[`${path}.selection_metric`] =
      'Select a supported model selection metric.'
  }

  validateRandomState(
    training.random_state,
    `${path}.random_state`,
    errors,
  )

  Object.assign(
    errors,
    validateCrossValidationConfig(
      training.cross_validation,
    ),
  )

  return errors
}


// ============================================================
// Complete configuration validation
// ============================================================

export function validateDataPreparationConfig(
  config,
  columnNames,
) {
  const errors = {}

  const path = 'configuration.data_preparation'

  if (
    !validateObject(
      config,
      path,
      [
        'feature_selection',
        'split',
        'preprocessing',
      ],
      errors,
    )
  ) {
    return errors
  }

  return {
    ...errors,
    ...validateFeatureSelection(
      config.feature_selection,
      columnNames,
    ),
    ...validateSplitConfig(config.split),
    ...validatePreprocessingConfig(
      config.preprocessing,
    ),
  }
}


export function validateOptimizationConfig(config) {
  const errors = {}

  const path = 'configuration.training.optimization'

  // Historical configurations may omit optimization.
  if (config === undefined) {
    return errors
  }

  if (
    !validateObject(
      config,
      path,
      [
        'enabled',
        'n_trials',
        'timeout_seconds',
      ],
      errors,
    )
  ) {
    return errors
  }

  if (typeof config.enabled !== 'boolean') {
    errors[`${path}.enabled`] =
      'Optimization must be enabled or disabled.'
  }

  if (
    !isIntegerInRange(
      config.n_trials,
      EXPERIMENT_LIMITS.optimizationTrialsMin,
      EXPERIMENT_LIMITS.optimizationTrialsMax,
    )
  ) {
    errors[`${path}.n_trials`] =
      'Trials per model must be an integer between 1 and 30.'
  }

  if (
    !isIntegerInRange(
      config.timeout_seconds,
      EXPERIMENT_LIMITS.optimizationTimeoutMin,
      EXPERIMENT_LIMITS.optimizationTimeoutMax,
    )
  ) {
    errors[`${path}.timeout_seconds`] =
      'Search timeout must be an integer between 10 and 120 seconds.'
  }

  return errors
}


export function validateTrainingConfig(config) {
  const errors = {}

  const path = 'configuration.training'

  if (
    !validateObject(
      config,
      path,
      [
        'selected_models',
        'selection_metric',
        'random_state',
        'cross_validation',
        'hyperparameters',
        'optimization',
      ],
      errors,
    )
  ) {
    return errors
  }

  return {
    ...errors,
    ...validateSelectedModels(
      config.selected_models,
    ),
    ...validateEvaluationConfig(config),
    ...validateHyperparameters(
      config.hyperparameters,
    ),
    ...validateOptimizationConfig(
      config.optimization,
    ),
  }
}


export function validateExperimentConfig(
  configuration,
  columnNames,
) {
  const errors = {}

  if (
    !validateObject(
      configuration,
      'configuration',
      ['data_preparation', 'training'],
      errors,
    )
  ) {
    return errors
  }

  return {
    ...errors,
    ...validateDataPreparationConfig(
      configuration.data_preparation,
      columnNames,
    ),
    ...validateTrainingConfig(
      configuration.training,
    ),
  }
}


export function validateExperimentForm(form, dataset) {
  const errors = {}

  if (
    !validateObject(
      form,
      'form',
      [
        'dataset_id',
        'name',
        'description',
        'configuration',
      ],
      errors,
    )
  ) {
    return errors
  }

  return {
    ...errors,
    ...validateExperimentDetails(form, dataset),
    ...validateExperimentConfig(
      form.configuration,
      dataset?.column_names,
    ),
  }
}


export function hasValidationErrors(errors) {
  return Object.keys(errors).length > 0
}


// ============================================================
// Validated API payload construction
// ============================================================

export class ExperimentValidationError extends Error {
  constructor(errors) {
    super('Experiment configuration is invalid.')

    this.name = 'ExperimentValidationError'
    this.errors = { ...errors }
  }
}


function normalizeDescription(description) {
  if (
    description === null ||
    description === undefined
  ) {
    return null
  }

  return description.trim() || null
}


function cloneConfiguration(configuration) {
  return JSON.parse(
    JSON.stringify(configuration),
  )
}


export function buildExperimentCreatePayload(
  form,
  dataset,
) {
  const errors = validateExperimentForm(
    form,
    dataset,
  )

  if (hasValidationErrors(errors)) {
    throw new ExperimentValidationError(errors)
  }

  return {
    dataset_id: form.dataset_id,
    name: form.name.trim(),
    description: normalizeDescription(
      form.description,
    ),
    configuration: cloneConfiguration(
      form.configuration,
    ),
  }
}


export function buildExperimentUpdatePayload(
  form,
  dataset,
) {
  const payload = buildExperimentCreatePayload(
    form,
    dataset,
  )

  return {
    name: payload.name,
    description: payload.description,
    configuration: payload.configuration,
  }
}
