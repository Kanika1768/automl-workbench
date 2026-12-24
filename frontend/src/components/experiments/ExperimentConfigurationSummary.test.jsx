
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  render,
  screen,
  within,
} from '@testing-library/react'

import {
  ExperimentConfigurationSummary,
} from './ExperimentConfigurationSummary'

import {
  makeExperimentConfiguration,
} from '../../test/experimentFixtures'

import {
  makeDataset,
} from '../../test/datasetFixtures'


// ============================================================
// Test helpers
// ============================================================

function renderSummary({
  configuration = makeExperimentConfiguration(),
  dataset = makeDataset(),
} = {}) {
  return render(
    <ExperimentConfigurationSummary
      configuration={configuration}
      dataset={dataset}
    />,
  )
}


function getField(label, scope = screen) {
  const term = scope.getByText(label, {
    selector: 'dt',
    exact: true,
  })

  const value = term.nextElementSibling

  expect(value?.tagName).toBe('DD')

  return value
}


function expectField(
  label,
  expectedValue,
  scope = screen,
) {
  expect(
    getField(label, scope).textContent,
  ).toBe(String(expectedValue))
}


function getModelScope(modelName) {
  const heading = screen.getByRole('heading', {
    name: modelName,
    level: 4,
  })

  const modelContainer =
    heading.parentElement.parentElement

  return within(modelContainer)
}


function deepFreeze(value) {
  if (
    value !== null &&
    typeof value === 'object' &&
    !Object.isFrozen(value)
  ) {
    Object.values(value).forEach(deepFreeze)

    Object.freeze(value)
  }

  return value
}


// ============================================================
// Configuration structure
// ============================================================

describe('Experiment configuration summary structure', () => {
  it('renders an accessible configuration region', () => {
    renderSummary()

    expect(
      screen.getByRole('region', {
        name: 'Experiment configuration',
      }),
    ).toBeInTheDocument()
  })


  it.each([
    'Feature selection',
    'Preprocessing',
    'Data splitting',
    'Evaluation strategy',
    'Model configuration',
  ])('renders the %s section', (title) => {
    renderSummary()

    expect(
      screen.getByRole('heading', {
        name: title,
        level: 3,
      }),
    ).toBeInTheDocument()
  })


  it('renders a read-only configuration interface', () => {
    renderSummary()

    expect(
      screen.queryByRole('textbox'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('combobox'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('checkbox'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('button'),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Feature selection
// ============================================================

describe('Experiment feature selection summary', () => {
  it('displays the associated dataset name', () => {
    renderSummary({
      dataset: makeDataset({
        name: 'Customer retention dataset',
      }),
    })

    expectField(
      'Dataset',
      'Customer retention dataset',
    )
  })


  it('displays the configured target column', () => {
    renderSummary()

    expectField('Target column', 'churn')
  })


  it('displays a non-default target column', () => {
    renderSummary({
      configuration:
        makeExperimentConfiguration('active'),
    })

    expectField('Target column', 'active')
  })


  it('calculates features when no columns are excluded', () => {
    renderSummary()

    expectField('Input features', '3')
    expectField('Excluded columns', 'None')
  })


  it.each([
    [['age'], 2],
    [['income'], 2],
    [['active'], 2],
    [['age', 'income'], 1],
    [['income', 'active'], 1],
  ])(
    'calculates features after excluding %j',
    (excludedColumns, expectedCount) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .feature_selection.excluded_columns =
          excludedColumns

      renderSummary({ configuration })

      expectField(
        'Input features',
        expectedCount,
      )
    },
  )


  it('renders all excluded columns', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.data_preparation
      .feature_selection.excluded_columns = [
        'age',
        'income',
      ]

    renderSummary({ configuration })

    const list = screen.getByRole('list', {
      name: 'Excluded columns',
    })

    expect(
      within(list).getAllByRole('listitem'),
    ).toHaveLength(2)

    expect(
      within(list).getByText('age'),
    ).toBeInTheDocument()

    expect(
      within(list).getByText('income'),
    ).toBeInTheDocument()
  })


  it('uses actual column metadata rather than row count', () => {
    renderSummary({
      dataset: makeDataset({
        row_count: 10000,
      }),
    })

    expectField('Input features', '3')
  })


  it.each([
    null,
    {},
    { name: 'Dataset without columns' },
    { column_names: null },
    { column_names: [] },
    { column_names: 'age,churn,income' },
  ])(
    'handles unavailable dataset metadata: %j',
    (dataset) => {
      renderSummary({ dataset })

      expectField('Input features', '—')
      expectField('Target column', 'churn')
    },
  )


  it('handles a missing dataset name', () => {
    renderSummary({ dataset: null })

    expectField('Dataset', '—')
  })


  it('does not calculate features for an unknown target', () => {
    renderSummary({
      configuration:
        makeExperimentConfiguration(
          'unknown_target',
        ),
    })

    expectField('Input features', '—')
  })


  it.each([
    [['unknown_column']],
    [['churn']],
    [['age', 'age']],
  ])(
    'does not calculate features for invalid exclusions: %j',
    (excludedColumns) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .feature_selection.excluded_columns =
          excludedColumns

      renderSummary({ configuration })

      expectField('Input features', '—')
    },
  )


  it.each([
    null,
    undefined,
    'age',
    {},
  ])(
    'handles malformed exclusion metadata: %j',
    (excludedColumns) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .feature_selection.excluded_columns =
          excludedColumns

      renderSummary({ configuration })

      expectField('Excluded columns', '—')
      expectField('Input features', '—')
    },
  )
})


// ============================================================
// Preprocessing
// ============================================================

describe('Experiment preprocessing summary', () => {
  it('displays the default preprocessing configuration', () => {
    renderSummary()

    expectField(
      'Numerical imputation',
      'Median',
    )

    expectField(
      'Categorical imputation',
      'Most frequent',
    )

    expectField(
      'Numerical scaling',
      'Standard scaling',
    )
  })


  it.each([
    ['mean', 'Mean'],
    ['median', 'Median'],
  ])(
    'displays numerical imputation %s',
    (strategy, label) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .preprocessing.numerical_imputation =
          strategy

      renderSummary({ configuration })

      expectField(
        'Numerical imputation',
        label,
      )
    },
  )


  it.each([
    ['most_frequent', 'Most frequent'],
    ['constant', 'Constant value'],
  ])(
    'displays categorical imputation %s',
    (strategy, label) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .preprocessing.categorical_imputation =
          strategy

      renderSummary({ configuration })

      expectField(
        'Categorical imputation',
        label,
      )
    },
  )


  it.each([
    ['standard', 'Standard scaling'],
    ['minmax', 'Min-max scaling'],
    ['robust', 'Robust scaling'],
    ['none', 'No scaling'],
  ])(
    'displays numerical scaling %s',
    (strategy, label) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .preprocessing.numerical_scaling =
          strategy

      renderSummary({ configuration })

      expectField(
        'Numerical scaling',
        label,
      )
    },
  )


  it('hides an inactive categorical fill value', () => {
    renderSummary()

    expect(
      screen.queryByText(
        'Categorical fill value',
        { selector: 'dt' },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText('__MISSING__'),
    ).not.toBeInTheDocument()
  })


  it.each([
    '__MISSING__',
    'UNKNOWN',
    'Not available',
    '  Missing category  ',
    'अनुपलब्ध',
  ])(
    'preserves the configured constant fill value: %s',
    (fillValue) => {
      const configuration =
        makeExperimentConfiguration()

      const preprocessing =
        configuration.data_preparation
          .preprocessing

      preprocessing.categorical_imputation =
        'constant'

      preprocessing.categorical_fill_value =
        fillValue

      renderSummary({ configuration })

      expectField(
        'Categorical fill value',
        fillValue,
      )
    },
  )


  it.each([
    '',
    '   ',
    null,
    undefined,
  ])(
    'handles an unavailable constant fill value: %j',
    (fillValue) => {
      const configuration =
        makeExperimentConfiguration()

      const preprocessing =
        configuration.data_preparation
          .preprocessing

      preprocessing.categorical_imputation =
        'constant'

      preprocessing.categorical_fill_value =
        fillValue

      renderSummary({ configuration })

      expectField(
        'Categorical fill value',
        '—',
      )
    },
  )


  it.each([
    ['numerical_imputation', 'Numerical imputation'],
    ['categorical_imputation', 'Categorical imputation'],
    ['numerical_scaling', 'Numerical scaling'],
  ])(
    'handles unsupported preprocessing option %s',
    (field, label) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .preprocessing[field] = 'unsupported'

      renderSummary({ configuration })

      expectField(label, '—')
    },
  )
})


// ============================================================
// Train-test split
// ============================================================

describe('Experiment data splitting summary', () => {
  it.each([
    [0.1, '90.00%', '10.00%'],
    [0.15, '85.00%', '15.00%'],
    [0.2, '80.00%', '20.00%'],
    [0.25, '75.00%', '25.00%'],
    [0.3, '70.00%', '30.00%'],
    [0.35, '65.00%', '35.00%'],
    [0.4, '60.00%', '40.00%'],
  ])(
    'displays the configured test proportion %s',
    (testSize, trainingLabel, testingLabel) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .split.test_size = testSize

      renderSummary({ configuration })

      expect(
        screen.getByText(trainingLabel),
      ).toBeInTheDocument()

      expect(
        screen.getByText(testingLabel),
      ).toBeInTheDocument()
    },
  )


  it.each([
    0,
    1,
    42,
    123,
    4294967295,
  ])(
    'preserves split random state %s',
    (randomState) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .split.random_state = randomState

      renderSummary({ configuration })

      expectField(
        'Split random state',
        randomState,
      )
    },
  )


  it.each([
    0,
    -0.1,
    0.09,
    0.41,
    1,
    NaN,
    Infinity,
    -Infinity,
    '0.2',
    null,
    undefined,
    true,
  ])(
    'does not display misleading proportions for %j',
    (testSize) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .split.test_size = testSize

      renderSummary({ configuration })

      expect(
        screen.getByText(
          'Split configuration unavailable.',
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByText('Training set'),
      ).not.toBeInTheDocument()

      expect(
        screen.queryByText('Testing set'),
      ).not.toBeInTheDocument()
    },
  )
})


// ============================================================
// Model selection
// ============================================================

const modelCases = [
  ['logistic_regression', 'Logistic Regression'],
  ['knn', 'K-Nearest Neighbors'],
  ['decision_tree', 'Decision Tree'],
  ['random_forest', 'Random Forest'],
  ['svm', 'Support Vector Machine'],
]


describe('Experiment model selection summary', () => {
  it('renders all five default algorithms', () => {
    renderSummary()

    expect(
      screen.getByText('5 algorithms selected'),
    ).toBeInTheDocument()

    for (const [, label] of modelCases) {
      expect(
        screen.getByRole('heading', {
          name: label,
          level: 4,
        }),
      ).toBeInTheDocument()
    }

    expect(
      screen.getAllByText('Selected'),
    ).toHaveLength(5)
  })


  it.each(modelCases)(
    'renders only the selected algorithm %s',
    (modelName, modelLabel) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models = [
        modelName,
      ]

      renderSummary({ configuration })

      expect(
        screen.getByText('1 algorithm selected'),
      ).toBeInTheDocument()

      expect(
        screen.getAllByRole('heading', {
          level: 4,
        }),
      ).toHaveLength(1)

      expect(
        screen.getByRole('heading', {
          name: modelLabel,
          level: 4,
        }),
      ).toBeInTheDocument()
    },
  )


  it('preserves the configured algorithm order', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selected_models = [
      'svm',
      'knn',
      'random_forest',
    ]

    renderSummary({ configuration })

    const headings = screen.getAllByRole(
      'heading',
      { level: 4 },
    )

    expect(
      headings.map(
        (heading) => heading.textContent,
      ),
    ).toEqual([
      'Support Vector Machine',
      'K-Nearest Neighbors',
      'Random Forest',
    ])
  })


  it.each([
    [[]],
    [null],
    [undefined],
    ['svm'],
    [{}],
  ])(
    'handles unavailable selected algorithms: %j',
    (selectedModels) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models =
        selectedModels

      renderSummary({ configuration })

      expect(
        screen.getByText(
          'No selected algorithms available.',
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByRole('heading', {
          level: 4,
        }),
      ).not.toBeInTheDocument()
    },
  )


  it.each([
    'unsupported_model',
    'constructor',
    '__proto__',
  ])(
    'handles an unsupported algorithm %s',
    (modelName) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models = [
        modelName,
      ]

      renderSummary({ configuration })

      expect(
        screen.getByRole('heading', {
          name: 'Unknown model',
          level: 4,
        }),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          'Hyperparameter definitions unavailable.',
        ),
      ).toBeInTheDocument()
    },
  )
})


// ============================================================
// Hyperparameters
//
// Expected labels and values are deliberately specified
// independently of the production metadata.
// ============================================================

const hyperparameterCases = [
  [
    'logistic_regression',
    'Logistic Regression',
    'C',
    'Regularization strength (C)',
    1,
    0.0001,
  ],
  [
    'logistic_regression',
    'Logistic Regression',
    'max_iter',
    'Maximum iterations',
    1000,
    2500,
  ],
  [
    'logistic_regression',
    'Logistic Regression',
    'class_weight',
    'Class weight',
    'None',
    'balanced',
  ],
  [
    'knn',
    'K-Nearest Neighbors',
    'n_neighbors',
    'Number of neighbors',
    5,
    17,
  ],
  [
    'knn',
    'K-Nearest Neighbors',
    'weights',
    'Neighbor weights',
    'uniform',
    'distance',
  ],
  [
    'knn',
    'K-Nearest Neighbors',
    'p',
    'Minkowski distance parameter',
    2,
    1,
  ],
  [
    'decision_tree',
    'Decision Tree',
    'criterion',
    'Split criterion',
    'gini',
    'entropy',
  ],
  [
    'decision_tree',
    'Decision Tree',
    'max_depth',
    'Maximum depth',
    'Unlimited',
    12,
  ],
  [
    'decision_tree',
    'Decision Tree',
    'min_samples_split',
    'Minimum samples to split',
    2,
    8,
  ],
  [
    'decision_tree',
    'Decision Tree',
    'min_samples_leaf',
    'Minimum samples per leaf',
    1,
    4,
  ],
  [
    'decision_tree',
    'Decision Tree',
    'class_weight',
    'Class weight',
    'None',
    'balanced',
  ],
  [
    'random_forest',
    'Random Forest',
    'n_estimators',
    'Number of estimators',
    100,
    350,
  ],
  [
    'random_forest',
    'Random Forest',
    'criterion',
    'Split criterion',
    'gini',
    'log_loss',
  ],
  [
    'random_forest',
    'Random Forest',
    'max_depth',
    'Maximum depth',
    'Unlimited',
    20,
  ],
  [
    'random_forest',
    'Random Forest',
    'min_samples_split',
    'Minimum samples to split',
    2,
    10,
  ],
  [
    'random_forest',
    'Random Forest',
    'min_samples_leaf',
    'Minimum samples per leaf',
    1,
    6,
  ],
  [
    'random_forest',
    'Random Forest',
    'class_weight',
    'Class weight',
    'None',
    'balanced',
  ],
  [
    'svm',
    'Support Vector Machine',
    'C',
    'Regularization strength (C)',
    1,
    2.5,
  ],
  [
    'svm',
    'Support Vector Machine',
    'kernel',
    'Kernel',
    'rbf',
    'poly',
  ],
  [
    'svm',
    'Support Vector Machine',
    'gamma',
    'Kernel coefficient (gamma)',
    'scale',
    0.000001,
  ],
  [
    'svm',
    'Support Vector Machine',
    'degree',
    'Polynomial degree',
    3,
    5,
  ],
  [
    'svm',
    'Support Vector Machine',
    'class_weight',
    'Class weight',
    'None',
    'balanced',
  ],
]


describe('Experiment hyperparameter defaults', () => {
  it.each(hyperparameterCases)(
    'displays the default %s / %s / %s',
    (
      modelName,
      modelLabel,
      parameter,
      fieldLabel,
      expectedValue,
    ) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models = [
        modelName,
      ]

      renderSummary({ configuration })

      expectField(
        fieldLabel,
        expectedValue,
        getModelScope(modelLabel),
      )

      expect(
        configuration.training.hyperparameters[
          modelName
        ],
      ).toHaveProperty(parameter)
    },
  )
})


describe('Experiment custom hyperparameters', () => {
  it.each(hyperparameterCases)(
    'preserves the configured %s / %s / %s',
    (
      modelName,
      modelLabel,
      parameter,
      fieldLabel,
      defaultValue,
      customValue,
    ) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models = [
        modelName,
      ]

      configuration.training.hyperparameters[
        modelName
      ][parameter] = customValue

      renderSummary({ configuration })

      const scope = getModelScope(modelLabel)

      expectField(
        fieldLabel,
        customValue,
        scope,
      )

      expect(
        getField(fieldLabel, scope).textContent,
      ).not.toBe(String(defaultValue))
    },
  )


  it.each([
    'scale',
    'auto',
    0.000001,
    0.25,
    1000,
  ])(
    'preserves SVM gamma value %s',
    (gamma) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selected_models = [
        'svm',
      ]

      configuration.training
        .hyperparameters.svm.gamma = gamma

      renderSummary({ configuration })

      expectField(
        'Kernel coefficient (gamma)',
        gamma,
        getModelScope(
          'Support Vector Machine',
        ),
      )
    },
  )


  it('keeps shared parameter values independent between models', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.hyperparameters
      .logistic_regression.C = 0.25

    configuration.training.hyperparameters
      .svm.C = 50

    renderSummary({ configuration })

    expectField(
      'Regularization strength (C)',
      '0.25',
      getModelScope('Logistic Regression'),
    )

    expectField(
      'Regularization strength (C)',
      '50',
      getModelScope(
        'Support Vector Machine',
      ),
    )
  })


  it('distinguishes missing depth from unlimited depth', () => {
    const configuration =
      makeExperimentConfiguration()

    delete configuration.training
      .hyperparameters.decision_tree.max_depth

    renderSummary({ configuration })

    expectField(
      'Maximum depth',
      '—',
      getModelScope('Decision Tree'),
    )

    expectField(
      'Maximum depth',
      'Unlimited',
      getModelScope('Random Forest'),
    )
  })


  it('distinguishes missing class weight from null class weight', () => {
    const configuration =
      makeExperimentConfiguration()

    delete configuration.training
      .hyperparameters.logistic_regression
      .class_weight

    renderSummary({ configuration })

    expectField(
      'Class weight',
      '—',
      getModelScope('Logistic Regression'),
    )

    expectField(
      'Class weight',
      'None',
      getModelScope('Random Forest'),
    )
  })


  it.each([
    null,
    undefined,
    NaN,
    Infinity,
    '',
    '   ',
    {},
    true,
  ])(
    'handles unavailable regularization value %j',
    (value) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.hyperparameters
        .logistic_regression.C = value

      renderSummary({ configuration })

      expectField(
        'Regularization strength (C)',
        '—',
        getModelScope('Logistic Regression'),
      )
    },
  )


  it('does not substitute defaults for missing hyperparameters', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selected_models = [
      'random_forest',
    ]

    configuration.training.hyperparameters
      .random_forest = {}

    renderSummary({ configuration })

    const scope =
      getModelScope('Random Forest')

    expectField(
      'Number of estimators',
      '—',
      scope,
    )

    expectField(
      'Maximum depth',
      '—',
      scope,
    )

    expectField(
      'Class weight',
      '—',
      scope,
    )
  })
})


// ============================================================
// Evaluation strategy
// ============================================================

describe('Experiment evaluation strategy summary', () => {
  it.each([
    ['accuracy', 'Accuracy'],
    ['precision_macro', 'Macro Precision'],
    ['recall_macro', 'Macro Recall'],
    ['f1_macro', 'Macro F1'],
    ['f1_weighted', 'Weighted F1'],
    ['balanced_accuracy', 'Balanced Accuracy'],
  ])(
    'displays model selection metric %s',
    (metric, label) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.selection_metric =
        metric

      renderSummary({ configuration })

      expectField('Selection metric', label)
    },
  )


  it.each([
    2, 3, 4, 5, 6, 7, 8, 9, 10,
  ])(
    'displays %s cross-validation folds',
    (folds) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training
        .cross_validation.n_splits = folds

      renderSummary({ configuration })

      expectField(
        'Cross-validation folds',
        folds,
      )
    },
  )


  it.each([
    [0, 0, 0],
    [42, 42, 42],
    [10, 20, 30],
    [4294967295, 123, 456],
  ])(
    'preserves independent random states %s, %s and %s',
    (splitSeed, trainingSeed, cvSeed) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.data_preparation
        .split.random_state = splitSeed

      configuration.training.random_state =
        trainingSeed

      configuration.training.cross_validation
        .random_state = cvSeed

      renderSummary({ configuration })

      expectField(
        'Split random state',
        splitSeed,
      )

      expectField(
        'Training random state',
        trainingSeed,
      )

      expectField(
        'Cross-validation random state',
        cvSeed,
      )
    },
  )


  it('handles an unsupported selection metric', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selection_metric =
      'unsupported_metric'

    renderSummary({ configuration })

    expectField(
      'Selection metric',
      'Unknown metric',
    )
  })


  it('handles missing cross-validation settings', () => {
    const configuration =
      makeExperimentConfiguration()

    delete configuration.training.cross_validation

    renderSummary({ configuration })

    expectField(
      'Cross-validation folds',
      '—',
    )

    expectField(
      'Cross-validation random state',
      '—',
    )
  })
})


// ============================================================
// Defensive rendering
// ============================================================

describe('Experiment configuration defensive rendering', () => {
  it.each([
    null,
    {},
    { data_preparation: null },
    { training: null },
    {
      data_preparation: {},
      training: {},
    },
  ])(
    'renders incomplete configuration safely: %j',
    (configuration) => {
      renderSummary({ configuration })

      expect(
        screen.getByRole('region', {
          name: 'Experiment configuration',
        }),
      ).toBeInTheDocument()

      expectField('Target column', '—')
      expectField('Input features', '—')
      expectField('Numerical imputation', '—')
      expectField('Numerical scaling', '—')

      expect(
        screen.getByText(
          'Split configuration unavailable.',
        ),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          'No selected algorithms available.',
        ),
      ).toBeInTheDocument()
    },
  )


  it('renders safely when both props are omitted', () => {
    render(
      <ExperimentConfigurationSummary />,
    )

    expectField('Dataset', '—')
    expectField('Target column', '—')
    expectField('Input features', '—')
  })


  it('does not fabricate a training result', () => {
    renderSummary()

    expect(
      screen.queryByText(
        /training completed/i,
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        /best performing model/i,
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Component updates and immutability
// ============================================================

describe('Experiment configuration summary updates', () => {
  it('updates the target and excluded features', () => {
    const dataset = makeDataset()

    const initial =
      makeExperimentConfiguration('churn')

    const updated =
      makeExperimentConfiguration('active')

    updated.data_preparation
      .feature_selection.excluded_columns = [
        'income',
      ]

    const { rerender } = renderSummary({
      configuration: initial,
      dataset,
    })

    expectField('Target column', 'churn')
    expectField('Input features', '3')

    rerender(
      <ExperimentConfigurationSummary
        configuration={updated}
        dataset={dataset}
      />,
    )

    expectField('Target column', 'active')
    expectField('Input features', '2')
  })


  it('updates feature counts when metadata becomes available', () => {
    const configuration =
      makeExperimentConfiguration()

    const { rerender } = renderSummary({
      configuration,
      dataset: null,
    })

    expectField('Input features', '—')

    rerender(
      <ExperimentConfigurationSummary
        configuration={configuration}
        dataset={makeDataset()}
      />,
    )

    expectField('Input features', '3')
  })


  it('clears metadata when the dataset becomes unavailable', () => {
    const configuration =
      makeExperimentConfiguration()

    const { rerender } = renderSummary({
      configuration,
    })

    expectField('Input features', '3')

    rerender(
      <ExperimentConfigurationSummary
        configuration={configuration}
        dataset={null}
      />,
    )

    expectField('Dataset', '—')
    expectField('Input features', '—')
  })


  it('updates the selected models and removes stale model cards', () => {
    const initial =
      makeExperimentConfiguration()

    initial.training.selected_models = [
      'logistic_regression',
    ]

    const updated =
      makeExperimentConfiguration()

    updated.training.selected_models = [
      'random_forest',
    ]

    const { rerender } = renderSummary({
      configuration: initial,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Logistic Regression',
        level: 4,
      }),
    ).toBeInTheDocument()

    rerender(
      <ExperimentConfigurationSummary
        configuration={updated}
        dataset={makeDataset()}
      />,
    )

    expect(
      screen.queryByRole('heading', {
        name: 'Logistic Regression',
        level: 4,
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('heading', {
        name: 'Random Forest',
        level: 4,
      }),
    ).toBeInTheDocument()
  })


  it('updates conditional preprocessing fields', () => {
    const initial =
      makeExperimentConfiguration()

    const updated =
      makeExperimentConfiguration()

    updated.data_preparation
      .preprocessing.categorical_imputation =
        'constant'

    updated.data_preparation
      .preprocessing.categorical_fill_value =
        'UNKNOWN'

    const { rerender } = renderSummary({
      configuration: initial,
    })

    expect(
      screen.queryByText(
        'Categorical fill value',
        { selector: 'dt' },
      ),
    ).not.toBeInTheDocument()

    rerender(
      <ExperimentConfigurationSummary
        configuration={updated}
        dataset={makeDataset()}
      />,
    )

    expectField(
      'Categorical fill value',
      'UNKNOWN',
    )

    rerender(
      <ExperimentConfigurationSummary
        configuration={initial}
        dataset={makeDataset()}
      />,
    )

    expect(
      screen.queryByText(
        'Categorical fill value',
        { selector: 'dt' },
      ),
    ).not.toBeInTheDocument()
  })


  it('does not mutate the supplied configuration or dataset', () => {
    const configuration =
      makeExperimentConfiguration()

    const dataset = makeDataset()

    const originalConfiguration =
      JSON.stringify(configuration)

    const originalDataset =
      JSON.stringify(dataset)

    deepFreeze(configuration)
    deepFreeze(dataset)

    renderSummary({
      configuration,
      dataset,
    })

    expect(
      JSON.stringify(configuration),
    ).toBe(originalConfiguration)

    expect(
      JSON.stringify(dataset),
    ).toBe(originalDataset)
  })
})


// ============================================================
// Hyperparameter optimization summary
// ============================================================

describe('Experiment optimization summary', () => {
  it('displays standard training without additional trials', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.optimization = {
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    }

    renderSummary({ configuration })

    expectField('Training strategy', 'Standard')
    expectField('Trials per algorithm', '15')

    expectField(
      'Search timeout per algorithm',
      '60 seconds',
    )

    expectField('Maximum additional trials', '0')

    expect(
      screen.queryByText(
        'Configured baseline hyperparameters',
      ),
    ).not.toBeInTheDocument()
  })

  it('displays the optimized training budget and baseline parameters', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selected_models = [
      'logistic_regression',
      'random_forest',
    ]

    configuration.training.optimization = {
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    }

    renderSummary({ configuration })

    expectField('Training strategy', 'Optimized')
    expectField('Trials per algorithm', '12')

    expectField(
      'Search timeout per algorithm',
      '90 seconds',
    )

    expectField('Maximum additional trials', '24')

    expect(
      screen.getByText(
        'Configured baseline hyperparameters',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /Search timeouts are soft limits checked/,
      ),
    ).toBeInTheDocument()
  })

  it('supports historical configurations without optimization settings', () => {
    const configuration =
      makeExperimentConfiguration()

    delete configuration.training.optimization

    renderSummary({ configuration })

    expectField('Training strategy', 'Standard')
    expectField('Trials per algorithm', '15')

    expectField(
      'Search timeout per algorithm',
      '60 seconds',
    )

    expectField('Maximum additional trials', '0')

    expect(
      configuration.training.optimization,
    ).toBeUndefined()
  })

  it.each([0, 31, 2.5, '15', null])(
    'does not calculate a budget for invalid trial count %j',
    (trials) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.optimization = {
        enabled: true,
        n_trials: trials,
        timeout_seconds: 60,
      }

      renderSummary({ configuration })

      expectField('Trials per algorithm', '—')

      expectField(
        'Maximum additional trials',
        '—',
      )
    },
  )

  it.each([9, 121, 60.5, '60', null])(
    'displays a fallback for invalid timeout %j',
    (timeout) => {
      const configuration =
        makeExperimentConfiguration()

      configuration.training.optimization = {
        enabled: true,
        n_trials: 15,
        timeout_seconds: timeout,
      }

      renderSummary({ configuration })

      expectField(
        'Search timeout per algorithm',
        '—',
      )
    },
  )

  it('does not inflate the budget for duplicate algorithms', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selected_models = [
      'logistic_regression',
      'logistic_regression',
    ]

    configuration.training.optimization = {
      enabled: true,
      n_trials: 15,
      timeout_seconds: 60,
    }

    renderSummary({ configuration })

    expectField(
      'Maximum additional trials',
      '—',
    )
  })

  it('handles an explicitly invalid optimization configuration', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.optimization = null

    renderSummary({ configuration })

    expectField('Training strategy', '—')
    expectField('Trials per algorithm', '—')

    expectField(
      'Search timeout per algorithm',
      '—',
    )

    expectField(
      'Maximum additional trials',
      '—',
    )
  })

  it('handles unavailable training configuration', () => {
    renderSummary({ configuration: null })

    expectField('Training strategy', '—')

    expectField(
      'Maximum additional trials',
      '—',
    )
  })

  it('does not mutate the optimization configuration', () => {
    const configuration =
      makeExperimentConfiguration()

    configuration.training.selected_models = [
      'logistic_regression',
    ]

    configuration.training.optimization = {
      enabled: true,
      n_trials: 30,
      timeout_seconds: 120,
    }

    const original = structuredClone(configuration)

    deepFreeze(configuration)

    renderSummary({ configuration })

    expectField('Training strategy', 'Optimized')

    expectField(
      'Maximum additional trials',
      '30',
    )

    expect(configuration).toEqual(original)
  })
})
