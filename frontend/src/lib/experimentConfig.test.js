
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  EXPERIMENT_LIMITS,
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  SELECTION_METRIC_OPTIONS,
  SUPPORTED_SELECTION_METRICS,
  NUMERICAL_IMPUTATION_OPTIONS,
  CATEGORICAL_IMPUTATION_OPTIONS,
  NUMERICAL_SCALING_OPTIONS,
  HYPERPARAMETER_DEFINITIONS,
  createDefaultModelHyperparameters,
  createDefaultHyperparameters,
  createDefaultFeatureSelection,
  createDefaultPreprocessingConfig,
  createDefaultSplitConfig,
  createDefaultDataPreparationConfig,
  createDefaultCrossValidationConfig,
  createDefaultTrainingConfig,
  createDefaultExperimentConfig,
  createDefaultExperimentForm,
  getModelLabel,
  getSelectionMetricLabel,
} from './experimentConfig'


// ============================================================
// Backend contract fixtures
// ============================================================

const EXPECTED_MODELS = [
  'logistic_regression',
  'knn',
  'decision_tree',
  'random_forest',
  'svm',
]

const EXPECTED_METRICS = [
  'accuracy',
  'precision_macro',
  'recall_macro',
  'f1_macro',
  'f1_weighted',
  'balanced_accuracy',
]

const EXPECTED_HYPERPARAMETERS = {
  logistic_regression: {
    C: 1,
    max_iter: 1000,
    class_weight: null,
  },

  knn: {
    n_neighbors: 5,
    weights: 'uniform',
    p: 2,
  },

  decision_tree: {
    criterion: 'gini',
    max_depth: null,
    min_samples_split: 2,
    min_samples_leaf: 1,
    class_weight: null,
  },

  random_forest: {
    n_estimators: 100,
    criterion: 'gini',
    max_depth: null,
    min_samples_split: 2,
    min_samples_leaf: 1,
    class_weight: null,
  },

  svm: {
    C: 1,
    kernel: 'rbf',
    gamma: 'scale',
    degree: 3,
    class_weight: null,
  },
}


// ============================================================
// Configuration limits
// ============================================================

describe('Experiment configuration limits', () => {
  it('matches the backend configuration constraints', () => {
    expect(EXPERIMENT_LIMITS).toEqual({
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
  })

  it('protects configuration limits from mutation', () => {
    expect(
      Object.isFrozen(EXPERIMENT_LIMITS),
    ).toBe(true)
  })
})


// ============================================================
// Model metadata
// ============================================================

describe('Classification model metadata', () => {
  it('supports exactly the five backend algorithms', () => {
    expect(SUPPORTED_MODELS).toEqual(
      EXPECTED_MODELS,
    )
  })

  it('contains unique model identifiers', () => {
    expect(
      new Set(SUPPORTED_MODELS).size,
    ).toBe(SUPPORTED_MODELS.length)
  })

  it('provides metadata for every supported model', () => {
    expect(
      MODEL_OPTIONS.map((model) => model.value),
    ).toEqual(EXPECTED_MODELS)
  })

  it.each(EXPECTED_MODELS)(
    'provides a label and description for %s',
    (modelName) => {
      const model = MODEL_OPTIONS.find(
        (option) => option.value === modelName,
      )

      expect(model.label.trim()).not.toBe('')
      expect(model.description.trim()).not.toBe('')
    },
  )

  it('protects model metadata from mutation', () => {
    expect(Object.isFrozen(MODEL_OPTIONS)).toBe(true)

    expect(
      Object.isFrozen(SUPPORTED_MODELS),
    ).toBe(true)

    for (const model of MODEL_OPTIONS) {
      expect(Object.isFrozen(model)).toBe(true)
    }
  })
})


// ============================================================
// Selection metric metadata
// ============================================================

describe('Model selection metric metadata', () => {
  it('supports exactly the six backend metrics', () => {
    expect(
      SUPPORTED_SELECTION_METRICS,
    ).toEqual(EXPECTED_METRICS)
  })

  it('contains unique metric identifiers', () => {
    expect(
      new Set(SUPPORTED_SELECTION_METRICS).size,
    ).toBe(EXPECTED_METRICS.length)
  })

  it.each(EXPECTED_METRICS)(
    'provides metadata for %s',
    (metricName) => {
      const metric = SELECTION_METRIC_OPTIONS.find(
        (option) => option.value === metricName,
      )

      expect(metric).toBeDefined()
      expect(metric.label.trim()).not.toBe('')
      expect(metric.description.trim()).not.toBe('')
    },
  )

  it('protects metric metadata from mutation', () => {
    expect(
      Object.isFrozen(SELECTION_METRIC_OPTIONS),
    ).toBe(true)

    expect(
      Object.isFrozen(SUPPORTED_SELECTION_METRICS),
    ).toBe(true)

    for (const metric of SELECTION_METRIC_OPTIONS) {
      expect(Object.isFrozen(metric)).toBe(true)
    }
  })
})


// ============================================================
// Preprocessing options
// ============================================================

describe('Preprocessing metadata', () => {
  it('matches supported numerical imputation strategies', () => {
    expect(
      NUMERICAL_IMPUTATION_OPTIONS.map(
        (option) => option.value,
      ),
    ).toEqual(['mean', 'median'])
  })

  it('matches supported categorical imputation strategies', () => {
    expect(
      CATEGORICAL_IMPUTATION_OPTIONS.map(
        (option) => option.value,
      ),
    ).toEqual(['most_frequent', 'constant'])
  })

  it('matches supported numerical scaling strategies', () => {
    expect(
      NUMERICAL_SCALING_OPTIONS.map(
        (option) => option.value,
      ),
    ).toEqual([
      'standard',
      'minmax',
      'robust',
      'none',
    ])
  })

  it.each([
    ['numerical imputation', NUMERICAL_IMPUTATION_OPTIONS],
    ['categorical imputation', CATEGORICAL_IMPUTATION_OPTIONS],
    ['numerical scaling', NUMERICAL_SCALING_OPTIONS],
  ])(
    'protects %s metadata from mutation',
    (_name, options) => {
      expect(Object.isFrozen(options)).toBe(true)

      for (const option of options) {
        expect(Object.isFrozen(option)).toBe(true)
        expect(option.label.trim()).not.toBe('')
      }
    },
  )
})


// ============================================================
// Hyperparameter definitions
// ============================================================

describe('Hyperparameter metadata', () => {
  it('defines hyperparameters for every supported algorithm', () => {
    expect(
      Object.keys(HYPERPARAMETER_DEFINITIONS),
    ).toEqual(EXPECTED_MODELS)
  })

  it('defines exactly 22 algorithm-specific fields', () => {
    const count = Object.values(
      HYPERPARAMETER_DEFINITIONS,
    ).reduce(
      (total, definitions) =>
        total + Object.keys(definitions).length,
      0,
    )

    expect(count).toBe(22)
  })

  it.each(EXPECTED_MODELS)(
    'defines exactly the expected fields for %s',
    (modelName) => {
      expect(
        Object.keys(
          HYPERPARAMETER_DEFINITIONS[modelName],
        ),
      ).toEqual(
        Object.keys(
          EXPECTED_HYPERPARAMETERS[modelName],
        ),
      )
    },
  )

  it.each([
    ['logistic_regression', 'C', 0.0001, 1000],
    ['logistic_regression', 'max_iter', 100, 5000],
    ['knn', 'n_neighbors', 1, 100],
    ['knn', 'p', 1, 2],
    ['decision_tree', 'max_depth', 1, 100],
    ['decision_tree', 'min_samples_split', 2, 100],
    ['decision_tree', 'min_samples_leaf', 1, 100],
    ['random_forest', 'n_estimators', 10, 500],
    ['random_forest', 'max_depth', 1, 100],
    ['random_forest', 'min_samples_split', 2, 100],
    ['random_forest', 'min_samples_leaf', 1, 100],
    ['svm', 'C', 0.0001, 1000],
    ['svm', 'gamma', 0.000001, 1000],
    ['svm', 'degree', 2, 5],
  ])(
    'matches backend bounds for %s.%s',
    (modelName, parameter, min, max) => {
      const definition =
        HYPERPARAMETER_DEFINITIONS[modelName][parameter]

      expect(definition.min).toBe(min)
      expect(definition.max).toBe(max)
    },
  )

  it.each([
    ['logistic_regression', 'class_weight', [null, 'balanced']],
    ['knn', 'weights', ['uniform', 'distance']],
    ['decision_tree', 'criterion', ['gini', 'entropy', 'log_loss']],
    ['decision_tree', 'class_weight', [null, 'balanced']],
    ['random_forest', 'criterion', ['gini', 'entropy', 'log_loss']],
    ['random_forest', 'class_weight', [null, 'balanced']],
    ['svm', 'kernel', ['linear', 'rbf', 'poly', 'sigmoid']],
    ['svm', 'gamma', ['scale', 'auto']],
    ['svm', 'class_weight', [null, 'balanced']],
  ])(
    'matches supported options for %s.%s',
    (modelName, parameter, options) => {
      expect(
        HYPERPARAMETER_DEFINITIONS[modelName][parameter]
          .options,
      ).toEqual(options)
    },
  )

  it.each([
    'decision_tree',
    'random_forest',
  ])(
    'supports an unlimited tree depth for %s',
    (modelName) => {
      const definition =
        HYPERPARAMETER_DEFINITIONS[modelName].max_depth

      expect(definition.type).toBe('integer')
      expect(definition.nullable).toBe(true)
      expect(definition.defaultValue).toBeNull()
    },
  )

  it('supports both preset and numeric SVM gamma values', () => {
    const definition =
      HYPERPARAMETER_DEFINITIONS.svm.gamma

    expect(definition.type).toBe('number-or-select')
    expect(definition.defaultValue).toBe('scale')
  })

  it('defines valid control metadata for every parameter', () => {
    const supportedTypes = [
      'integer',
      'number',
      'select',
      'number-or-select',
    ]

    for (const definitions of Object.values(
      HYPERPARAMETER_DEFINITIONS,
    )) {
      for (const definition of Object.values(definitions)) {
        expect(definition.label.trim()).not.toBe('')

        expect(supportedTypes).toContain(
          definition.type,
        )

        expect(definition).toHaveProperty(
          'defaultValue',
        )
      }
    }
  })

  it('keeps numeric defaults within their declared bounds', () => {
    for (const definitions of Object.values(
      HYPERPARAMETER_DEFINITIONS,
    )) {
      for (const definition of Object.values(definitions)) {
        const value = definition.defaultValue

        if (typeof value === 'number') {
          expect(Number.isFinite(value)).toBe(true)

          expect(value).toBeGreaterThanOrEqual(
            definition.min,
          )

          expect(value).toBeLessThanOrEqual(
            definition.max,
          )

          if (definition.type === 'integer') {
            expect(Number.isInteger(value)).toBe(true)
          }
        }
      }
    }
  })

  it('keeps selectable defaults within supported options', () => {
    for (const definitions of Object.values(
      HYPERPARAMETER_DEFINITIONS,
    )) {
      for (const definition of Object.values(definitions)) {
        if (definition.options) {
          expect(definition.options).toContain(
            definition.defaultValue,
          )
        }
      }
    }
  })

  it('deeply protects hyperparameter metadata', () => {
    expect(
      Object.isFrozen(HYPERPARAMETER_DEFINITIONS),
    ).toBe(true)

    for (const definitions of Object.values(
      HYPERPARAMETER_DEFINITIONS,
    )) {
      expect(Object.isFrozen(definitions)).toBe(true)

      for (const definition of Object.values(definitions)) {
        expect(Object.isFrozen(definition)).toBe(true)

        if (definition.options) {
          expect(
            Object.isFrozen(definition.options),
          ).toBe(true)
        }
      }
    }
  })
})


// ============================================================
// Default model hyperparameters
// ============================================================

describe('Default hyperparameter factories', () => {
  it.each(EXPECTED_MODELS)(
    'matches backend defaults for %s',
    (modelName) => {
      expect(
        createDefaultModelHyperparameters(modelName),
      ).toEqual(
        EXPECTED_HYPERPARAMETERS[modelName],
      )
    },
  )

  it.each([
    undefined,
    null,
    '',
    'linear_regression',
    'xgboost',
    'unknown',
    'constructor',
    '__proto__',
    123,
    {},
    [],
  ].map((value) => [value]))(
    'rejects an unsupported model: %s',
    (modelName) => {
      expect(
        () => createDefaultModelHyperparameters(modelName),
      ).toThrow('Unsupported classification model.')
    },
  )

  it('constructs defaults for all supported algorithms', () => {
    expect(
      createDefaultHyperparameters(),
    ).toEqual(EXPECTED_HYPERPARAMETERS)
  })

  it.each(EXPECTED_MODELS)(
    'creates independent hyperparameters for %s',
    (modelName) => {
      const first =
        createDefaultModelHyperparameters(modelName)

      const second =
        createDefaultModelHyperparameters(modelName)

      expect(first).not.toBe(second)
      expect(first).toEqual(second)
    },
  )

  it('isolates nested hyperparameter objects', () => {
    const first = createDefaultHyperparameters()
    const second = createDefaultHyperparameters()

    first.logistic_regression.C = 10
    first.knn.n_neighbors = 20
    first.decision_tree.max_depth = 5
    first.random_forest.n_estimators = 300
    first.svm.gamma = 0.1

    expect(second).toEqual(
      EXPECTED_HYPERPARAMETERS,
    )
  })
})


// ============================================================
// Data preparation defaults
// ============================================================

describe('Data preparation configuration factories', () => {
  it('creates an initially empty feature selection', () => {
    expect(
      createDefaultFeatureSelection(),
    ).toEqual({
      target_column: '',
      excluded_columns: [],
    })
  })

  it('supports a supplied target column', () => {
    expect(
      createDefaultFeatureSelection('churn'),
    ).toEqual({
      target_column: 'churn',
      excluded_columns: [],
    })
  })

  it('preserves the exact target column name', () => {
    expect(
      createDefaultFeatureSelection('Customer Churn')
        .target_column,
    ).toBe('Customer Churn')
  })

  it('creates independent excluded column arrays', () => {
    const first = createDefaultFeatureSelection()
    const second = createDefaultFeatureSelection()

    first.excluded_columns.push('customer_id')

    expect(second.excluded_columns).toEqual([])
  })

  it('matches backend preprocessing defaults', () => {
    expect(
      createDefaultPreprocessingConfig(),
    ).toEqual({
      numerical_imputation: 'median',
      categorical_imputation: 'most_frequent',
      numerical_scaling: 'standard',
      categorical_fill_value: '__MISSING__',
    })
  })

  it('matches backend train-test split defaults', () => {
    expect(
      createDefaultSplitConfig(),
    ).toEqual({
      test_size: 0.2,
      random_state: 42,
    })
  })

  it('constructs the complete data preparation configuration', () => {
    expect(
      createDefaultDataPreparationConfig('churn'),
    ).toEqual({
      feature_selection: {
        target_column: 'churn',
        excluded_columns: [],
      },
      split: {
        test_size: 0.2,
        random_state: 42,
      },
      preprocessing: {
        numerical_imputation: 'median',
        categorical_imputation: 'most_frequent',
        numerical_scaling: 'standard',
        categorical_fill_value: '__MISSING__',
      },
    })
  })

  it('isolates nested data preparation settings', () => {
    const first =
      createDefaultDataPreparationConfig('churn')

    const second =
      createDefaultDataPreparationConfig('churn')

    first.feature_selection.excluded_columns.push('age')
    first.split.test_size = 0.3
    first.preprocessing.numerical_imputation = 'mean'

    expect(
      second.feature_selection.excluded_columns,
    ).toEqual([])

    expect(second.split.test_size).toBe(0.2)

    expect(
      second.preprocessing.numerical_imputation,
    ).toBe('median')
  })
})


// ============================================================
// Training configuration defaults
// ============================================================

describe('Training configuration factories', () => {
  it('matches backend cross-validation defaults', () => {
    expect(
      createDefaultCrossValidationConfig(),
    ).toEqual({
      n_splits: 5,
      random_state: 42,
    })
  })

  it('constructs the complete training configuration', () => {
    expect(
      createDefaultTrainingConfig(),
    ).toEqual({
      optimization: {
        enabled: false,
        n_trials: 15,
        timeout_seconds: 60,
      },
      selected_models: EXPECTED_MODELS,
      selection_metric: 'f1_macro',
      random_state: 42,
      cross_validation: {
        n_splits: 5,
        random_state: 42,
      },
      hyperparameters: EXPECTED_HYPERPARAMETERS,
    })
  })

  it('creates an independent selected models array', () => {
    const first = createDefaultTrainingConfig()
    const second = createDefaultTrainingConfig()

    first.selected_models.pop()

    expect(second.selected_models).toEqual(
      EXPECTED_MODELS,
    )

    expect(SUPPORTED_MODELS).toEqual(
      EXPECTED_MODELS,
    )
  })

  it('isolates cross-validation settings', () => {
    const first = createDefaultTrainingConfig()
    const second = createDefaultTrainingConfig()

    first.cross_validation.n_splits = 3
    first.cross_validation.random_state = 100

    expect(second.cross_validation).toEqual({
      n_splits: 5,
      random_state: 42,
    })
  })

  it('isolates training hyperparameters', () => {
    const first = createDefaultTrainingConfig()
    const second = createDefaultTrainingConfig()

    first.hyperparameters.svm.C = 100

    expect(
      second.hyperparameters.svm.C,
    ).toBe(1)
  })
})


// ============================================================
// Complete experiment configuration
// ============================================================

describe('Experiment configuration factory', () => {
  it('constructs the expected top-level configuration', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    expect(Object.keys(configuration)).toEqual([
      'data_preparation',
      'training',
    ])
  })

  it('passes the target into feature selection', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    expect(
      configuration.data_preparation.feature_selection
        .target_column,
    ).toBe('churn')
  })

  it('uses an empty target for initial form state', () => {
    const configuration =
      createDefaultExperimentConfig()

    expect(
      configuration.data_preparation.feature_selection
        .target_column,
    ).toBe('')
  })

  it('creates independently editable configurations', () => {
    const first =
      createDefaultExperimentConfig('churn')

    const second =
      createDefaultExperimentConfig('churn')

    first.data_preparation.feature_selection
      .excluded_columns.push('age')

    first.data_preparation.split.random_state = 99

    first.training.selected_models.pop()

    first.training.hyperparameters
      .random_forest.n_estimators = 400

    expect(second).toEqual(
      createDefaultExperimentConfig('churn'),
    )
  })

  it('produces JSON-compatible configuration values', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    const serialized = JSON.stringify(configuration)
    const parsed = JSON.parse(serialized)

    expect(parsed).toEqual(configuration)

    expect(
      parsed.training.hyperparameters
        .decision_tree.max_depth,
    ).toBeNull()

    expect(
      parsed.training.hyperparameters.svm.gamma,
    ).toBe('scale')
  })
})


// ============================================================
// Experiment form defaults
// ============================================================

describe('Experiment form factory', () => {
  const DATASET_ID =
    '123e4567-e89b-12d3-a456-426614174001'

  it('creates an empty experiment form', () => {
    expect(
      createDefaultExperimentForm(),
    ).toEqual({
      dataset_id: '',
      name: '',
      description: '',
      configuration:
        createDefaultExperimentConfig(),
    })
  })

  it('supports a preselected dataset', () => {
    const form = createDefaultExperimentForm({
      datasetId: DATASET_ID,
    })

    expect(form.dataset_id).toBe(DATASET_ID)
  })

  it('supports a preselected classification target', () => {
    const form = createDefaultExperimentForm({
      datasetId: DATASET_ID,
      targetColumn: 'churn',
    })

    expect(form.dataset_id).toBe(DATASET_ID)

    expect(
      form.configuration.data_preparation
        .feature_selection.target_column,
    ).toBe('churn')
  })

  it('creates independent form state', () => {
    const first = createDefaultExperimentForm()
    const second = createDefaultExperimentForm()

    first.name = 'Experiment A'

    first.configuration.training.selected_models.pop()

    first.configuration.data_preparation
      .feature_selection.excluded_columns.push('age')

    expect(second).toEqual(
      createDefaultExperimentForm(),
    )
  })

  it('contains only expected top-level request fields', () => {
    expect(
      Object.keys(createDefaultExperimentForm()),
    ).toEqual([
      'dataset_id',
      'name',
      'description',
      'configuration',
    ])
  })
})


// ============================================================
// Metadata lookup helpers
// ============================================================

describe('Configuration label helpers', () => {
  it.each([
    ['logistic_regression', 'Logistic Regression'],
    ['knn', 'K-Nearest Neighbors'],
    ['decision_tree', 'Decision Tree'],
    ['random_forest', 'Random Forest'],
    ['svm', 'Support Vector Machine'],
  ])(
    'returns the correct model label for %s',
    (value, label) => {
      expect(getModelLabel(value)).toBe(label)
    },
  )

  it.each([
    ['accuracy', 'Accuracy'],
    ['precision_macro', 'Macro Precision'],
    ['recall_macro', 'Macro Recall'],
    ['f1_macro', 'Macro F1'],
    ['f1_weighted', 'Weighted F1'],
    ['balanced_accuracy', 'Balanced Accuracy'],
  ])(
    'returns the correct metric label for %s',
    (value, label) => {
      expect(
        getSelectionMetricLabel(value),
      ).toBe(label)
    },
  )

  it.each([
    undefined,
    null,
    '',
    'unknown',
    'constructor',
    '__proto__',
    123,
    {},
    [],
  ].map((value) => [value]))(
    'handles unknown model and metric values: %s',
    (value) => {
      expect(
        getModelLabel(value),
      ).toBe('Unknown model')

      expect(
        getSelectionMetricLabel(value),
      ).toBe('Unknown metric')
    },
  )
})


describe('Optimization configuration defaults', () => {
  it('isolates optimization settings between configurations', () => {
    const first = createDefaultTrainingConfig()
    const second = createDefaultTrainingConfig()

    first.optimization.enabled = true
    first.optimization.n_trials = 30
    first.optimization.timeout_seconds = 120

    expect(second.optimization).toEqual({
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    })

    expect(first.optimization).not.toBe(
      second.optimization,
    )
  })
})
