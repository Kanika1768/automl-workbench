
/**
 * Centralized metadata and configuration factories for
 * classification experiments.
 *
 * Keep these definitions synchronized with:
 *
 * backend/app/schemas/experiment.py
 * backend/app/schemas/preprocessing.py
 * backend/app/schemas/training.py
 */


// ============================================================
// Configuration limits
// ============================================================

export const EXPERIMENT_LIMITS = Object.freeze({
  nameMaxLength: 150,
  descriptionMaxLength: 2000,
  categoricalFillMaxLength: 100,
  testSizeMin: 0.1,
  testSizeMax: 0.4,
  randomStateMin: 0,
  randomStateMax: 4_294_967_295,
  crossValidationMin: 2,
  crossValidationMax: 10,
  selectedModelsMin: 1,
  selectedModelsMax: 5,
  optimizationTrialsMin: 1,
  optimizationTrialsMax: 30,
  optimizationTimeoutMin: 10,
  optimizationTimeoutMax: 120,
})


// ============================================================
// Supported classification algorithms
// ============================================================

export const MODEL_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'logistic_regression',
    label: 'Logistic Regression',
    description:
      'A linear classification model with regularization.',
  }),
  Object.freeze({
    value: 'knn',
    label: 'K-Nearest Neighbors',
    description:
      'Classifies observations using nearby training samples.',
  }),
  Object.freeze({
    value: 'decision_tree',
    label: 'Decision Tree',
    description:
      'Learns hierarchical decision rules from input features.',
  }),
  Object.freeze({
    value: 'random_forest',
    label: 'Random Forest',
    description:
      'Combines multiple decision trees to improve generalization.',
  }),
  Object.freeze({
    value: 'svm',
    label: 'Support Vector Machine',
    description:
      'Learns maximum-margin classification boundaries.',
  }),
])


export const SUPPORTED_MODELS = Object.freeze(
  MODEL_OPTIONS.map((model) => model.value),
)


// ============================================================
// Model selection metrics
// ============================================================

export const SELECTION_METRIC_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'accuracy',
    label: 'Accuracy',
    description:
      'Proportion of correctly classified observations.',
  }),
  Object.freeze({
    value: 'precision_macro',
    label: 'Macro Precision',
    description:
      'Unweighted mean of class-specific precision scores.',
  }),
  Object.freeze({
    value: 'recall_macro',
    label: 'Macro Recall',
    description:
      'Unweighted mean of class-specific recall scores.',
  }),
  Object.freeze({
    value: 'f1_macro',
    label: 'Macro F1',
    description:
      'Unweighted mean of class-specific F1 scores.',
  }),
  Object.freeze({
    value: 'f1_weighted',
    label: 'Weighted F1',
    description:
      'Mean F1 score weighted by class support.',
  }),
  Object.freeze({
    value: 'balanced_accuracy',
    label: 'Balanced Accuracy',
    description:
      'Average recall across classes.',
  }),
])


export const SUPPORTED_SELECTION_METRICS = Object.freeze(
  SELECTION_METRIC_OPTIONS.map(
    (metric) => metric.value,
  ),
)


// ============================================================
// Preprocessing options
// ============================================================

export const NUMERICAL_IMPUTATION_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'mean',
    label: 'Mean',
  }),
  Object.freeze({
    value: 'median',
    label: 'Median',
  }),
])


export const CATEGORICAL_IMPUTATION_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'most_frequent',
    label: 'Most frequent',
  }),
  Object.freeze({
    value: 'constant',
    label: 'Constant value',
  }),
])


export const NUMERICAL_SCALING_OPTIONS = Object.freeze([
  Object.freeze({
    value: 'standard',
    label: 'Standard scaling',
  }),
  Object.freeze({
    value: 'minmax',
    label: 'Min-max scaling',
  }),
  Object.freeze({
    value: 'robust',
    label: 'Robust scaling',
  }),
  Object.freeze({
    value: 'none',
    label: 'No scaling',
  }),
])


// ============================================================
// Hyperparameter metadata
// ============================================================

function freezeDefinitions(definitions) {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(definitions).map(
        ([name, definition]) => [
          name,
          Object.freeze({
            ...definition,
            ...(definition.options
              ? {
                  options: Object.freeze([
                    ...definition.options,
                  ]),
                }
              : {}),
          }),
        ],
      ),
    ),
  )
}


const REGULARIZATION_DEFINITION = {
  label: 'Regularization strength (C)',
  type: 'number',
  min: 0.0001,
  max: 1000,
  defaultValue: 1,
}


const CLASS_WEIGHT_DEFINITION = {
  label: 'Class weight',
  type: 'select',
  options: [null, 'balanced'],
  defaultValue: null,
}


const TREE_CRITERION_DEFINITION = {
  label: 'Split criterion',
  type: 'select',
  options: ['gini', 'entropy', 'log_loss'],
  defaultValue: 'gini',
}


const TREE_DEPTH_DEFINITION = {
  label: 'Maximum depth',
  type: 'integer',
  nullable: true,
  min: 1,
  max: 100,
  defaultValue: null,
}


const MINIMUM_SPLIT_DEFINITION = {
  label: 'Minimum samples to split',
  type: 'integer',
  min: 2,
  max: 100,
  defaultValue: 2,
}


const MINIMUM_LEAF_DEFINITION = {
  label: 'Minimum samples per leaf',
  type: 'integer',
  min: 1,
  max: 100,
  defaultValue: 1,
}


export const HYPERPARAMETER_DEFINITIONS = Object.freeze({
  logistic_regression: freezeDefinitions({
    C: REGULARIZATION_DEFINITION,

    max_iter: {
      label: 'Maximum iterations',
      type: 'integer',
      min: 100,
      max: 5000,
      defaultValue: 1000,
    },

    class_weight: CLASS_WEIGHT_DEFINITION,
  }),

  knn: freezeDefinitions({
    n_neighbors: {
      label: 'Number of neighbors',
      type: 'integer',
      min: 1,
      max: 100,
      defaultValue: 5,
    },

    weights: {
      label: 'Neighbor weights',
      type: 'select',
      options: ['uniform', 'distance'],
      defaultValue: 'uniform',
    },

    p: {
      label: 'Minkowski distance parameter',
      type: 'integer',
      min: 1,
      max: 2,
      defaultValue: 2,
    },
  }),

  decision_tree: freezeDefinitions({
    criterion: TREE_CRITERION_DEFINITION,
    max_depth: TREE_DEPTH_DEFINITION,
    min_samples_split: MINIMUM_SPLIT_DEFINITION,
    min_samples_leaf: MINIMUM_LEAF_DEFINITION,
    class_weight: CLASS_WEIGHT_DEFINITION,
  }),

  random_forest: freezeDefinitions({
    n_estimators: {
      label: 'Number of estimators',
      type: 'integer',
      min: 10,
      max: 500,
      defaultValue: 100,
    },

    criterion: TREE_CRITERION_DEFINITION,
    max_depth: TREE_DEPTH_DEFINITION,
    min_samples_split: MINIMUM_SPLIT_DEFINITION,
    min_samples_leaf: MINIMUM_LEAF_DEFINITION,
    class_weight: CLASS_WEIGHT_DEFINITION,
  }),

  svm: freezeDefinitions({
    C: REGULARIZATION_DEFINITION,

    kernel: {
      label: 'Kernel',
      type: 'select',
      options: ['linear', 'rbf', 'poly', 'sigmoid'],
      defaultValue: 'rbf',
    },

    gamma: {
      label: 'Kernel coefficient (gamma)',
      type: 'number-or-select',
      options: ['scale', 'auto'],
      min: 0.000001,
      max: 1000,
      defaultValue: 'scale',
    },

    degree: {
      label: 'Polynomial degree',
      type: 'integer',
      min: 2,
      max: 5,
      defaultValue: 3,
    },

    class_weight: CLASS_WEIGHT_DEFINITION,
  }),
})


// ============================================================
// Default configuration factories
// ============================================================

/**
 * Return an independent default hyperparameter object
 * for a supported classification algorithm.
 */
export function createDefaultModelHyperparameters(modelName) {
  if (!SUPPORTED_MODELS.includes(modelName)) {
    throw new TypeError(
      'Unsupported classification model.',
    )
  }

  const definitions =
    HYPERPARAMETER_DEFINITIONS[modelName]

  return Object.fromEntries(
    Object.entries(definitions).map(
      ([name, definition]) => [
        name,
        definition.defaultValue,
      ],
    ),
  )
}


/**
 * Construct default hyperparameters for all supported models.
 */
export function createDefaultHyperparameters() {
  return Object.fromEntries(
    SUPPORTED_MODELS.map((modelName) => [
      modelName,
      createDefaultModelHyperparameters(modelName),
    ]),
  )
}


/**
 * Construct a fresh feature selection configuration.
 *
 * An empty target is an initial form state, not a valid
 * backend configuration.
 */
export function createDefaultFeatureSelection(
  targetColumn = '',
) {
  return {
    target_column: targetColumn,
    excluded_columns: [],
  }
}


/**
 * Construct the backend's default preprocessing configuration.
 */
export function createDefaultPreprocessingConfig() {
  return {
    numerical_imputation: 'median',
    categorical_imputation: 'most_frequent',
    numerical_scaling: 'standard',
    categorical_fill_value: '__MISSING__',
  }
}


/**
 * Construct the default reproducible train-test split.
 */
export function createDefaultSplitConfig() {
  return {
    test_size: 0.2,
    random_state: 42,
  }
}


/**
 * Construct the default data preparation configuration.
 */
export function createDefaultDataPreparationConfig(
  targetColumn = '',
) {
  return {
    feature_selection:
      createDefaultFeatureSelection(targetColumn),

    split: createDefaultSplitConfig(),

    preprocessing:
      createDefaultPreprocessingConfig(),
  }
}


/**
 * Construct the default stratified cross-validation settings.
 */
export function createDefaultCrossValidationConfig() {
  return {
    n_splits: 5,
    random_state: 42,
  }
}


/**
 * Construct the default hyperparameter optimization settings.
 */
export function createDefaultOptimizationConfig() {
  return {
    enabled: false,
    n_trials: 15,
    timeout_seconds: 60,
  }
}


/**
 * Construct the default automated training configuration.
 */
export function createDefaultTrainingConfig() {
  return {
    selected_models: [...SUPPORTED_MODELS],

    selection_metric: 'f1_macro',

    random_state: 42,

    cross_validation:
      createDefaultCrossValidationConfig(),

    hyperparameters:
      createDefaultHyperparameters(),

    optimization:
      createDefaultOptimizationConfig(),
  }
}


/**
 * Construct a complete independent experiment configuration.
 */
export function createDefaultExperimentConfig(
  targetColumn = '',
) {
  return {
    data_preparation:
      createDefaultDataPreparationConfig(targetColumn),

    training:
      createDefaultTrainingConfig(),
  }
}


/**
 * Construct an initial experiment creation form.
 */
export function createDefaultExperimentForm({
  datasetId = '',
  targetColumn = '',
} = {}) {
  return {
    dataset_id: datasetId,
    name: '',
    description: '',
    configuration:
      createDefaultExperimentConfig(targetColumn),
  }
}


// ============================================================
// Metadata lookup helpers
// ============================================================

export function getModelLabel(modelName) {
  return MODEL_OPTIONS.find(
    (model) => model.value === modelName,
  )?.label ?? 'Unknown model'
}


export function getSelectionMetricLabel(metricName) {
  return SELECTION_METRIC_OPTIONS.find(
    (metric) => metric.value === metricName,
  )?.label ?? 'Unknown metric'
}
