
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  SUPPORTED_MODELS,
  SUPPORTED_SELECTION_METRICS,
  HYPERPARAMETER_DEFINITIONS,
  createDefaultExperimentForm,
  createDefaultExperimentConfig,
  createDefaultFeatureSelection,
  createDefaultPreprocessingConfig,
  createDefaultSplitConfig,
  createDefaultCrossValidationConfig,
  createDefaultTrainingConfig,
  createDefaultHyperparameters,
  createDefaultModelHyperparameters,
} from './experimentConfig'

import {
  validateExperimentDetails,
  validateFeatureSelection,
  validatePreprocessingConfig,
  validateSplitConfig,
  validateSelectedModels,
  validateModelHyperparameters,
  validateHyperparameters,
  validateCrossValidationConfig,
  validateEvaluationConfig,
  validateDataPreparationConfig,
  validateTrainingConfig,
  validateOptimizationConfig,
  validateExperimentConfig,
  validateExperimentForm,
  hasValidationErrors,
  ExperimentValidationError,
  buildExperimentCreatePayload,
  buildExperimentUpdatePayload,
} from './experimentValidation'


// ============================================================
// Test fixtures
// ============================================================

const DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174001'

const OTHER_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174002'

const COLUMNS = [
  'age',
  'income',
  'region',
  'active',
  'churn',
]

const DATASET = {
  id: DATASET_ID,
  name: 'Customer churn',
  column_names: COLUMNS,
  column_count: COLUMNS.length,
  row_count: 100,
}

const FEATURE_PATH =
  'configuration.data_preparation.feature_selection'

const PREPROCESSING_PATH =
  'configuration.data_preparation.preprocessing'

const SPLIT_PATH =
  'configuration.data_preparation.split'

const TRAINING_PATH =
  'configuration.training'

const CV_PATH =
  `${TRAINING_PATH}.cross_validation`

const HYPERPARAMETER_PATH =
  `${TRAINING_PATH}.hyperparameters`


function makeValidForm() {
  return {
    ...createDefaultExperimentForm({
      datasetId: DATASET_ID,
      targetColumn: 'churn',
    }),
    name: 'Customer churn classification',
    description: 'Compare classification models.',
  }
}


function expectFieldError(errors, path) {
  expect(errors).toHaveProperty(
    [path],
    expect.any(String),
  )

  expect(errors[path].length).toBeGreaterThan(0)
}


// ============================================================
// Experiment details
// ============================================================

describe('Experiment details validation', () => {
  it('accepts valid experiment details', () => {
    expect(
      validateExperimentDetails(
        makeValidForm(),
        DATASET,
      ),
    ).toEqual({})
  })

  it.each([
    '',
    ' ',
    '\t\n',
    null,
    undefined,
    123,
    true,
    {},
    [],
  ].map((value) => [value]))(
    'rejects an invalid experiment name: %s',
    (name) => {
      const errors = validateExperimentDetails(
        { ...makeValidForm(), name },
        DATASET,
      )

      expectFieldError(errors, 'name')
    },
  )

  it.each([1, 149, 150])(
    'accepts a name containing %i characters',
    (length) => {
      expect(
        validateExperimentDetails(
          {
            ...makeValidForm(),
            name: 'a'.repeat(length),
          },
          DATASET,
        ),
      ).toEqual({})
    },
  )

  it('rejects a name longer than 150 characters', () => {
    const errors = validateExperimentDetails(
      {
        ...makeValidForm(),
        name: 'a'.repeat(151),
      },
      DATASET,
    )

    expectFieldError(errors, 'name')
  })

  it('validates name length after trimming whitespace', () => {
    expect(
      validateExperimentDetails(
        {
          ...makeValidForm(),
          name: `  ${'a'.repeat(150)}  `,
        },
        DATASET,
      ),
    ).toEqual({})
  })

  it('counts Unicode code points rather than UTF-16 units', () => {
    expect(
      validateExperimentDetails(
        {
          ...makeValidForm(),
          name: '😀'.repeat(150),
        },
        DATASET,
      ),
    ).toEqual({})

    expectFieldError(
      validateExperimentDetails(
        {
          ...makeValidForm(),
          name: '😀'.repeat(151),
        },
        DATASET,
      ),
      'name',
    )
  })

  it.each([
    null,
    undefined,
    '',
    ' ',
    'Valid description',
    'a'.repeat(2000),
  ])(
    'accepts a valid optional description',
    (description) => {
      expect(
        validateExperimentDetails(
          { ...makeValidForm(), description },
          DATASET,
        ),
      ).toEqual({})
    },
  )

  it.each([
    123,
    true,
    {},
    [],
    'a'.repeat(2001),
  ].map((value) => [value]))(
    'rejects an invalid description',
    (description) => {
      expectFieldError(
        validateExperimentDetails(
          { ...makeValidForm(), description },
          DATASET,
        ),
        'description',
      )
    },
  )

  it.each([
    '',
    null,
    undefined,
    123,
    'invalid-uuid',
    '../datasets',
    `${DATASET_ID}/analysis`,
    ` ${DATASET_ID}`,
    `${DATASET_ID} `,
  ])(
    'rejects an invalid dataset identifier: %s',
    (dataset_id) => {
      expectFieldError(
        validateExperimentDetails(
          { ...makeValidForm(), dataset_id },
          DATASET,
        ),
        'dataset_id',
      )
    },
  )

  it('accepts uppercase UUID characters', () => {
    expect(
      validateExperimentDetails(
        {
          ...makeValidForm(),
          dataset_id: DATASET_ID.toUpperCase(),
        },
        DATASET,
      ),
    ).toEqual({})
  })

  it.each([
    null,
    undefined,
    {},
    { id: OTHER_DATASET_ID },
    { id: 123 },
  ])(
    'rejects unavailable or mismatched dataset metadata',
    (dataset) => {
      expectFieldError(
        validateExperimentDetails(
          makeValidForm(),
          dataset,
        ),
        'dataset_id',
      )
    },
  )

  it('rejects an invalid form object', () => {
    expectFieldError(
      validateExperimentDetails(null, DATASET),
      'form',
    )
  })
})


// ============================================================
// Feature selection
// ============================================================

describe('Feature selection validation', () => {
  it('accepts a valid classification target', () => {
    expect(
      validateFeatureSelection(
        createDefaultFeatureSelection('churn'),
        COLUMNS,
      ),
    ).toEqual({})
  })

  it('accepts valid excluded columns', () => {
    expect(
      validateFeatureSelection(
        {
          target_column: 'churn',
          excluded_columns: ['age', 'region'],
        },
        COLUMNS,
      ),
    ).toEqual({})
  })

  it.each([
    '',
    ' ',
    null,
    undefined,
    123,
    'unknown',
    'CHURN',
  ])(
    'rejects an invalid target column: %s',
    (target_column) => {
      expectFieldError(
        validateFeatureSelection(
          {
            target_column,
            excluded_columns: [],
          },
          COLUMNS,
        ),
        `${FEATURE_PATH}.target_column`,
      )
    },
  )

  it.each([
    null,
    undefined,
    'age',
    {},
    [null],
    [''],
    [' '],
    [123],
    ['age', 'age'],
    ['unknown'],
    ['churn'],
  ].map((value) => [value]))(
    'rejects invalid excluded columns: %j',
    (excluded_columns) => {
      expectFieldError(
        validateFeatureSelection(
          {
            target_column: 'churn',
            excluded_columns,
          },
          COLUMNS,
        ),
        `${FEATURE_PATH}.excluded_columns`,
      )
    },
  )

  it('rejects excluding every available input feature', () => {
    expectFieldError(
      validateFeatureSelection(
        {
          target_column: 'churn',
          excluded_columns: [
            'age',
            'income',
            'region',
            'active',
          ],
        },
        COLUMNS,
      ),
      `${FEATURE_PATH}.excluded_columns`,
    )
  })

  it('accepts exactly one remaining input feature', () => {
    expect(
      validateFeatureSelection(
        {
          target_column: 'churn',
          excluded_columns: [
            'age',
            'income',
            'region',
          ],
        },
        COLUMNS,
      ),
    ).toEqual({})
  })

  it('rejects a dataset containing only the target', () => {
    expectFieldError(
      validateFeatureSelection(
        createDefaultFeatureSelection('churn'),
        ['churn'],
      ),
      `${FEATURE_PATH}.excluded_columns`,
    )
  })

  it.each([
    null,
    undefined,
    [],
    {},
    'age,churn',
    ['age', 'age', 'churn'],
    ['age', '', 'churn'],
    ['age', 123, 'churn'],
  ].map((value) => [value]))(
    'rejects invalid dataset column metadata',
    (columns) => {
      expectFieldError(
        validateFeatureSelection(
          createDefaultFeatureSelection('churn'),
          columns,
        ),
        FEATURE_PATH,
      )
    },
  )

  it('preserves exact column names containing spaces', () => {
    expect(
      validateFeatureSelection(
        {
          target_column: 'Customer Churn',
          excluded_columns: ['Customer ID'],
        },
        [
          'Customer ID',
          'Annual Income',
          'Customer Churn',
        ],
      ),
    ).toEqual({})
  })

  it('rejects unsupported feature selection fields', () => {
    expectFieldError(
      validateFeatureSelection(
        {
          ...createDefaultFeatureSelection('churn'),
          unsupported: true,
        },
        COLUMNS,
      ),
      FEATURE_PATH,
    )
  })
})


// ============================================================
// Preprocessing
// ============================================================

describe('Preprocessing configuration validation', () => {
  it('accepts the backend default configuration', () => {
    expect(
      validatePreprocessingConfig(
        createDefaultPreprocessingConfig(),
      ),
    ).toEqual({})
  })

  it.each([
    ['numerical_imputation', 'mean'],
    ['numerical_imputation', 'median'],
    ['categorical_imputation', 'most_frequent'],
    ['categorical_imputation', 'constant'],
    ['numerical_scaling', 'standard'],
    ['numerical_scaling', 'minmax'],
    ['numerical_scaling', 'robust'],
    ['numerical_scaling', 'none'],
  ])(
    'accepts %s=%s',
    (field, value) => {
      expect(
        validatePreprocessingConfig({
          ...createDefaultPreprocessingConfig(),
          [field]: value,
        }),
      ).toEqual({})
    },
  )

  it.each([
    ['numerical_imputation', 'mode'],
    ['numerical_imputation', null],
    ['categorical_imputation', 'median'],
    ['categorical_imputation', 123],
    ['numerical_scaling', 'normalize'],
    ['numerical_scaling', ''],
    ['numerical_scaling', undefined],
  ])(
    'rejects unsupported %s values',
    (field, value) => {
      expectFieldError(
        validatePreprocessingConfig({
          ...createDefaultPreprocessingConfig(),
          [field]: value,
        }),
        `${PREPROCESSING_PATH}.${field}`,
      )
    },
  )

  it.each([
    'a',
    '__MISSING__',
    'Unknown category',
    'a'.repeat(100),
  ])(
    'accepts a valid categorical fill value',
    (categorical_fill_value) => {
      expect(
        validatePreprocessingConfig({
          ...createDefaultPreprocessingConfig(),
          categorical_fill_value,
        }),
      ).toEqual({})
    },
  )

  it.each([
    '',
    ' ',
    '\t\n',
    null,
    undefined,
    123,
    'a'.repeat(101),
  ])(
    'rejects an invalid categorical fill value',
    (categorical_fill_value) => {
      expectFieldError(
        validatePreprocessingConfig({
          ...createDefaultPreprocessingConfig(),
          categorical_fill_value,
        }),
        `${PREPROCESSING_PATH}.categorical_fill_value`,
      )
    },
  )

  it('validates fill values even with most-frequent imputation', () => {
    expectFieldError(
      validatePreprocessingConfig({
        ...createDefaultPreprocessingConfig(),
        categorical_imputation: 'most_frequent',
        categorical_fill_value: '',
      }),
      `${PREPROCESSING_PATH}.categorical_fill_value`,
    )
  })

  it('rejects unsupported preprocessing fields', () => {
    expectFieldError(
      validatePreprocessingConfig({
        ...createDefaultPreprocessingConfig(),
        encoding: 'onehot',
      }),
      PREPROCESSING_PATH,
    )
  })
})


// ============================================================
// Train-test split
// ============================================================

describe('Data split configuration validation', () => {
  it('accepts default split settings', () => {
    expect(
      validateSplitConfig(createDefaultSplitConfig()),
    ).toEqual({})
  })

  it.each([0.1, 0.15, 0.2, 0.35, 0.4])(
    'accepts a valid test size: %s',
    (test_size) => {
      expect(
        validateSplitConfig({
          ...createDefaultSplitConfig(),
          test_size,
        }),
      ).toEqual({})
    },
  )

  it.each([
    0,
    -0.1,
    0.0999,
    0.4001,
    1,
    20,
    '0.2',
    NaN,
    Infinity,
    -Infinity,
    null,
    undefined,
    true,
  ])(
    'rejects an invalid test size: %s',
    (test_size) => {
      expectFieldError(
        validateSplitConfig({
          ...createDefaultSplitConfig(),
          test_size,
        }),
        `${SPLIT_PATH}.test_size`,
      )
    },
  )
})


// ============================================================
// Shared random seed constraints
// ============================================================

describe.each([
  [
    'data split',
    createDefaultSplitConfig,
    validateSplitConfig,
    `${SPLIT_PATH}.random_state`,
  ],
  [
    'cross-validation',
    createDefaultCrossValidationConfig,
    validateCrossValidationConfig,
    `${CV_PATH}.random_state`,
  ],
  [
    'training',
    createDefaultTrainingConfig,
    validateEvaluationConfig,
    `${TRAINING_PATH}.random_state`,
  ],
])(
  '%s random seed validation',
  (_name, factory, validate, path) => {
    it.each([0, 1, 42, 4_294_967_295])(
      'accepts random seed %s',
      (random_state) => {
        expect(
          validate({
            ...factory(),
            random_state,
          }),
        ).toEqual({})
      },
    )

    it.each([
      -1,
      4_294_967_296,
      1.5,
      '42',
      NaN,
      Infinity,
      -Infinity,
      null,
      undefined,
      true,
      false,
      {},
      [],
    ].map((value) => [value]))(
      'rejects invalid random seed %s',
      (random_state) => {
        expectFieldError(
          validate({
            ...factory(),
            random_state,
          }),
          path,
        )
      },
    )
  },
)


// ============================================================
// Model selection
// ============================================================

describe('Model selection validation', () => {
  it('accepts all five supported models', () => {
    expect(
      validateSelectedModels([...SUPPORTED_MODELS]),
    ).toEqual({})
  })

  it.each(SUPPORTED_MODELS)(
    'accepts selecting only %s',
    (modelName) => {
      expect(
        validateSelectedModels([modelName]),
      ).toEqual({})
    },
  )

  it.each([
    [],
    null,
    undefined,
    {},
    'random_forest',
    ['xgboost'],
    ['linear_regression'],
    ['svm', 'svm'],
    ['svm', null],
    ['svm', 123],
    ['__proto__'],
    [...SUPPORTED_MODELS, 'svm'],
  ].map((value) => [value]))(
    'rejects invalid model selections: %j',
    (models) => {
      expectFieldError(
        validateSelectedModels(models),
        `${TRAINING_PATH}.selected_models`,
      )
    },
  )
})


// ============================================================
// Algorithm-specific hyperparameter validation
// ============================================================

const HYPERPARAMETER_CASES = Object.entries(
  HYPERPARAMETER_DEFINITIONS,
).flatMap(
  ([modelName, definitions]) =>
    Object.entries(definitions).map(
      ([parameter, definition]) => [
        modelName,
        parameter,
        definition,
      ],
    ),
)


describe('Hyperparameter validation', () => {
  it.each(SUPPORTED_MODELS)(
    'accepts default hyperparameters for %s',
    (modelName) => {
      expect(
        validateModelHyperparameters(
          modelName,
          createDefaultModelHyperparameters(modelName),
        ),
      ).toEqual({})
    },
  )

  it('accepts the complete default hyperparameter configuration', () => {
    expect(
      validateHyperparameters(
        createDefaultHyperparameters(),
      ),
    ).toEqual({})
  })

  it.each([
    'xgboost',
    'unknown',
    '__proto__',
    'constructor',
    null,
    undefined,
  ])(
    'rejects an unsupported model: %s',
    (modelName) => {
      expectFieldError(
        validateModelHyperparameters(modelName, {}),
        HYPERPARAMETER_PATH,
      )
    },
  )

  it.each(SUPPORTED_MODELS)(
    'rejects unsupported hyperparameter fields for %s',
    (modelName) => {
      expectFieldError(
        validateModelHyperparameters(
          modelName,
          {
            ...createDefaultModelHyperparameters(modelName),
            unsupported_parameter: 10,
          },
        ),
        `${HYPERPARAMETER_PATH}.${modelName}`,
      )
    },
  )

  it.each(SUPPORTED_MODELS)(
    'rejects missing model configuration for %s',
    (modelName) => {
      const hyperparameters =
        createDefaultHyperparameters()

      delete hyperparameters[modelName]

      expectFieldError(
        validateHyperparameters(hyperparameters),
        `${HYPERPARAMETER_PATH}.${modelName}`,
      )
    },
  )

  it('rejects unsupported model configuration keys', () => {
    expectFieldError(
      validateHyperparameters({
        ...createDefaultHyperparameters(),
        xgboost: {},
      }),
      HYPERPARAMETER_PATH,
    )
  })
})


describe.each(HYPERPARAMETER_CASES)(
  '%s.%s hyperparameter',
  (modelName, parameter, definition) => {
    const path =
      `${HYPERPARAMETER_PATH}.${modelName}.${parameter}`

    function validateValue(value) {
      return validateModelHyperparameters(
        modelName,
        {
          ...createDefaultModelHyperparameters(modelName),
          [parameter]: value,
        },
      )
    }

    it('accepts its default value', () => {
        const defaults =
        createDefaultModelHyperparameters(modelName)
        expect(
             validateValue(defaults[parameter]),
            ).toEqual({})
        })

    it('rejects an undefined value', () => {
      expectFieldError(
        validateValue(undefined),
        path,
      )
    })

    it('rejects a missing parameter', () => {
      const parameters =
        createDefaultModelHyperparameters(modelName)

      delete parameters[parameter]

      expectFieldError(
        validateModelHyperparameters(
          modelName,
          parameters,
        ),
        path,
      )
    })

    it('rejects an object value', () => {
      expectFieldError(
        validateValue({}),
        path,
      )
    })

    it('rejects an array value', () => {
      expectFieldError(
        validateValue([]),
        path,
      )
    })

    it('rejects boolean values', () => {
      expectFieldError(
        validateValue(true),
        path,
      )

      expectFieldError(
        validateValue(false),
        path,
      )
    })

    it('handles null according to its schema', () => {
      const acceptsNull =
        definition.nullable === true ||
        definition.options?.includes(null)

      if (acceptsNull) {
        expect(validateValue(null)).toEqual({})
      } else {
        expectFieldError(validateValue(null), path)
      }
    })

    if (definition.options) {
      it.each(
        definition.options.map((value) => [value]),
      )(
        'accepts supported option %s',
        (value) => {
          expect(validateValue(value)).toEqual({})
        },
      )

      it('rejects unsupported option strings', () => {
        expectFieldError(
          validateValue('unsupported'),
          path,
        )
      })
    }

    if (
      definition.type === 'integer' ||
      definition.type === 'number' ||
      definition.type === 'number-or-select'
    ) {
      it('accepts the minimum numeric boundary', () => {
        expect(
          validateValue(definition.min),
        ).toEqual({})
      })

      it('accepts the maximum numeric boundary', () => {
        expect(
          validateValue(definition.max),
        ).toEqual({})
      })

      it('rejects values below the minimum', () => {
        expectFieldError(
          validateValue(definition.min - 1),
          path,
        )
      })

      it('rejects values above the maximum', () => {
        expectFieldError(
          validateValue(definition.max + 1),
          path,
        )
      })

      it.each([NaN, Infinity, -Infinity])(
        'rejects non-finite numeric value %s',
        (value) => {
          expectFieldError(
            validateValue(value),
            path,
          )
        },
      )

      it('rejects numeric strings', () => {
        expectFieldError(
          validateValue(String(definition.min)),
          path,
        )
      })
    }

    if (definition.type === 'integer') {
      it('rejects fractional numbers', () => {
        expectFieldError(
          validateValue(definition.min + 0.5),
          path,
        )
      })
    }
  },
)


// ============================================================
// Cross-validation and evaluation
// ============================================================

describe('Cross-validation configuration validation', () => {
  it('accepts the default cross-validation configuration', () => {
    expect(
      validateCrossValidationConfig(
        createDefaultCrossValidationConfig(),
      ),
    ).toEqual({})
  })

  it.each([2, 3, 5, 9, 10])(
    'accepts %i cross-validation folds',
    (n_splits) => {
      expect(
        validateCrossValidationConfig({
          ...createDefaultCrossValidationConfig(),
          n_splits,
        }),
      ).toEqual({})
    },
  )

  it.each([
    0,
    1,
    11,
    -1,
    2.5,
    '5',
    NaN,
    Infinity,
    null,
    undefined,
    true,
  ])(
    'rejects invalid cross-validation folds: %s',
    (n_splits) => {
      expectFieldError(
        validateCrossValidationConfig({
          ...createDefaultCrossValidationConfig(),
          n_splits,
        }),
        `${CV_PATH}.n_splits`,
      )
    },
  )
})


describe('Evaluation configuration validation', () => {
  it.each(SUPPORTED_SELECTION_METRICS)(
    'accepts selection metric %s',
    (selection_metric) => {
      expect(
        validateEvaluationConfig({
          ...createDefaultTrainingConfig(),
          selection_metric,
        }),
      ).toEqual({})
    },
  )

  it.each([
    '',
    'mse',
    'roc_auc',
    'f1',
    'unknown',
    null,
    undefined,
    123,
  ])(
    'rejects unsupported selection metric %s',
    (selection_metric) => {
      expectFieldError(
        validateEvaluationConfig({
          ...createDefaultTrainingConfig(),
          selection_metric,
        }),
        `${TRAINING_PATH}.selection_metric`,
      )
    },
  )

  it('rejects missing cross-validation settings', () => {
    expectFieldError(
      validateEvaluationConfig({
        ...createDefaultTrainingConfig(),
        cross_validation: null,
      }),
      CV_PATH,
    )
  })
})


// ============================================================
// Malformed configuration objects
// ============================================================

describe.each([
  [
    'feature selection',
    (value) => validateFeatureSelection(value, COLUMNS),
    FEATURE_PATH,
  ],
  [
    'preprocessing',
    validatePreprocessingConfig,
    PREPROCESSING_PATH,
  ],
  [
    'data split',
    validateSplitConfig,
    SPLIT_PATH,
  ],
  [
    'cross-validation',
    validateCrossValidationConfig,
    CV_PATH,
  ],
  [
    'evaluation',
    validateEvaluationConfig,
    TRAINING_PATH,
  ],
  [
    'training',
    validateTrainingConfig,
    TRAINING_PATH,
  ],
  [
    'hyperparameters',
    validateHyperparameters,
    HYPERPARAMETER_PATH,
  ],
  [
    'data preparation',
    (value) => validateDataPreparationConfig(value, COLUMNS),
    'configuration.data_preparation',
  ],
  [
    'experiment configuration',
    (value) => validateExperimentConfig(value, COLUMNS),
    'configuration',
  ],
  [
    'experiment form',
    (value) => validateExperimentForm(value, DATASET),
    'form',
  ],
])(
  'Malformed %s objects',
  (_name, validate, path) => {
    it.each([
      null,
      undefined,
      [],
      '',
      123,
      true,
      new Date(),
      new Map(),
    ].map((value) => [value]))(
      'rejects malformed object %s',
      (value) => {
        expectFieldError(
          validate(value),
          path,
        )
      },
    )
  },
)


// ============================================================
// Complete configuration validation
// ============================================================

describe('Complete experiment configuration validation', () => {
  it('accepts a valid complete configuration', () => {
    expect(
      validateExperimentConfig(
        createDefaultExperimentConfig('churn'),
        COLUMNS,
      ),
    ).toEqual({})
  })

  it('accepts a complete valid experiment form', () => {
    expect(
      validateExperimentForm(
        makeValidForm(),
        DATASET,
      ),
    ).toEqual({})
  })

  it('rejects the initial incomplete experiment form', () => {
    const errors = validateExperimentForm(
      createDefaultExperimentForm(),
      DATASET,
    )

    expectFieldError(errors, 'name')
    expectFieldError(errors, 'dataset_id')

    expectFieldError(
      errors,
      `${FEATURE_PATH}.target_column`,
    )
  })

  it('collects errors from multiple configuration sections', () => {
    const form = makeValidForm()

    form.name = ''

    form.configuration.data_preparation
      .feature_selection.target_column = 'unknown'

    form.configuration.data_preparation
      .split.test_size = 0.9

    form.configuration.training.selected_models = []

    form.configuration.training
      .cross_validation.n_splits = 20

    form.configuration.training
      .hyperparameters.svm.C = -1

    const errors = validateExperimentForm(
      form,
      DATASET,
    )

    expectFieldError(errors, 'name')

    expectFieldError(
      errors,
      `${FEATURE_PATH}.target_column`,
    )

    expectFieldError(
      errors,
      `${SPLIT_PATH}.test_size`,
    )

    expectFieldError(
      errors,
      `${TRAINING_PATH}.selected_models`,
    )

    expectFieldError(
      errors,
      `${CV_PATH}.n_splits`,
    )

    expectFieldError(
      errors,
      `${HYPERPARAMETER_PATH}.svm.C`,
    )
  })

  it('validates hyperparameters for unselected models', () => {
    const form = makeValidForm()

    form.configuration.training.selected_models = [
      'logistic_regression',
    ]

    form.configuration.training
      .hyperparameters.svm.C = -1

    expectFieldError(
      validateExperimentForm(form, DATASET),
      `${HYPERPARAMETER_PATH}.svm.C`,
    )
  })

  it.each([
    'data_preparation',
    'training',
  ])(
    'rejects a missing configuration section: %s',
    (section) => {
      const configuration =
        createDefaultExperimentConfig('churn')

      delete configuration[section]

      expectFieldError(
        validateExperimentConfig(
          configuration,
          COLUMNS,
        ),
        `configuration.${section}`,
      )
    },
  )

  it('rejects unexpected top-level form fields', () => {
    expectFieldError(
      validateExperimentForm(
        {
          ...makeValidForm(),
          user_id: 'unexpected',
        },
        DATASET,
      ),
      'form',
    )
  })

  it('rejects unexpected configuration fields', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.unsupported = true

    expectFieldError(
      validateExperimentConfig(
        configuration,
        COLUMNS,
      ),
      'configuration',
    )
  })

  it('rejects unexpected training fields', () => {
    const training =
      createDefaultTrainingConfig()

    training.unsupported = true

    expectFieldError(
      validateTrainingConfig(training),
      TRAINING_PATH,
    )
  })

  it('rejects unexpected data preparation fields', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.data_preparation.unsupported = true

    expectFieldError(
      validateExperimentConfig(
        configuration,
        COLUMNS,
      ),
      'configuration.data_preparation',
    )
  })

  it('does not modify the original form during validation', () => {
    const form = makeValidForm()

    const snapshot = structuredClone(form)

    validateExperimentForm(form, DATASET)

    expect(form).toEqual(snapshot)
  })

  it('does not modify dataset column metadata', () => {
    const dataset = structuredClone(DATASET)

    const snapshot = structuredClone(dataset)

    validateExperimentForm(
      makeValidForm(),
      dataset,
    )

    expect(dataset).toEqual(snapshot)
  })
})


// ============================================================
// Validation error helpers
// ============================================================

describe('Validation error helpers', () => {
  it('identifies an empty validation error object', () => {
    expect(
      hasValidationErrors({}),
    ).toBe(false)
  })

  it('identifies a populated validation error object', () => {
    expect(
      hasValidationErrors({
        name: 'Experiment name is required.',
      }),
    ).toBe(true)
  })

  it('constructs a descriptive validation error', () => {
    const errors = {
      name: 'Experiment name is required.',
    }

    const error =
      new ExperimentValidationError(errors)

    expect(error).toBeInstanceOf(Error)

    expect(error.name).toBe(
      'ExperimentValidationError',
    )

    expect(error.message).toBe(
      'Experiment configuration is invalid.',
    )

    expect(error.errors).toEqual(errors)
    expect(error.errors).not.toBe(errors)
  })
})


// ============================================================
// Create payload construction
// ============================================================

describe('Experiment create payload construction', () => {
  it('constructs a backend-compatible creation payload', () => {
    const form = makeValidForm()

    expect(
      buildExperimentCreatePayload(form, DATASET),
    ).toEqual(form)
  })

  it('trims the experiment name and description', () => {
    const form = {
      ...makeValidForm(),
      name: '  Customer churn  ',
      description: '  Classification experiment  ',
    }

    const payload =
      buildExperimentCreatePayload(form, DATASET)

    expect(payload.name).toBe('Customer churn')

    expect(payload.description).toBe(
      'Classification experiment',
    )
  })

  it.each([
    '',
    ' ',
    '\t\n',
    null,
    undefined,
  ])(
    'normalizes an empty description to null',
    (description) => {
      const payload =
        buildExperimentCreatePayload(
          { ...makeValidForm(), description },
          DATASET,
        )

      expect(payload.description).toBeNull()
    },
  )

  it('preserves exact target and feature names', () => {
    const dataset = {
      ...DATASET,
      column_names: [
        'Customer Churn',
        'Annual Income',
        'Customer ID',
      ],
    }

    const form = makeValidForm()

    form.configuration.data_preparation
      .feature_selection = {
        target_column: 'Customer Churn',
        excluded_columns: ['Customer ID'],
      }

    const payload =
      buildExperimentCreatePayload(form, dataset)

    expect(
      payload.configuration.data_preparation
        .feature_selection,
    ).toEqual({
      target_column: 'Customer Churn',
      excluded_columns: ['Customer ID'],
    })
  })

  it('preserves nullable hyperparameters', () => {
    const payload =
      buildExperimentCreatePayload(
        makeValidForm(),
        DATASET,
      )

    expect(
      payload.configuration.training
        .hyperparameters.decision_tree.max_depth,
    ).toBeNull()

    expect(
      payload.configuration.training
        .hyperparameters.svm.class_weight,
    ).toBeNull()
  })

  it('preserves numeric SVM gamma values', () => {
    const form = makeValidForm()

    form.configuration.training
      .hyperparameters.svm.gamma = 0.01

    const payload =
      buildExperimentCreatePayload(form, DATASET)

    expect(
      payload.configuration.training
        .hyperparameters.svm.gamma,
    ).toBe(0.01)
  })

  it('returns an independent configuration object', () => {
    const form = makeValidForm()

    const payload =
      buildExperimentCreatePayload(form, DATASET)

    expect(payload.configuration).not.toBe(
      form.configuration,
    )

    payload.configuration.training.selected_models.pop()

    payload.configuration.data_preparation
      .feature_selection.excluded_columns.push('age')

    payload.configuration.training
      .hyperparameters.svm.C = 100

    expect(
      form.configuration.training.selected_models,
    ).toEqual(SUPPORTED_MODELS)

    expect(
      form.configuration.data_preparation
        .feature_selection.excluded_columns,
    ).toEqual([])

    expect(
      form.configuration.training
        .hyperparameters.svm.C,
    ).toBe(1)
  })

  it('does not mutate the form during normalization', () => {
    const form = {
      ...makeValidForm(),
      name: '  Customer churn  ',
      description: '  Example description  ',
    }

    const snapshot = structuredClone(form)

    buildExperimentCreatePayload(form, DATASET)

    expect(form).toEqual(snapshot)
  })

  it('rejects invalid forms before payload construction', () => {
    expect(
      () => buildExperimentCreatePayload(
        {
          ...makeValidForm(),
          name: '',
        },
        DATASET,
      ),
    ).toThrow(ExperimentValidationError)
  })

  it('exposes field-specific validation errors', () => {
    const form = {
      ...makeValidForm(),
      name: '',
    }

    try {
      buildExperimentCreatePayload(form, DATASET)

      expect.unreachable(
        'Invalid form must throw a validation error.',
      )
    } catch (error) {
      expect(error).toBeInstanceOf(
        ExperimentValidationError,
      )

      expectFieldError(error.errors, 'name')
    }
  })

  it('produces JSON-compatible request values', () => {
    const payload =
      buildExperimentCreatePayload(
        makeValidForm(),
        DATASET,
      )

    expect(
      JSON.parse(JSON.stringify(payload)),
    ).toEqual(payload)
  })
})


// ============================================================
// Update payload construction
// ============================================================

describe('Experiment update payload construction', () => {
  it('omits the immutable dataset association', () => {
    const payload =
      buildExperimentUpdatePayload(
        makeValidForm(),
        DATASET,
      )

    expect(payload).not.toHaveProperty('dataset_id')

    expect(Object.keys(payload)).toEqual([
      'name',
      'description',
      'configuration',
    ])
  })

  it('preserves the complete replacement configuration', () => {
    const form = makeValidForm()

    form.configuration.training.selection_metric =
      'balanced_accuracy'

    const payload =
      buildExperimentUpdatePayload(form, DATASET)

    expect(payload.configuration).toEqual(
      form.configuration,
    )

    expect(payload.configuration).not.toBe(
      form.configuration,
    )
  })

  it('normalizes a cleared description to null', () => {
    const payload =
      buildExperimentUpdatePayload(
        {
          ...makeValidForm(),
          description: '',
        },
        DATASET,
      )

    expect(payload.description).toBeNull()
  })

  it('rejects invalid update configurations', () => {
    const form = makeValidForm()

    form.configuration.training.selected_models = []

    expect(
      () => buildExperimentUpdatePayload(
        form,
        DATASET,
      ),
    ).toThrow(ExperimentValidationError)
  })

  it('rejects mismatched dataset metadata', () => {
    expect(
      () => buildExperimentUpdatePayload(
        makeValidForm(),
        {
          ...DATASET,
          id: OTHER_DATASET_ID,
        },
      ),
    ).toThrow(ExperimentValidationError)
  })
})


describe('Sparse array validation', () => {
  const featurePath =
    'configuration.data_preparation.feature_selection'

  const modelPath =
    'configuration.training.selected_models'

  const columnNames = [
    'age',
    'income',
    'active',
    'churn',
  ]

  function makeSparseArray(values, emptyIndex) {
    const result = [...values]

    delete result[emptyIndex]

    return result
  }

  describe('Excluded columns', () => {
    it.each([
      [
        'single empty slot',
        new Array(1),
      ],
      [
        'trailing empty slot',
        makeSparseArray(['age', 'income'], 1),
      ],
      [
        'leading empty slot',
        makeSparseArray(['income', 'age'], 0),
      ],
      [
        'middle empty slot',
        makeSparseArray(
          ['age', 'active', 'income'],
          1,
        ),
      ],
    ])('rejects %s', (_, excludedColumns) => {
      const errors = validateFeatureSelection(
        {
          target_column: 'churn',
          excluded_columns: excludedColumns,
        },
        columnNames,
      )

      expect(errors).toHaveProperty(
        `${featurePath}.excluded_columns`,
        'Excluded column names cannot be blank.',
      )
    })
  })

  describe('Dataset column metadata', () => {
    it.each([
      [
        'single empty slot',
        new Array(1),
      ],
      [
        'trailing empty slot',
        makeSparseArray(
          ['churn', 'age', 'income'],
          2,
        ),
      ],
      [
        'leading empty slot',
        makeSparseArray(
          ['income', 'churn', 'age'],
          0,
        ),
      ],
      [
        'middle empty slot',
        makeSparseArray(
          ['churn', 'income', 'age'],
          1,
        ),
      ],
    ])('rejects %s', (_, columns) => {
      const errors = validateFeatureSelection(
        {
          target_column: 'churn',
          excluded_columns: [],
        },
        columns,
      )

      expect(errors).toHaveProperty(
        featurePath,
        'Valid dataset column metadata is required.',
      )
    })
  })

  describe('Selected models', () => {
    it.each([
      [
        'single empty slot',
        new Array(1),
      ],
      [
        'trailing empty slot',
        makeSparseArray(
          ['svm', 'random_forest'],
          1,
        ),
      ],
      [
        'leading empty slot',
        makeSparseArray(
          ['random_forest', 'svm'],
          0,
        ),
      ],
      [
        'middle empty slot',
        makeSparseArray(
          ['svm', 'knn', 'random_forest'],
          1,
        ),
      ],
    ])('rejects %s', (_, selectedModels) => {
      const errors =
        validateSelectedModels(selectedModels)

      expect(errors).toHaveProperty(
        modelPath,
        'One or more selected models are unsupported.',
      )
    })
  })
})


// ============================================================
// Hyperparameter optimization validation
// ============================================================

describe('Optimization configuration validation', () => {
  const path =
    'configuration.training.optimization'

  function makeOptimization(overrides = {}) {
    return {
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
      ...overrides,
    }
  }

  it('accepts the default optimization configuration', () => {
    expect(
      validateOptimizationConfig(
        makeOptimization(),
      ),
    ).toEqual({})
  })

  it.each([
    [1, 10],
    [30, 120],
  ])(
    'accepts boundary settings: %i trials and %i seconds',
    (nTrials, timeoutSeconds) => {
      expect(
        validateOptimizationConfig(
          makeOptimization({
            enabled: true,
            n_trials: nTrials,
            timeout_seconds: timeoutSeconds,
          }),
        ),
      ).toEqual({})
    },
  )

  it('accepts a missing historical optimization configuration', () => {
    expect(
      validateOptimizationConfig(undefined),
    ).toEqual({})
  })

  it.each([
    null,
    [],
    true,
    'enabled',
    15,
  ])(
    'rejects an invalid optimization object: %j',
    (value) => {
      expectFieldError(
        validateOptimizationConfig(value),
        path,
      )
    },
  )

  it.each([
    ['enabled', 'true'],
    ['enabled', 1],
    ['enabled', null],
    ['n_trials', 0],
    ['n_trials', 31],
    ['n_trials', 1.5],
    ['n_trials', '15'],
    ['n_trials', true],
    ['n_trials', NaN],
    ['timeout_seconds', 9],
    ['timeout_seconds', 121],
    ['timeout_seconds', 60.5],
    ['timeout_seconds', '60'],
    ['timeout_seconds', Infinity],
  ])(
    'rejects invalid %s: %s',
    (field, value) => {
      const errors = validateOptimizationConfig(
        makeOptimization({
          [field]: value,
        }),
      )

      expectFieldError(
        errors,
        `${path}.${field}`,
      )
    },
  )

  it.each([
    'enabled',
    'n_trials',
    'timeout_seconds',
  ])(
    'rejects a missing %s field in an editable configuration',
    (field) => {
      const optimization = makeOptimization()

      delete optimization[field]

      expectFieldError(
        validateOptimizationConfig(optimization),
        `${path}.${field}`,
      )
    },
  )

  it('rejects unsupported optimization fields', () => {
    expectFieldError(
      validateOptimizationConfig(
        makeOptimization({
          unsupported_option: true,
        }),
      ),
      path,
    )
  })

  it('validates the search budget even when disabled', () => {
    const errors = validateOptimizationConfig(
      makeOptimization({
        enabled: false,
        n_trials: 0,
        timeout_seconds: 121,
      }),
    )

    expectFieldError(
      errors,
      `${path}.n_trials`,
    )

    expectFieldError(
      errors,
      `${path}.timeout_seconds`,
    )
  })

  it('accepts historical training configurations', () => {
    const training =
      createDefaultTrainingConfig()

    delete training.optimization

    expect(
      validateTrainingConfig(training),
    ).toEqual({})
  })

  it('includes optimization errors in complete form validation', () => {
    const form = makeValidForm()

    form.configuration.training.optimization =
      makeOptimization({
        enabled: true,
        n_trials: 31,
      })

    expectFieldError(
      validateExperimentForm(form, DATASET),
      `${path}.n_trials`,
    )
  })

  it('preserves optimization settings in create and update payloads', () => {
    const form = makeValidForm()

    const optimization = makeOptimization({
      enabled: true,
      n_trials: 10,
      timeout_seconds: 90,
    })

    form.configuration.training.optimization =
      optimization

    const createPayload =
      buildExperimentCreatePayload(
        form,
        DATASET,
      )

    const updatePayload =
      buildExperimentUpdatePayload(
        form,
        DATASET,
      )

    for (const payload of [
      createPayload,
      updatePayload,
    ]) {
      expect(
        payload.configuration.training.optimization,
      ).toEqual(optimization)

      expect(
        payload.configuration.training.optimization,
      ).not.toBe(optimization)
    }
  })
})
