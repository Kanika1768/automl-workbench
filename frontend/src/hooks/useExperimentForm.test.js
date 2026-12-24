
import {
  act,
  renderHook,
} from '@testing-library/react'

import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  useExperimentForm,
} from './useExperimentForm'

import {
  createDefaultExperimentForm,
  createDefaultModelHyperparameters,
  SUPPORTED_MODELS,
  SUPPORTED_SELECTION_METRICS,
  HYPERPARAMETER_DEFINITIONS,
} from '../lib/experimentConfig'

import {
  ExperimentValidationError,
} from '../lib/experimentValidation'

import {
  DATASET_ID,
  makeDataset,
} from '../test/datasetFixtures'

import {
  makeExperiment,
} from '../test/experimentFixtures'


// ============================================================
// Test fixtures and helpers
// ============================================================

const SECOND_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const STEP_IDS = [
  'details',
  'features',
  'preparation',
  'models',
  'evaluation',
  'review',
]

function renderExperimentForm(options = {}) {
  return renderHook(
    (props) => useExperimentForm(props),
    {
      initialProps: {
        dataset: makeDataset(),
        ...options,
      },
    },
  )
}

function completeDetails(result) {
  act(() => {
    result.current.setDatasetId(DATASET_ID)

    result.current.setName(
      'Customer churn classification',
    )

    result.current.setDescription(
      'Compare classification algorithms.',
    )
  })
}

function completeValidForm(result) {
  completeDetails(result)

  act(() => {
    result.current.setTargetColumn('churn')
  })
}

function getPreparation(result) {
  return result.current.form
    .configuration.data_preparation
}

function getTraining(result) {
  return result.current.form
    .configuration.training
}

function getFeatures(result) {
  return getPreparation(result)
    .feature_selection
}


// ============================================================
// Initialization
// ============================================================

describe('useExperimentForm initialization', () => {
  it('initializes the default experiment form', () => {
    const { result } = renderExperimentForm()

    expect(result.current.form).toEqual(
      createDefaultExperimentForm(),
    )
  })

  it('initializes create mode', () => {
    const { result } = renderExperimentForm()

    expect(result.current.mode).toBe('create')

    expect(result.current.isEditMode).toBe(false)
  })

  it('starts at the details step', () => {
    const { result } = renderExperimentForm()

    expect(result.current.currentStep)
      .toBe('details')

    expect(
      result.current.currentStepDefinition.title,
    ).toBe('Experiment details')
  })

  it('initializes the correct progress', () => {
    const { result } = renderExperimentForm()

    expect(result.current.progress).toEqual({
      currentStep: 1,
      totalSteps: 6,
      percentage: 17,
    })
  })

  it('starts with the first-step flag enabled', () => {
    const { result } = renderExperimentForm()

    expect(result.current.isFirstStep).toBe(true)

    expect(result.current.isLastStep).toBe(false)
  })

  it('starts without visible validation errors', () => {
    const { result } = renderExperimentForm()

    expect(result.current.errors).toEqual({})

    expect(result.current.validatedSteps)
      .toEqual([])
  })

  it('detects incomplete initial configuration', () => {
    const { result } = renderExperimentForm()

    expect(result.current.isCurrentStepValid)
      .toBe(false)

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('starts with a clean form', () => {
    const { result } = renderExperimentForm()

    expect(result.current.isDirty).toBe(false)
  })

  it('supports initialization without options', () => {
    const { result } = renderHook(
      () => useExperimentForm(),
    )

    expect(result.current.mode).toBe('create')

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('creates independent state for separate hook instances', () => {
    const first = renderExperimentForm()

    const second = renderExperimentForm()

    act(() => {
      first.result.current.setName(
        'First experiment',
      )
    })

    expect(first.result.current.form.name)
      .toBe('First experiment')

    expect(second.result.current.form.name)
      .toBe('')
  })
})


// ============================================================
// Experiment details
// ============================================================

describe('useExperimentForm experiment details', () => {
  it('updates the experiment name', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setName('Churn experiment')
    })

    expect(result.current.form.name)
      .toBe('Churn experiment')
  })

  it('updates the description', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setDescription(
        'Compare five classifiers.',
      )
    })

    expect(result.current.form.description)
      .toBe('Compare five classifiers.')
  })

  it('preserves raw input whitespace while editing', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setName('  Experiment  ')

      result.current.setDescription('  Notes  ')
    })

    expect(result.current.form.name)
      .toBe('  Experiment  ')

    expect(result.current.form.description)
      .toBe('  Notes  ')
  })

  it('marks the form dirty after modification', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setName('New experiment')
    })

    expect(result.current.isDirty).toBe(true)
  })

  it('becomes clean when original values are restored', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setName('New experiment')
    })

    act(() => {
      result.current.setName('')
    })

    expect(result.current.isDirty).toBe(false)
  })

  it('preserves configuration when details change', () => {
    const { result } = renderExperimentForm()

    const configuration =
      result.current.form.configuration

    act(() => {
      result.current.setName('Updated name')

      result.current.setDescription(
        'Updated description',
      )
    })

    expect(result.current.form.configuration)
      .toBe(configuration)
  })

  it('recognizes valid details independently of feature selection', () => {
    const { result } = renderExperimentForm()

    completeDetails(result)

    expect(result.current.isCurrentStepValid)
      .toBe(true)

    expect(result.current.isFormValid)
      .toBe(false)
  })
})


// ============================================================
// Dataset selection
// ============================================================

describe('useExperimentForm dataset selection', () => {
  it('updates the selected dataset ID', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.form.dataset_id)
      .toBe(DATASET_ID)
  })

  it('resets target and exclusions when changing datasets', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.toggleExcludedColumn('age')
    })

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )
    })

    expect(getFeatures(result)).toEqual({
      target_column: '',
      excluded_columns: [],
    })
  })

  it('preserves unrelated configuration during dataset changes', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setPreprocessingField(
        'numerical_imputation',
        'mean',
      )

      result.current.setSplitField(
        'test_size',
        0.3,
      )

      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        250,
      )

      result.current.setEvaluationField(
        'selection_metric',
        'accuracy',
      )
    })

    const previousForm =
      structuredClone(result.current.form)

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )
    })

    expect(result.current.form.name)
      .toBe(previousForm.name)

    expect(result.current.form.description)
      .toBe(previousForm.description)

    expect(getPreparation(result).preprocessing)
      .toEqual(
        previousForm.configuration
          .data_preparation.preprocessing,
      )

    expect(getPreparation(result).split)
      .toEqual(
        previousForm.configuration
          .data_preparation.split,
      )

    expect(getTraining(result)).toEqual(
      previousForm.configuration.training,
    )
  })

  it('preserves feature selection when selecting the same dataset', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.toggleExcludedColumn('age')
    })

    const previousForm = result.current.form

    act(() => {
      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.form)
      .toBe(previousForm)

    expect(getFeatures(result)).toEqual({
      target_column: 'churn',
      excluded_columns: ['age'],
    })
  })

  it('returns to details when the dataset changes', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    expect(result.current.currentStep)
      .toBe('review')

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )
    })

    expect(result.current.currentStep)
      .toBe('details')
  })

  it('clears validation visibility when changing datasets', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.validateCurrentStep()
    })

    expect(result.current.validatedSteps)
      .toEqual(['details'])

    act(() => {
      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.validatedSteps)
      .toEqual([])

    expect(result.current.errors).toEqual({})
  })

  it('supports clearing the dataset selection', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setDatasetId('')
    })

    expect(result.current.form.dataset_id)
      .toBe('')

    expect(getFeatures(result).target_column)
      .toBe('')

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each(
    [null, undefined, 123, true, {}, []]
      .map((value) => [value]),
  )(
    'rejects non-string dataset identifier %j',
    (value) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setDatasetId(value),
      ).toThrow(TypeError)
    },
  )

  it('revalidates when dataset metadata becomes available', () => {
    const { result, rerender } =
      renderExperimentForm({
        dataset: null,
      })

    completeValidForm(result)

    expect(result.current.isFormValid)
      .toBe(false)

    rerender({
      dataset: makeDataset(),
    })

    expect(result.current.isFormValid)
      .toBe(true)
  })

  it('rejects metadata for a different dataset', () => {
    const { result, rerender } =
      renderExperimentForm()

    completeValidForm(result)

    expect(result.current.isFormValid)
      .toBe(true)

    rerender({
      dataset: makeDataset({
        id: SECOND_DATASET_ID,
      }),
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })
})


// ============================================================
// Feature selection
// ============================================================

describe('useExperimentForm feature selection', () => {
  it('updates the target column', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setTargetColumn('churn')
    })

    expect(getFeatures(result).target_column)
      .toBe('churn')
  })

  it('removes the new target from excluded columns', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setExcludedColumns([
        'age',
        'churn',
        'income',
      ])

      result.current.setTargetColumn('churn')
    })

    expect(getFeatures(result)).toEqual({
      target_column: 'churn',
      excluded_columns: ['age', 'income'],
    })
  })

  it('does not automatically exclude the previous target', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setTargetColumn('churn')

      result.current.setTargetColumn('active')
    })

    expect(getFeatures(result)).toEqual({
      target_column: 'active',
      excluded_columns: [],
    })
  })

  it('replaces the excluded columns collection', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setExcludedColumns([
        'age',
        'income',
      ])
    })

    expect(getFeatures(result).excluded_columns)
      .toEqual(['age', 'income'])
  })

  it('copies the provided excluded columns array', () => {
    const { result } = renderExperimentForm()

    const columns = ['age']

    act(() => {
      result.current.setExcludedColumns(columns)
    })

    columns.push('income')

    expect(getFeatures(result).excluded_columns)
      .toEqual(['age'])
  })

  it('adds a feature to excluded columns', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.toggleExcludedColumn('age')
    })

    expect(getFeatures(result).excluded_columns)
      .toEqual(['age'])
  })

  it('removes an already excluded feature', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.toggleExcludedColumn('age')

      result.current.toggleExcludedColumn('age')
    })

    expect(getFeatures(result).excluded_columns)
      .toEqual([])
  })

  it('prevents toggling the target as an excluded feature', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.toggleExcludedColumn('churn')
    })

    expect(getFeatures(result).excluded_columns)
      .toEqual([])
  })

  it('detects exclusion of all available input features', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setExcludedColumns([
        'age',
        'income',
        'active',
      ])
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('detects an unknown target column', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setTargetColumn(
        'unknown_column',
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each(
    [null, undefined, 123, true, {}, []]
      .map((value) => [value]),
  )(
    'rejects non-string target column %j',
    (value) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setTargetColumn(value),
      ).toThrow(TypeError)
    },
  )

  it.each(
    [null, undefined, 'age', 123, true, {}]
      .map((value) => [value]),
  )(
    'rejects invalid excluded columns collection %j',
    (value) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setExcludedColumns(value),
      ).toThrow(TypeError)
    },
  )

  it.each(
    [null, undefined, 123, true, {}, []]
      .map((value) => [value]),
  )(
    'rejects non-string excluded column %j',
    (value) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.toggleExcludedColumn(value),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Data preparation
// ============================================================

describe('useExperimentForm data preparation', () => {
  it.each([
    ['numerical_imputation', 'mean'],
    ['categorical_imputation', 'constant'],
    ['numerical_scaling', 'robust'],
    ['categorical_fill_value', 'Unknown'],
  ])(
    'updates preprocessing field %s',
    (field, value) => {
      const { result } = renderExperimentForm()

      act(() => {
        result.current.setPreprocessingField(
          field,
          value,
        )
      })

      expect(
        getPreparation(result)
          .preprocessing[field],
      ).toBe(value)
    },
  )

  it.each([
    ['test_size', 0.3],
    ['random_state', 123],
  ])(
    'updates split field %s',
    (field, value) => {
      const { result } = renderExperimentForm()

      act(() => {
        result.current.setSplitField(
          field,
          value,
        )
      })

      expect(
        getPreparation(result).split[field],
      ).toBe(value)
    },
  )

  it('preserves training when preprocessing changes', () => {
    const { result } = renderExperimentForm()

    const previousTraining = getTraining(result)

    act(() => {
      result.current.setPreprocessingField(
        'numerical_scaling',
        'none',
      )
    })

    expect(getTraining(result))
      .toBe(previousTraining)
  })

  it('preserves feature selection when split settings change', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    const previousFeatures = getFeatures(result)

    act(() => {
      result.current.setSplitField(
        'test_size',
        0.4,
      )
    })

    expect(getFeatures(result))
      .toBe(previousFeatures)
  })

  it('detects an invalid split proportion', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setSplitField(
        'test_size',
        0.9,
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('detects unsupported preprocessing values', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setPreprocessingField(
        'numerical_imputation',
        'unsupported',
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each([
    'unknown',
    'encoding',
    '__proto__',
    'constructor',
  ])(
    'rejects unsupported preprocessing field %s',
    (field) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setPreprocessingField(
          field,
          'value',
        ),
      ).toThrow(TypeError)
    },
  )

  it.each([
    'unknown',
    'train_size',
    '__proto__',
    'constructor',
  ])(
    'rejects unsupported split field %s',
    (field) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setSplitField(field, 1),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Model selection
// ============================================================

describe('useExperimentForm model selection', () => {
  it('selects all supported models by default', () => {
    const { result } = renderExperimentForm()

    expect(getTraining(result).selected_models)
      .toEqual(SUPPORTED_MODELS)
  })

  it('replaces selected algorithms', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setSelectedModels([
        'logistic_regression',
        'random_forest',
      ])
    })

    expect(getTraining(result).selected_models)
      .toEqual([
        'logistic_regression',
        'random_forest',
      ])
  })

  it('copies the supplied model selection array', () => {
    const { result } = renderExperimentForm()

    const models = ['svm']

    act(() => {
      result.current.setSelectedModels(models)
    })

    models.push('knn')

    expect(getTraining(result).selected_models)
      .toEqual(['svm'])
  })

  it.each(SUPPORTED_MODELS)(
    'deselects model %s',
    (model) => {
      const { result } = renderExperimentForm()

      act(() => {
        result.current.toggleModel(model)
      })

      expect(getTraining(result).selected_models)
        .not.toContain(model)
    },
  )

  it.each(SUPPORTED_MODELS)(
    'reselects model %s',
    (model) => {
      const { result } = renderExperimentForm()

      act(() => {
        result.current.toggleModel(model)

        result.current.toggleModel(model)
      })

      expect(getTraining(result).selected_models)
        .toContain(model)

      expect(getTraining(result).selected_models)
        .toHaveLength(5)
    },
  )

  it('preserves hyperparameters when deselecting a model', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        300,
      )

      result.current.toggleModel('random_forest')

      result.current.toggleModel('random_forest')
    })

    expect(
      getTraining(result)
        .hyperparameters.random_forest.n_estimators,
    ).toBe(300)
  })

  it('detects an empty model selection', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setSelectedModels([])
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('detects duplicate selected models', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setSelectedModels([
        'svm',
        'svm',
      ])
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each([
    'xgboost',
    'linear_regression',
    '__proto__',
    'constructor',
    '',
  ])(
    'rejects unsupported model %s',
    (model) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.toggleModel(model),
      ).toThrow(TypeError)
    },
  )

  it.each(
    [null, undefined, 'svm', 123, true, {}]
      .map((value) => [value]),
  )(
    'rejects invalid model collection %j',
    (value) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setSelectedModels(value),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Model hyperparameters
// ============================================================

describe('useExperimentForm hyperparameters', () => {
  const parameterCases = [
    ['logistic_regression', 'C', 2],
    ['logistic_regression', 'max_iter', 2000],
    ['logistic_regression', 'class_weight', 'balanced'],

    ['knn', 'n_neighbors', 7],
    ['knn', 'weights', 'distance'],
    ['knn', 'p', 1],

    ['decision_tree', 'criterion', 'entropy'],
    ['decision_tree', 'max_depth', 10],
    ['decision_tree', 'min_samples_split', 4],
    ['decision_tree', 'min_samples_leaf', 2],
    ['decision_tree', 'class_weight', 'balanced'],

    ['random_forest', 'n_estimators', 250],
    ['random_forest', 'criterion', 'entropy'],
    ['random_forest', 'max_depth', 15],
    ['random_forest', 'min_samples_split', 4],
    ['random_forest', 'min_samples_leaf', 2],
    ['random_forest', 'class_weight', 'balanced'],

    ['svm', 'C', 5],
    ['svm', 'kernel', 'poly'],
    ['svm', 'gamma', 0.1],
    ['svm', 'degree', 4],
    ['svm', 'class_weight', 'balanced'],
  ]

  it('covers every supported hyperparameter definition', () => {
    const definedParameters =
      SUPPORTED_MODELS.flatMap(
        (model) =>
          Object.keys(
            HYPERPARAMETER_DEFINITIONS[model],
          ).map((field) => `${model}.${field}`),
      )

    const testedParameters =
      parameterCases.map(
        ([model, field]) => `${model}.${field}`,
      )

    expect(testedParameters.sort())
      .toEqual(definedParameters.sort())
  })

  it.each(parameterCases)(
    'updates %s hyperparameter %s',
    (model, field, value) => {
      const { result } = renderExperimentForm()

      completeValidForm(result)

      act(() => {
        result.current.setModelHyperparameter(
          model,
          field,
          value,
        )
      })

      expect(
        getTraining(result)
          .hyperparameters[model][field],
      ).toBe(value)

      expect(result.current.isFormValid)
        .toBe(true)
    },
  )

  it.each(SUPPORTED_MODELS)(
    'resets hyperparameters for %s',
    (model) => {
      const { result } = renderExperimentForm()

      const testCase = parameterCases.find(
        ([modelName]) => modelName === model,
      )

      const [, field, value] = testCase

      act(() => {
        result.current.setModelHyperparameter(
          model,
          field,
          value,
        )
      })

      expect(
        getTraining(result)
          .hyperparameters[model][field],
      ).toBe(value)

      act(() => {
        result.current.resetModelHyperparameters(
          model,
        )
      })

      expect(
        getTraining(result).hyperparameters[model],
      ).toEqual(
        createDefaultModelHyperparameters(model),
      )
    },
  )

  it('resets only the requested model', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        300,
      )

      result.current.setModelHyperparameter(
        'svm',
        'C',
        10,
      )

      result.current.resetModelHyperparameters(
        'random_forest',
      )
    })

    expect(
      getTraining(result)
        .hyperparameters.random_forest.n_estimators,
    ).toBe(100)

    expect(
      getTraining(result).hyperparameters.svm.C,
    ).toBe(10)
  })

  it('supports nullable maximum depth', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setModelHyperparameter(
        'decision_tree',
        'max_depth',
        10,
      )

      result.current.setModelHyperparameter(
        'decision_tree',
        'max_depth',
        null,
      )
    })

    expect(
      getTraining(result)
        .hyperparameters.decision_tree.max_depth,
    ).toBeNull()

    expect(result.current.isFormValid)
      .toBe(true)
  })

  it.each(
    ['scale', 'auto', 0.01, 1]
      .map((value) => [value]),
  )(
    'supports SVM gamma value %j',
    (value) => {
      const { result } = renderExperimentForm()

      completeValidForm(result)

      act(() => {
        result.current.setModelHyperparameter(
          'svm',
          'gamma',
          value,
        )
      })

      expect(
        getTraining(result).hyperparameters.svm.gamma,
      ).toBe(value)

      expect(result.current.isFormValid)
        .toBe(true)
    },
  )

  it('detects invalid hyperparameter values', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        0,
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('validates hyperparameters of unselected models', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.toggleModel('random_forest')

      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        0,
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each([
    'unknown',
    '__proto__',
    'constructor',
    'toString',
  ])(
    'rejects unsupported hyperparameter field %s',
    (field) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setModelHyperparameter(
          'random_forest',
          field,
          10,
        ),
      ).toThrow(TypeError)
    },
  )

  it('rejects hyperparameters for unsupported models', () => {
    const { result } = renderExperimentForm()

    expect(() =>
      result.current.setModelHyperparameter(
        'xgboost',
        'n_estimators',
        100,
      ),
    ).toThrow(TypeError)
  })

  it('rejects reset requests for unsupported models', () => {
    const { result } = renderExperimentForm()

    expect(() =>
      result.current.resetModelHyperparameters(
        'xgboost',
      ),
    ).toThrow(TypeError)
  })
})


// ============================================================
// Evaluation configuration
// ============================================================

describe('useExperimentForm evaluation', () => {
  it.each(SUPPORTED_SELECTION_METRICS)(
    'supports selection metric %s',
    (metric) => {
      const { result } = renderExperimentForm()

      completeValidForm(result)

      act(() => {
        result.current.setEvaluationField(
          'selection_metric',
          metric,
        )
      })

      expect(getTraining(result).selection_metric)
        .toBe(metric)

      expect(result.current.isFormValid)
        .toBe(true)
    },
  )

  it.each([2, 3, 4, 5, 6, 7, 8, 9, 10])(
    'supports %i cross-validation folds',
    (folds) => {
      const { result } = renderExperimentForm()

      completeValidForm(result)

      act(() => {
        result.current.setCrossValidationField(
          'n_splits',
          folds,
        )
      })

      expect(
        getTraining(result)
          .cross_validation.n_splits,
      ).toBe(folds)

      expect(result.current.isFormValid)
        .toBe(true)
    },
  )

  it('maintains independent random states', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setSplitField(
        'random_state',
        10,
      )

      result.current.setEvaluationField(
        'random_state',
        20,
      )

      result.current.setCrossValidationField(
        'random_state',
        30,
      )
    })

    expect(getPreparation(result).split.random_state)
      .toBe(10)

    expect(getTraining(result).random_state)
      .toBe(20)

    expect(
      getTraining(result)
        .cross_validation.random_state,
    ).toBe(30)
  })

  it('detects invalid cross-validation folds', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setCrossValidationField(
        'n_splits',
        1,
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it('detects an invalid selection metric', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setEvaluationField(
        'selection_metric',
        'unsupported',
      )
    })

    expect(result.current.isFormValid)
      .toBe(false)
  })

  it.each([
    'unknown',
    'selected_models',
    '__proto__',
    'constructor',
  ])(
    'rejects unsupported evaluation field %s',
    (field) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setEvaluationField(
          field,
          10,
        ),
      ).toThrow(TypeError)
    },
  )

  it.each([
    'unknown',
    'shuffle',
    '__proto__',
    'constructor',
  ])(
    'rejects unsupported cross-validation field %s',
    (field) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.setCrossValidationField(
          field,
          10,
        ),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Wizard navigation
// ============================================================

describe('useExperimentForm wizard navigation', () => {
  it('blocks advancement from incomplete details', () => {
    const { result } = renderExperimentForm()

    let advanced

    act(() => {
      advanced = result.current.nextStep()
    })

    expect(advanced).toBe(false)

    expect(result.current.currentStep)
      .toBe('details')

    expect(result.current.validatedSteps)
      .toContain('details')

    expect(Object.keys(result.current.errors).length)
      .toBeGreaterThan(0)
  })

  it('advances from valid details to feature selection', () => {
    const { result } = renderExperimentForm()

    completeDetails(result)

    let advanced

    act(() => {
      advanced = result.current.nextStep()
    })

    expect(advanced).toBe(true)

    expect(result.current.currentStep)
      .toBe('features')
  })

  it('blocks feature selection without a target', () => {
    const { result } = renderExperimentForm()

    completeDetails(result)

    act(() => {
      result.current.nextStep()
    })

    act(() => {
      result.current.nextStep()
    })

    expect(result.current.currentStep)
      .toBe('features')

    expect(result.current.validatedSteps)
      .toContain('features')
  })

  it('supports sequential navigation through all six steps', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    for (const step of STEP_IDS.slice(1)) {
      act(() => {
        result.current.nextStep()
      })

      expect(result.current.currentStep)
        .toBe(step)
    }

    expect(result.current.isLastStep)
      .toBe(true)

    expect(result.current.progress.percentage)
      .toBe(100)
  })

  it('supports sequential backward navigation', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    for (
      const step of STEP_IDS.slice(0, -1).reverse()
    ) {
      act(() => {
        result.current.previousStep()
      })

      expect(result.current.currentStep)
        .toBe(step)
    }

    expect(result.current.isFirstStep)
      .toBe(true)
  })

  it('does not navigate before the first step', () => {
    const { result } = renderExperimentForm()

    let moved

    act(() => {
      moved = result.current.previousStep()
    })

    expect(moved).toBe(false)

    expect(result.current.currentStep)
      .toBe('details')
  })

  it('does not navigate beyond review', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    let moved

    act(() => {
      moved = result.current.nextStep()
    })

    expect(moved).toBe(false)

    expect(result.current.currentStep)
      .toBe('review')
  })

  it.each(STEP_IDS)(
    'supports direct navigation to valid step %s',
    (step) => {
      const { result } = renderExperimentForm()

      completeValidForm(result)

      act(() => {
        result.current.goToStep(step)
      })

      expect(result.current.currentStep)
        .toBe(step)
    },
  )

  it('redirects to the first invalid preceding step', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setSplitField(
        'test_size',
        0.9,
      )
    })

    let moved

    act(() => {
      moved = result.current.goToStep('review')
    })

    expect(moved).toBe(false)

    expect(result.current.currentStep)
      .toBe('preparation')

    expect(result.current.validatedSteps)
      .toContain('preparation')
  })

  it('allows backward navigation despite invalid configuration', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('models')
    })

    act(() => {
      result.current.setSelectedModels([])
    })

    act(() => {
      result.current.previousStep()
    })

    expect(result.current.currentStep)
      .toBe('preparation')
  })

  it('preserves configuration during navigation', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    const previousForm = result.current.form

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.goToStep('details')
    })

    expect(result.current.form)
      .toBe(previousForm)
  })

  it.each(
    ['', 'unknown', null, undefined, 1, {}, []]
      .map((value) => [value]),
  )(
    'rejects invalid navigation destination %j',
    (step) => {
      const { result } = renderExperimentForm()

      expect(() =>
        result.current.goToStep(step),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Validation visibility
// ============================================================

describe('useExperimentForm validation visibility', () => {
  it('calculates errors without initially displaying them', () => {
    const { result } = renderExperimentForm()

    expect(result.current.errors).toEqual({})

    expect(
      Object.keys(result.current.currentStepErrors)
        .length,
    ).toBeGreaterThan(0)
  })

  it('displays errors after explicit step validation', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.validateCurrentStep()
    })

    expect(result.current.errors)
      .toEqual(result.current.currentStepErrors)
  })

  it('returns the current validation errors', () => {
    const { result } = renderExperimentForm()

    let errors

    act(() => {
      errors = result.current.validateCurrentStep()
    })

    expect(errors)
      .toEqual(result.current.currentStepErrors)
  })

  it('does not duplicate validated step identifiers', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.validateCurrentStep()

      result.current.validateCurrentStep()
    })

    expect(result.current.validatedSteps)
      .toEqual(['details'])
  })

  it('clears visible errors after correcting the configuration', () => {
    const { result } = renderExperimentForm()

    completeDetails(result)

    act(() => {
      result.current.setName('')
    })

    act(() => {
      result.current.validateCurrentStep()
    })

    expect(Object.keys(result.current.errors).length)
      .toBeGreaterThan(0)

    act(() => {
      result.current.setName('Corrected experiment')
    })

    expect(result.current.errors).toEqual({})

    expect(result.current.isCurrentStepValid)
      .toBe(true)
  })

  it('shows new errors on a previously validated step', () => {
    const { result } = renderExperimentForm()

    completeDetails(result)

    act(() => {
      result.current.validateCurrentStep()
    })

    expect(result.current.errors).toEqual({})

    act(() => {
      result.current.setName('')
    })

    expect(Object.keys(result.current.errors).length)
      .toBeGreaterThan(0)
  })

  it('revalidates visible errors after metadata changes', () => {
    const { result, rerender } =
      renderExperimentForm({
        dataset: null,
      })

    completeDetails(result)

    act(() => {
      result.current.validateCurrentStep()
    })

    expect(Object.keys(result.current.errors).length)
      .toBeGreaterThan(0)

    rerender({
      dataset: makeDataset(),
    })

    expect(result.current.errors).toEqual({})
  })
})


// ============================================================
// Submission validation
// ============================================================

describe('useExperimentForm submission validation', () => {
  it('accepts a complete valid configuration', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    let valid

    act(() => {
      valid = result.current.validateForSubmission()
    })

    expect(valid).toBe(true)

    expect(result.current.formErrors).toEqual({})
  })

  it('rejects an incomplete configuration', () => {
    const { result } = renderExperimentForm()

    let valid

    act(() => {
      valid = result.current.validateForSubmission()
    })

    expect(valid).toBe(false)

    expect(result.current.currentStep)
      .toBe('details')
  })

  it('returns to invalid feature selection', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.setTargetColumn('')
    })

    act(() => {
      result.current.validateForSubmission()
    })

    expect(result.current.currentStep)
      .toBe('features')

    expect(result.current.validatedSteps)
      .toContain('features')
  })

  it('returns to invalid model configuration', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.setSelectedModels([])
    })

    act(() => {
      result.current.validateForSubmission()
    })

    expect(result.current.currentStep)
      .toBe('models')
  })

  it('returns to the earliest invalid step', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.setName('')

      result.current.setSelectedModels([])
    })

    act(() => {
      result.current.validateForSubmission()
    })

    expect(result.current.currentStep)
      .toBe('details')
  })
})


// ============================================================
// Create payload generation
// ============================================================

describe('useExperimentForm create payload', () => {
  it('builds the complete create request', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    expect(result.current.buildPayload()).toEqual({
      dataset_id: DATASET_ID,

      name: 'Customer churn classification',

      description:
        'Compare classification algorithms.',

      configuration:
        result.current.form.configuration,
    })
  })

  it('normalizes experiment name and description', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setName('  Experiment  ')

      result.current.setDescription('  Notes  ')
    })

    const payload = result.current.buildPayload()

    expect(payload.name).toBe('Experiment')

    expect(payload.description).toBe('Notes')
  })

  it('converts an empty description to null', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setDescription('   ')
    })

    expect(
      result.current.buildPayload().description,
    ).toBeNull()
  })

  it('rejects invalid payload generation', () => {
    const { result } = renderExperimentForm()

    expect(() =>
      result.current.buildPayload(),
    ).toThrow(ExperimentValidationError)
  })

  it('returns an independent configuration payload', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    const payload = result.current.buildPayload()

    payload.configuration.training
      .hyperparameters.random_forest.n_estimators =
        500

    expect(
      getTraining(result)
        .hyperparameters.random_forest.n_estimators,
    ).toBe(100)
  })

  it('preserves raw form values during payload normalization', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setName('  Experiment  ')
    })

    result.current.buildPayload()

    expect(result.current.form.name)
      .toBe('  Experiment  ')
  })
})


// ============================================================
// Edit mode
// ============================================================

describe('useExperimentForm edit mode', () => {
  it('initializes edit mode', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    expect(result.current.mode).toBe('edit')

    expect(result.current.isEditMode).toBe(true)
  })

  it('hydrates the persisted experiment configuration', () => {
    const experiment = makeExperiment()

    const { result } = renderExperimentForm({
      initialExperiment: experiment,
    })

    expect(result.current.form).toEqual({
      dataset_id: experiment.dataset_id,
      name: experiment.name,
      description: experiment.description,
      configuration: experiment.configuration,
    })
  })

  it('normalizes a null saved description', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment({
        description: null,
      }),
    })

    expect(result.current.form.description)
      .toBe('')
  })

  it('does not mark hydrated configuration as dirty', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    expect(result.current.isDirty).toBe(false)
  })

  it('recognizes valid persisted configuration', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    expect(result.current.isFormValid)
      .toBe(true)
  })

  it('prevents changing the original dataset', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    const previousForm = result.current.form

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )
    })

    expect(result.current.form.dataset_id)
      .toBe(DATASET_ID)

    expect(result.current.form)
      .toBe(previousForm)
  })

  it('prevents clearing the original dataset', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    act(() => {
      result.current.setDatasetId('')
    })

    expect(result.current.form.dataset_id)
      .toBe(DATASET_ID)
  })

  it('allows editing the experiment name', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    act(() => {
      result.current.setName('Updated experiment')
    })

    expect(result.current.form.name)
      .toBe('Updated experiment')

    expect(result.current.isDirty).toBe(true)
  })

  it('allows editing model hyperparameters', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        350,
      )
    })

    expect(
      getTraining(result)
        .hyperparameters.random_forest.n_estimators,
    ).toBe(350)
  })

  it('builds an update payload without dataset ID', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    act(() => {
      result.current.setName('Updated experiment')
    })

    const payload = result.current.buildPayload()

    expect(payload).toEqual({
      name: 'Updated experiment',

      description:
        result.current.form.description,

      configuration:
        result.current.form.configuration,
    })

    expect(payload).not.toHaveProperty('dataset_id')

    expect(payload).not.toHaveProperty('id')

    expect(payload).not.toHaveProperty('created_at')
  })

  it('rejects invalid update payloads', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    act(() => {
      result.current.setName('')
    })

    expect(() =>
      result.current.buildPayload(),
    ).toThrow(ExperimentValidationError)
  })

  it('does not mutate the original experiment', () => {
    const experiment = makeExperiment()

    const original = structuredClone(experiment)

    const { result } = renderExperimentForm({
      initialExperiment: experiment,
    })

    act(() => {
      result.current.setName('Changed name')

      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        400,
      )
    })

    expect(experiment).toEqual(original)
  })

  it('captures initial configuration only when mounted', () => {
    const experiment = makeExperiment()

    const { result, rerender } =
      renderExperimentForm({
        initialExperiment: experiment,
      })

    act(() => {
      result.current.setName('Unsaved changes')
    })

    rerender({
      dataset: makeDataset(),

      initialExperiment: makeExperiment({
        name: 'Different experiment',
      }),
    })

    expect(result.current.form.name)
      .toBe('Unsaved changes')
  })
})


// ============================================================
// Reset behavior
// ============================================================

describe('useExperimentForm reset', () => {
  it('restores default configuration in create mode', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setSplitField(
        'test_size',
        0.4,
      )

      result.current.toggleModel('svm')
    })

    act(() => {
      result.current.resetForm()
    })

    expect(result.current.form)
      .toEqual(createDefaultExperimentForm())

    expect(result.current.isDirty).toBe(false)
  })

  it('restores persisted configuration in edit mode', () => {
    const { result } = renderExperimentForm({
      initialExperiment: makeExperiment(),
    })

    const originalForm =
      structuredClone(result.current.form)

    act(() => {
      result.current.setName('Changed name')

      result.current.toggleModel('knn')
    })

    act(() => {
      result.current.resetForm()
    })

    expect(result.current.form)
      .toEqual(originalForm)

    expect(result.current.isDirty).toBe(false)

    expect(result.current.isEditMode).toBe(true)
  })

  it('returns to the first wizard step', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.resetForm()
    })

    expect(result.current.currentStep)
      .toBe('details')
  })

  it('clears validation visibility', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.validateCurrentStep()
    })

    act(() => {
      result.current.resetForm()
    })

    expect(result.current.validatedSteps)
      .toEqual([])

    expect(result.current.errors).toEqual({})
  })
})


// ============================================================
// Immutability and batched updates
// ============================================================

describe('useExperimentForm state immutability', () => {
  it('does not mutate previous form snapshots', () => {
    const { result } = renderExperimentForm()

    const previousForm = result.current.form

    const original =
      structuredClone(previousForm)

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        300,
      )
    })

    expect(previousForm).toEqual(original)

    expect(result.current.form)
      .not.toBe(previousForm)
  })

  it('preserves unrelated nested object references', () => {
    const { result } = renderExperimentForm()

    const previousPreparation =
      getPreparation(result)

    const previousSvm =
      getTraining(result).hyperparameters.svm

    act(() => {
      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        200,
      )
    })

    expect(getPreparation(result))
      .toBe(previousPreparation)

    expect(
      getTraining(result).hyperparameters.svm,
    ).toBe(previousSvm)
  })

  it('preserves multiple batched configuration updates', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setName('Batched experiment')

      result.current.setDescription('Description')

      result.current.setSplitField(
        'test_size',
        0.3,
      )

      result.current.setEvaluationField(
        'selection_metric',
        'accuracy',
      )

      result.current.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        200,
      )
    })

    expect(result.current.form.name)
      .toBe('Batched experiment')

    expect(result.current.form.description)
      .toBe('Description')

    expect(getPreparation(result).split.test_size)
      .toBe(0.3)

    expect(getTraining(result).selection_metric)
      .toBe('accuracy')

    expect(
      getTraining(result)
        .hyperparameters.random_forest.n_estimators,
    ).toBe(200)
  })

  it('preserves multiple batched feature toggles', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.toggleExcludedColumn('age')

      result.current.toggleExcludedColumn('income')

      result.current.toggleExcludedColumn('age')
    })

    expect(getFeatures(result).excluded_columns)
      .toEqual(['income'])
  })

  it('preserves multiple batched model toggles', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.toggleModel('svm')

      result.current.toggleModel('knn')

      result.current.toggleModel('svm')
    })

    expect(getTraining(result).selected_models)
      .toContain('svm')

    expect(getTraining(result).selected_models)
      .not.toContain('knn')
  })
})

describe('useExperimentForm batched dataset selection', () => {
  it('honors the final dataset selection within a batch', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )

      result.current.setDatasetId(
        DATASET_ID,
      )
    })

    expect(result.current.form.dataset_id)
      .toBe(DATASET_ID)

    expect(getFeatures(result)).toEqual({
      target_column: '',
      excluded_columns: [],
    })
  })

  it('honors clearing a dataset within the same batch', () => {
    const { result } = renderExperimentForm()

    act(() => {
      result.current.setDatasetId(DATASET_ID)

      result.current.setDatasetId('')
    })

    expect(result.current.form.dataset_id)
      .toBe('')
  })

  it('honors the final selection across multiple dataset changes', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )

      result.current.setDatasetId(DATASET_ID)

      result.current.setDatasetId(
        SECOND_DATASET_ID,
      )

      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.form.dataset_id)
      .toBe(DATASET_ID)
  })
})

describe('useExperimentForm dataset navigation preservation', () => {
  it('preserves the current step when selecting the same dataset', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.goToStep('review')
    })

    act(() => {
      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.currentStep)
      .toBe('review')

    expect(getFeatures(result).target_column)
      .toBe('churn')
  })

  it('preserves validation visibility when selecting the same dataset', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.validateCurrentStep()
    })

    const previousSteps =
      result.current.validatedSteps

    act(() => {
      result.current.setDatasetId(DATASET_ID)
    })

    expect(result.current.validatedSteps)
      .toBe(previousSteps)
  })
})


// ============================================================
// Hyperparameter optimization
// ============================================================

describe('useExperimentForm optimization', () => {
  it('initializes standard training by default', () => {
    const { result } = renderExperimentForm()

    expect(
      getTraining(result).optimization,
    ).toEqual({
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    })
  })

  it('preserves batched optimization updates without mutation', () => {
    const { result } = renderExperimentForm()

    const previousTraining = getTraining(result)

    const previousOptimization =
      previousTraining.optimization

    const previousPreparation =
      getPreparation(result)

    act(() => {
      result.current.setOptimizationField(
        'enabled',
        true,
      )

      result.current.setOptimizationField(
        'n_trials',
        20,
      )

      result.current.setOptimizationField(
        'timeout_seconds',
        90,
      )
    })

    expect(
      getTraining(result).optimization,
    ).toEqual({
      enabled: true,
      n_trials: 20,
      timeout_seconds: 90,
    })

    expect(previousOptimization).toEqual({
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    })

    expect(
      getTraining(result).hyperparameters,
    ).toBe(previousTraining.hyperparameters)

    expect(
      getPreparation(result),
    ).toBe(previousPreparation)

    expect(result.current.isDirty).toBe(true)
  })

  it('rejects unsupported optimization fields', () => {
    const { result } = renderExperimentForm()

    expect(() => {
      result.current.setOptimizationField(
        'unsupported_option',
        true,
      )
    }).toThrow(TypeError)
  })

  it('validates optimization settings before submission', () => {
    const { result } = renderExperimentForm()

    completeValidForm(result)

    act(() => {
      result.current.setOptimizationField(
        'enabled',
        true,
      )

      result.current.setOptimizationField(
        'n_trials',
        31,
      )
    })

    expect(result.current.isFormValid).toBe(false)

    expect(() => {
      result.current.buildPayload()
    }).toThrow(ExperimentValidationError)

    act(() => {
      result.current.setOptimizationField(
        'n_trials',
        15,
      )
    })

    expect(result.current.isFormValid).toBe(true)

    expect(
      result.current.buildPayload()
        .configuration.training.optimization,
    ).toEqual({
      enabled: true,
      n_trials: 15,
      timeout_seconds: 60,
    })
  })

  it('normalizes historical experiments without marking them dirty', () => {
    const experiment = makeExperiment()

    delete experiment.configuration
      .training.optimization

    const original = structuredClone(experiment)

    const { result } = renderExperimentForm({
      initialExperiment: experiment,
    })

    expect(
      getTraining(result).optimization,
    ).toEqual({
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    })

    expect(result.current.isDirty).toBe(false)

    expect(experiment).toEqual(original)
  })

  it('preserves saved optimization settings and restores them on reset', () => {
    const experiment = makeExperiment()

    experiment.configuration.training.optimization = {
      enabled: true,
      n_trials: 10,
      timeout_seconds: 90,
    }

    const original = structuredClone(experiment)

    const { result } = renderExperimentForm({
      initialExperiment: experiment,
    })

    expect(
      getTraining(result).optimization,
    ).toEqual({
      enabled: true,
      n_trials: 10,
      timeout_seconds: 90,
    })

    expect(result.current.isDirty).toBe(false)

    act(() => {
      result.current.setOptimizationField(
        'n_trials',
        25,
      )
    })

    expect(result.current.isDirty).toBe(true)

    act(() => {
      result.current.resetForm()
    })

    expect(
      getTraining(result).optimization,
    ).toEqual({
      enabled: true,
      n_trials: 10,
      timeout_seconds: 90,
    })

    expect(result.current.isDirty).toBe(false)

    expect(experiment).toEqual(original)
  })
})
