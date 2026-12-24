
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { ModelConfigurationStep } from './ModelConfigurationStep'

import {
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  createDefaultExperimentConfig,
  createDefaultModelHyperparameters,
} from '../../../lib/experimentConfig'

import {
  validateSelectedModels,
  validateHyperparameters,
  validateExperimentConfig,
} from '../../../lib/experimentValidation'

import {
  useExperimentForm,
} from '../../../hooks/useExperimentForm'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'

import {
  makeDataset,
} from '../../../test/datasetFixtures'


// ============================================================
// Test constants
// ============================================================

const TRAINING_PATH =
  'configuration.training'

const SELECTION_PATH =
  `${TRAINING_PATH}.selected_models`

const HYPERPARAMETER_PATH =
  `${TRAINING_PATH}.hyperparameters`

const DATASET = makeDataset()

const MODEL_CASES = [
  {
    modelName: 'logistic_regression',
    count: 3,
  },
  {
    modelName: 'knn',
    count: 3,
  },
  {
    modelName: 'decision_tree',
    count: 5,
  },
  {
    modelName: 'random_forest',
    count: 6,
  },
  {
    modelName: 'svm',
    count: 5,
  },
]


// ============================================================
// Configuration fixtures
// ============================================================

function makeForm(
  selectedModels = [...SUPPORTED_MODELS],
) {
  const configuration =
    createDefaultExperimentConfig('churn')

  configuration.training.selected_models =
    [...selectedModels]

  return {
    dataset_id: DATASET.id,
    name: 'Customer churn classification',
    description: 'Compare classification models.',
    configuration,
  }
}


// ============================================================
// Rendering helpers
// ============================================================

function renderConfiguration(overrides = {}) {
  const props = {
    form: makeForm(),
    errors: {},
    onToggleModel: vi.fn(),
    onSelectedModelsChange: vi.fn(),
    onModelHyperparameterChange: vi.fn(),
    onResetModelHyperparameters: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <ModelConfigurationStep {...props} />,
    ),
    props,
  }
}


function getCheckbox(modelName) {
  const model = MODEL_OPTIONS.find(
    (option) => option.value === modelName,
  )

  return screen.getByRole('checkbox', {
    name: model.label,
    exact: true,
  })
}


function toggleModel(modelName) {
  fireEvent.click(getCheckbox(modelName))
}


function getAlgorithmSelector() {
  return screen.getByRole('combobox', {
    name: 'Algorithm to configure',
  })
}


function selectAlgorithm(modelName) {
  fireEvent.change(getAlgorithmSelector(), {
    target: { value: modelName },
  })
}


function getNumericField(label) {
  return screen.getByRole('spinbutton', {
    name: label,
    exact: true,
  })
}


function changeNumericField(label, value) {
  fireEvent.change(getNumericField(label), {
    target: { value: String(value) },
  })
}


function getSelectAllButton() {
  return screen.getByRole('button', {
    name: 'Select all',
    exact: true,
  })
}


function getClearButton() {
  return screen.getByRole('button', {
    name: 'Clear selection',
    exact: true,
  })
}


function getResetButton() {
  return screen.getByRole('button', {
    name: 'Reset defaults',
    exact: true,
  })
}


function getOverview() {
  return screen.getByLabelText(
    'Model configuration overview',
  )
}


function expectOverviewValue(label, value) {
  const term = within(getOverview())
    .getByText(label, { exact: true })

  expect(term.tagName).toBe('DT')

  expect(
    term.nextElementSibling?.tagName,
  ).toBe('DD')

  expect(
    term.nextElementSibling?.textContent
      .replace(/\s+/g, ' ')
      .trim(),
  ).toBe(String(value))
}


function expectOverview(
  selectedCount,
  selectedParameterCount,
) {
  expectOverviewValue(
    'Selected algorithms',
    `${selectedCount} / 5`,
  )

  expectOverviewValue(
    'Selected model hyperparameters',
    selectedParameterCount,
  )

  expectOverviewValue(
    'Total configurable hyperparameters',
    22,
  )
}


// ============================================================
// Real form hook integration harness
// ============================================================

function IntegratedConfiguration({
  initialSelection = [...SUPPORTED_MODELS],
  initialHyperparameters,
  disabled = false,
}) {
  const configuration =
    createDefaultExperimentConfig('churn')

  configuration.training.selected_models =
    [...initialSelection]

  if (initialHyperparameters) {
    configuration.training.hyperparameters =
      structuredClone(initialHyperparameters)
  }

  const state = useExperimentForm({
    initialExperiment: makeExperiment({
      configuration,
    }),
    dataset: DATASET,
  })

  const training =
    state.form.configuration.training

  const errors = {
    ...validateSelectedModels(
      training.selected_models,
    ),
    ...validateHyperparameters(
      training.hyperparameters,
    ),
  }

  return (
    <>
      <ModelConfigurationStep
        form={state.form}
        errors={errors}
        onToggleModel={state.toggleModel}
        onSelectedModelsChange={
          state.setSelectedModels
        }
        onModelHyperparameterChange={
          state.setModelHyperparameter
        }
        onResetModelHyperparameters={
          state.resetModelHyperparameters
        }
        disabled={disabled}
      />

      <output data-testid="form-state">
        {JSON.stringify(state.form)}
      </output>

      <output data-testid="validation-state">
        {JSON.stringify(errors)}
      </output>
    </>
  )
}


function readFormState() {
  return JSON.parse(
    screen.getByTestId('form-state')
      .textContent,
  )
}


function readTrainingState() {
  return readFormState()
    .configuration.training
}


function readHyperparameters() {
  return readTrainingState()
    .hyperparameters
}


function readValidationErrors() {
  return JSON.parse(
    screen.getByTestId('validation-state')
      .textContent,
  )
}


// ============================================================
// Rendering and configuration overview
// ============================================================

describe('ModelConfigurationStep rendering', () => {
  it('renders the algorithm selection section', () => {
    renderConfiguration()

    expect(
      screen.getByRole('heading', {
        name: 'Classification algorithms',
      }),
    ).toBeInTheDocument()
  })

  it('renders the hyperparameter editor', () => {
    renderConfiguration()

    expect(
      screen.getByRole('heading', {
        name: 'Algorithm hyperparameters',
      }),
    ).toBeInTheDocument()
  })

  it('renders all five classification algorithms', () => {
    renderConfiguration()

    for (const modelName of SUPPORTED_MODELS) {
      expect(
        getCheckbox(modelName),
      ).toBeInTheDocument()
    }
  })

  it('explains hyperparameters and learned parameters', () => {
    renderConfiguration()

    expect(
      screen.getByText(
        'Hyperparameters and learned parameters',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('displays the default configuration overview', () => {
    renderConfiguration()

    expectOverview(5, 22)
  })

  it('displays zero selected algorithms', () => {
    renderConfiguration({
      form: makeForm([]),
    })

    expectOverview(0, 0)
  })

  it.each(MODEL_CASES)(
    'displays the correct count for $modelName',
    ({ modelName, count }) => {
      renderConfiguration({
        form: makeForm([modelName]),
      })

      expectOverview(1, count)
    },
  )

  it('counts hyperparameters across multiple algorithms', () => {
    renderConfiguration({
      form: makeForm([
        'logistic_regression',
        'random_forest',
        'svm',
      ]),
    })

    expectOverview(3, 14)
  })

  it('does not double-count duplicate algorithms', () => {
    renderConfiguration({
      form: makeForm([
        'random_forest',
        'random_forest',
      ]),
    })

    expectOverview(1, 6)
  })

  it('does not count unsupported algorithms', () => {
    renderConfiguration({
      form: makeForm([
        'knn',
        'unsupported_model',
      ]),
    })

    expectOverview(1, 3)
  })

  it('handles a non-array model selection', () => {
    const form = makeForm()

    form.configuration.training
      .selected_models = null

    renderConfiguration({ form })

    expectOverview(0, 0)
  })
})


// ============================================================
// Callback wiring
// ============================================================

describe('ModelConfigurationStep callback wiring', () => {
  it.each(MODEL_CASES)(
    'forwards selection changes for $modelName',
    ({ modelName }) => {
      const { props } =
        renderConfiguration()

      toggleModel(modelName)

      expect(
        props.onToggleModel,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
      )

      expect(
        props.onModelHyperparameterChange,
      ).not.toHaveBeenCalled()
    },
  )

  it('forwards select-all changes', () => {
    const { props } =
      renderConfiguration({
        form: makeForm(['knn']),
      })

    fireEvent.click(getSelectAllButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledExactlyOnceWith(
      [...SUPPORTED_MODELS],
    )
  })

  it('forwards clear-selection changes', () => {
    const { props } =
      renderConfiguration()

    fireEvent.click(getClearButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledExactlyOnceWith([])
  })

  it('forwards typed hyperparameter updates', () => {
    const { props } =
      renderConfiguration()

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      250,
    )

    expect(
      props.onModelHyperparameterChange,
    ).toHaveBeenCalledExactlyOnceWith(
      'random_forest',
      'n_estimators',
      250,
    )

    expect(
      props.onToggleModel,
    ).not.toHaveBeenCalled()
  })

  it.each(MODEL_CASES)(
    'forwards reset requests for $modelName',
    ({ modelName }) => {
      const { props } =
        renderConfiguration()

      selectAlgorithm(modelName)

      fireEvent.click(getResetButton())

      expect(
        props.onResetModelHyperparameters,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
      )

      expect(
        props.onSelectedModelsChange,
      ).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// Validation error routing
// ============================================================

describe('ModelConfigurationStep validation routing', () => {
  it('displays training-level validation errors', () => {
    renderConfiguration({
      errors: {
        [TRAINING_PATH]:
          'Training configuration is invalid.',
      },
    })

    expect(
      screen.getByText(
        'Invalid training configuration',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Training configuration is invalid.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('routes model selection errors to the selection group', () => {
    renderConfiguration({
      errors: {
        [SELECTION_PATH]:
          'Select at least one algorithm.',
      },
    })

    const group = screen.getByRole('group', {
      name: 'Available classification algorithms',
    })

    expect(group).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    expect(group).toHaveAccessibleDescription(
      'Select at least one algorithm.',
    )
  })

  it('routes root hyperparameter errors to the editor', () => {
    renderConfiguration({
      errors: {
        [HYPERPARAMETER_PATH]:
          'Invalid hyperparameter configuration.',
      },
    })

    expect(
      screen.getByText(
        'Invalid hyperparameter configuration.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('routes model-level errors to the intended algorithm', () => {
    renderConfiguration({
      errors: {
        [`${HYPERPARAMETER_PATH}.random_forest`]:
          'Invalid forest configuration.',
      },
    })

    selectAlgorithm('random_forest')

    expect(
      screen.getByText(
        'Invalid forest configuration.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('routes field-level errors to the intended control', () => {
    renderConfiguration({
      errors: {
        [`${HYPERPARAMETER_PATH}.random_forest.n_estimators`]:
          'Enter a valid estimator count.',
      },
    })

    selectAlgorithm('random_forest')

    const input = getNumericField(
      'Number of estimators',
    )

    expect(input).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    expect(input).toHaveAccessibleDescription(
      /Enter a valid estimator count\./,
    )
  })

  it('does not display errors belonging to other wizard steps', () => {
    renderConfiguration({
      errors: {
        name: 'Experiment name is required.',
        [`${TRAINING_PATH}.selection_metric`]:
          'Invalid selection metric.',
        [`${TRAINING_PATH}.cross_validation.n_splits`]:
          'Invalid fold count.',
        'configuration.data_preparation.split.test_size':
          'Invalid test size.',
      },
    })

    expect(
      screen.queryByText(
        'Experiment name is required.',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'Invalid selection metric.',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'Invalid fold count.',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'Invalid test size.',
      ),
    ).not.toBeInTheDocument()
  })

  it('does not accept misleading hyperparameter path prefixes', () => {
    renderConfiguration({
      errors: {
        [`${HYPERPARAMETER_PATH}_unexpected`]:
          'Unrelated configuration error.',
      },
    })

    expect(
      screen.queryByText(
        'Unrelated configuration error.',
      ),
    ).not.toBeInTheDocument()
  })

  it('displays selection and hyperparameter errors together', () => {
    renderConfiguration({
      errors: {
        [SELECTION_PATH]:
          'Invalid algorithm selection.',
        [`${HYPERPARAMETER_PATH}.logistic_regression.C`]:
          'Invalid regularization strength.',
      },
    })

    expect(
      screen.getByText(
        'Invalid algorithm selection.',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      getNumericField(
        'Regularization strength (C)',
      ),
    ).toHaveAccessibleDescription(
      /Invalid regularization strength\./,
    )
  })
})


// ============================================================
// Shared form state integration
// ============================================================

describe('ModelConfigurationStep form integration', () => {
  it('starts with a valid default configuration', () => {
    render(<IntegratedConfiguration />)

    expect(readValidationErrors()).toEqual({})

    expect(
      validateExperimentConfig(
        readFormState().configuration,
        DATASET.column_names,
      ),
    ).toEqual({})
  })

  it('updates overview counts when an algorithm is deselected', () => {
    render(<IntegratedConfiguration />)

    toggleModel('random_forest')

    expectOverview(4, 16)

    expect(
      readTrainingState().selected_models,
    ).not.toContain('random_forest')
  })

  it('updates overview counts when an algorithm is selected', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    toggleModel('random_forest')

    expectOverview(2, 9)

    expect(
      readTrainingState().selected_models,
    ).toEqual([
      'knn',
      'random_forest',
    ])
  })

  it('updates the overview after clearing all algorithms', () => {
    render(<IntegratedConfiguration />)

    fireEvent.click(getClearButton())

    expectOverview(0, 0)

    expect(
      readTrainingState().selected_models,
    ).toEqual([])
  })

  it('restores all overview counts after selecting every algorithm', () => {
    render(
      <IntegratedConfiguration
        initialSelection={[]}
      />,
    )

    fireEvent.click(getSelectAllButton())

    expectOverview(5, 22)

    expect(
      readTrainingState().selected_models,
    ).toEqual([...SUPPORTED_MODELS])
  })

  it('updates the active editor selection status', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['random_forest']}
      />,
    )

    const panel = screen.getByRole('region', {
      name: 'Random Forest',
      exact: true,
    })

    expect(
      within(panel).getByText(
        'Selected for training',
        { exact: true },
      ),
    ).toBeInTheDocument()

    toggleModel('random_forest')

    expect(
      within(panel).getByText(
        'Not selected for training',
        { exact: true },
      ),
    ).toBeInTheDocument()

    toggleModel('random_forest')

    expect(
      within(panel).getByText(
        'Selected for training',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('preserves custom hyperparameters after deselection and reselection', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      250,
    )

    toggleModel('random_forest')
    toggleModel('random_forest')

    expect(
      getNumericField('Number of estimators'),
    ).toHaveValue(250)

    expect(
      readHyperparameters()
        .random_forest.n_estimators,
    ).toBe(250)
  })

  it('preserves all hyperparameters when clearing the selection', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      300,
    )

    const before = readHyperparameters()

    fireEvent.click(getClearButton())

    expect(
      readHyperparameters(),
    ).toEqual(before)
  })

  it('preserves all hyperparameters when selecting every algorithm', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    changeNumericField(
      'Number of neighbors',
      12,
    )

    const before = readHyperparameters()

    fireEvent.click(getSelectAllButton())

    expect(
      readHyperparameters(),
    ).toEqual(before)
  })

  it('allows editing an unselected model without selecting it', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      350,
    )

    expect(
      readHyperparameters()
        .random_forest.n_estimators,
    ).toBe(350)

    expect(
      getCheckbox('random_forest'),
    ).not.toBeChecked()

    expectOverview(1, 3)
  })

  it('does not change overview counts when editing hyperparameters', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      500,
    )

    expectOverview(5, 22)
  })

  it('resets only the intended algorithm without changing selection', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('knn')

    changeNumericField(
      'Number of neighbors',
      15,
    )

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      300,
    )

    const expected = readTrainingState()

    expected.hyperparameters.random_forest =
      createDefaultModelHyperparameters(
        'random_forest',
      )

    fireEvent.click(getResetButton())

    expect(
      readTrainingState(),
    ).toEqual(expected)
  })

  it('preserves unselected status when resetting an algorithm', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      300,
    )

    fireEvent.click(getResetButton())

    expect(
      readHyperparameters().random_forest,
    ).toEqual(
      createDefaultModelHyperparameters(
        'random_forest',
      ),
    )

    expect(
      readTrainingState().selected_models,
    ).toEqual(['knn'])
  })

  it('detects an empty model selection', () => {
    render(<IntegratedConfiguration />)

    fireEvent.click(getClearButton())

    expect(
      readValidationErrors(),
    ).toHaveProperty([SELECTION_PATH])
  })

  it('clears selection errors after selecting an algorithm', () => {
    render(
      <IntegratedConfiguration
        initialSelection={[]}
      />,
    )

    expect(
      readValidationErrors(),
    ).toHaveProperty([SELECTION_PATH])

    toggleModel('knn')

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it('detects invalid hyperparameters in unselected algorithms', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      501,
    )

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${HYPERPARAMETER_PATH}.random_forest.n_estimators`,
    ])

    expect(
      getCheckbox('random_forest'),
    ).not.toBeChecked()
  })

  it('preserves hyperparameter errors when an invalid model is deselected', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      501,
    )

    toggleModel('random_forest')

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${HYPERPARAMETER_PATH}.random_forest.n_estimators`,
    ])
  })

  it('clears hyperparameter errors after correcting the value', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      501,
    )

    expect(
      readValidationErrors(),
    ).not.toEqual({})

    changeNumericField(
      'Number of estimators',
      200,
    )

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it('clears model validation errors after restoring defaults', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      501,
    )

    fireEvent.click(getResetButton())

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it('preserves unrelated errors when resetting one algorithm', () => {
    render(<IntegratedConfiguration />)

    selectAlgorithm('knn')

    changeNumericField(
      'Number of neighbors',
      101,
    )

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      501,
    )

    fireEvent.click(getResetButton())

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${HYPERPARAMETER_PATH}.knn.n_neighbors`,
    ])

    expect(
      readValidationErrors(),
    ).not.toHaveProperty([
      `${HYPERPARAMETER_PATH}.random_forest.n_estimators`,
    ])
  })

  it('preserves non-model configuration during model edits', () => {
    render(<IntegratedConfiguration />)

    const before = readFormState()

    toggleModel('svm')

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      250,
    )

    const expected = structuredClone(before)

    expected.configuration.training
      .selected_models =
        SUPPORTED_MODELS.filter(
          (modelName) => modelName !== 'svm',
        )

    expected.configuration.training
      .hyperparameters.random_forest
      .n_estimators = 250

    expect(readFormState()).toEqual(expected)
  })

  it('produces a valid configuration after combined model edits', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
      />,
    )

    changeNumericField(
      'Number of neighbors',
      12,
    )

    toggleModel('random_forest')

    selectAlgorithm('random_forest')

    changeNumericField(
      'Number of estimators',
      250,
    )

    expect(readValidationErrors()).toEqual({})

    expect(
      validateExperimentConfig(
        readFormState().configuration,
        DATASET.column_names,
      ),
    ).toEqual({})
  })
})


// ============================================================
// Disabled-state integration
// ============================================================

describe('ModelConfigurationStep disabled state', () => {
  it('disables all algorithm checkboxes', () => {
    renderConfiguration({
      disabled: true,
    })

    for (const modelName of SUPPORTED_MODELS) {
      expect(
        getCheckbox(modelName),
      ).toBeDisabled()
    }
  })

  it('disables bulk selection controls', () => {
    renderConfiguration({
      form: makeForm(['knn']),
      disabled: true,
    })

    expect(
      getSelectAllButton(),
    ).toBeDisabled()

    expect(
      getClearButton(),
    ).toBeDisabled()
  })

  it('disables hyperparameter navigation and editing', () => {
    renderConfiguration({
      disabled: true,
    })

    expect(
      getAlgorithmSelector(),
    ).toBeDisabled()

    expect(
      getNumericField(
        'Regularization strength (C)',
      ),
    ).toBeDisabled()

    expect(
      getResetButton(),
    ).toBeDisabled()
  })

  it('prevents selection and hyperparameter callbacks while disabled', () => {
    const { props } =
      renderConfiguration({
        form: makeForm(['knn']),
        disabled: true,
      })

    toggleModel('random_forest')

    fireEvent.click(getSelectAllButton())
    fireEvent.click(getClearButton())

    changeNumericField(
      'Number of neighbors',
      20,
    )

    fireEvent.click(getResetButton())

    expect(
      props.onToggleModel,
    ).not.toHaveBeenCalled()

    expect(
      props.onSelectedModelsChange,
    ).not.toHaveBeenCalled()

    expect(
      props.onModelHyperparameterChange,
    ).not.toHaveBeenCalled()

    expect(
      props.onResetModelHyperparameters,
    ).not.toHaveBeenCalled()
  })

  it('preserves the complete form state while disabled', () => {
    render(
      <IntegratedConfiguration
        initialSelection={['knn']}
        disabled
      />,
    )

    const before = readFormState()

    toggleModel('random_forest')

    fireEvent.click(getSelectAllButton())
    fireEvent.click(getClearButton())

    changeNumericField(
      'Number of neighbors',
      25,
    )

    fireEvent.click(getResetButton())

    expect(readFormState()).toEqual(before)
  })

  it('restores configuration editing when re-enabled', () => {
    const { rerender } = render(
      <IntegratedConfiguration
        initialSelection={['knn']}
        disabled
      />,
    )

    const before = readFormState()

    rerender(
      <IntegratedConfiguration
        initialSelection={['knn']}
        disabled={false}
      />,
    )

    expect(readFormState()).toEqual(before)

    toggleModel('random_forest')

    changeNumericField(
      'Number of neighbors',
      15,
    )

    expectOverview(2, 9)

    expect(
      readHyperparameters().knn.n_neighbors,
    ).toBe(15)
  })
})


// ============================================================
// Hyperparameter optimization
// ============================================================

describe('Hyperparameter optimization controls', () => {
  const OPTIMIZATION_PATH =
    `${TRAINING_PATH}.optimization`

  function getOptimizationCheckbox() {
    return screen.getByRole('checkbox', {
      name: 'Enable automatic hyperparameter optimization',
    })
  }

  function expectOptimizationOverview(label, value) {
    const overview = screen.getByLabelText(
      'Optimization search overview',
    )

    const term = within(overview).getByText(
      label,
      { exact: true },
    )

    expect(term.nextElementSibling)
      .toHaveTextContent(String(value))
  }

  it('displays standard training with default search settings', () => {
    renderConfiguration()

    expect(getOptimizationCheckbox())
      .not.toBeChecked()

    expect(
      getNumericField('Trials per algorithm'),
    ).toHaveValue(15)

    expect(
      getNumericField('Search timeout (seconds)'),
    ).toHaveValue(60)

    expectOptimizationOverview(
      'Training strategy',
      'Standard',
    )

    expectOptimizationOverview(
      'Maximum additional trials',
      0,
    )
  })

  it('forwards optimization changes with the correct value types', () => {
    const onOptimizationChange = vi.fn()

    renderConfiguration({
      onOptimizationChange,
    })

    fireEvent.click(getOptimizationCheckbox())

    changeNumericField(
      'Trials per algorithm',
      20,
    )

    changeNumericField(
      'Search timeout (seconds)',
      90,
    )

    expect(onOptimizationChange.mock.calls)
      .toEqual([
        ['enabled', true],
        ['n_trials', 20],
        ['timeout_seconds', 90],
      ])
  })

  it('calculates the search budget from selected algorithms', () => {
    const form = makeForm([
      'logistic_regression',
      'random_forest',
    ])

    form.configuration.training.optimization = {
      enabled: true,
      n_trials: 10,
      timeout_seconds: 60,
    }

    renderConfiguration({ form })

    expect(getOptimizationCheckbox())
      .toBeChecked()

    expectOptimizationOverview(
      'Training strategy',
      'Optimized',
    )

    expectOptimizationOverview(
      'Maximum additional trials',
      20,
    )

    expect(
      screen.getByText(
        /Optimization does not guarantee improved performance on unseen data/i,
      ),
    ).toBeInTheDocument()

    expect(getAlgorithmSelector())
      .toBeEnabled()
  })

  it('preserves empty and out-of-range values for validation', () => {
    const onOptimizationChange = vi.fn()

    renderConfiguration({
      onOptimizationChange,
    })

    changeNumericField(
      'Trials per algorithm',
      '',
    )

    changeNumericField(
      'Search timeout (seconds)',
      121,
    )

    expect(onOptimizationChange.mock.calls)
      .toEqual([
        ['n_trials', ''],
        ['timeout_seconds', 121],
      ])
  })

  it('keeps invalid search settings editable in standard mode', () => {
    const form = makeForm()

    form.configuration.training.optimization
      .n_trials = 31

    renderConfiguration({
      form,
      errors: {
        [`${OPTIMIZATION_PATH}.n_trials`]:
          'Trials must be between 1 and 30.',
      },
    })

    const field = getNumericField(
      'Trials per algorithm',
    )

    expect(getOptimizationCheckbox())
      .not.toBeChecked()

    expect(field).toBeEnabled()
    expect(field).toHaveValue(31)

    expect(field).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    expect(
      screen.getByText(
        'Trials must be between 1 and 30.',
      ),
    ).toBeInTheDocument()
  })

  it('disables optimization controls when the wizard is disabled', () => {
    const onOptimizationChange = vi.fn()

    renderConfiguration({
      disabled: true,
      onOptimizationChange,
    })

    expect(getOptimizationCheckbox())
      .toBeDisabled()

    expect(
      getNumericField('Trials per algorithm'),
    ).toBeDisabled()

    expect(
      getNumericField('Search timeout (seconds)'),
    ).toBeDisabled()

    expect(onOptimizationChange)
      .not.toHaveBeenCalled()
  })

  it('displays default settings for historical configurations', () => {
    const form = makeForm()

    delete form.configuration.training.optimization

    renderConfiguration({ form })

    expect(getOptimizationCheckbox())
      .not.toBeChecked()

    expect(
      getNumericField('Trials per algorithm'),
    ).toHaveValue(15)

    expect(
      getNumericField('Search timeout (seconds)'),
    ).toHaveValue(60)

    expect(
      form.configuration.training.optimization,
    ).toBeUndefined()
  })
})
