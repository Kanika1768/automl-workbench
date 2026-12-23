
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

import { ModelSelection } from './ModelSelection'

import {
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
  createDefaultExperimentConfig,
} from '../../../lib/experimentConfig'

import {
  validateSelectedModels,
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

const SELECTION_PATH =
  'configuration.training.selected_models'

const DATASET = makeDataset()

const EXPECTED_MODELS = [
  {
    value: 'logistic_regression',
    label: 'Logistic Regression',
    parameterCount: 3,
    family: 'Linear model',
  },
  {
    value: 'knn',
    label: 'K-Nearest Neighbors',
    parameterCount: 3,
    family: 'Instance-based model',
  },
  {
    value: 'decision_tree',
    label: 'Decision Tree',
    parameterCount: 5,
    family: 'Tree-based model',
  },
  {
    value: 'random_forest',
    label: 'Random Forest',
    parameterCount: 6,
    family: 'Ensemble model',
  },
  {
    value: 'svm',
    label: 'Support Vector Machine',
    parameterCount: 5,
    family: 'Maximum-margin model',
  },
]


// ============================================================
// Rendering helpers
// ============================================================

function renderSelection(overrides = {}) {
  const props = {
    selectedModels: [...SUPPORTED_MODELS],
    onToggleModel: vi.fn(),
    onSelectedModelsChange: vi.fn(),
    ...overrides,
  }

  return {
    ...render(<ModelSelection {...props} />),
    props,
  }
}


function getCheckbox(modelName) {
  const model = EXPECTED_MODELS.find(
    (option) => option.value === modelName,
  )

  return screen.getByRole('checkbox', {
    name: model.label,
    exact: true,
  })
}


function getSelectionGroup() {
  return screen.getByRole('group', {
    name: 'Available classification algorithms',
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


function expectSelectedCount(count) {
  expect(
    screen.getByText(
      `${count} of 5 algorithms selected`,
      { exact: true },
    ),
  ).toBeInTheDocument()
}


function expectSelection(selectedModels) {
  for (const model of EXPECTED_MODELS) {
    const checkbox = getCheckbox(model.value)

    if (selectedModels.includes(model.value)) {
      expect(checkbox).toBeChecked()
    } else {
      expect(checkbox).not.toBeChecked()
    }
  }
}


// ============================================================
// Real form hook integration harness
// ============================================================

function IntegratedSelection({
  initialSelection = [...SUPPORTED_MODELS],
  customHyperparameters,
  disabled = false,
}) {
  const configuration =
    createDefaultExperimentConfig('churn')

  configuration.training.selected_models =
    [...initialSelection]

  if (customHyperparameters) {
    configuration.training.hyperparameters =
      structuredClone(customHyperparameters)
  }

  const state = useExperimentForm({
    initialExperiment: makeExperiment({
      configuration,
    }),
    dataset: DATASET,
  })

  const training =
    state.form.configuration.training

  const selectionErrors =
    validateSelectedModels(
      training.selected_models,
    )

  return (
    <>
      <ModelSelection
        selectedModels={
          training.selected_models
        }
        onToggleModel={state.toggleModel}
        onSelectedModelsChange={
          state.setSelectedModels
        }
        error={
          selectionErrors[SELECTION_PATH]
        }
        disabled={disabled}
      />

      <output data-testid="training-state">
        {JSON.stringify(training)}
      </output>

      <output data-testid="form-state">
        {JSON.stringify(state.form)}
      </output>
    </>
  )
}


function readTrainingState() {
  return JSON.parse(
    screen.getByTestId('training-state')
      .textContent,
  )
}


function readFormState() {
  return JSON.parse(
    screen.getByTestId('form-state')
      .textContent,
  )
}


// ============================================================
// Rendering and algorithm metadata
// ============================================================

describe('ModelSelection rendering', () => {
  it('renders the classification algorithms region', () => {
    renderSelection()

    expect(
      screen.getByRole('region', {
        name: 'Classification algorithms',
      }),
    ).toBeInTheDocument()
  })

  it('renders exactly five algorithm checkboxes', () => {
    renderSelection()

    expect(
      within(getSelectionGroup())
        .getAllByRole('checkbox'),
    ).toHaveLength(5)
  })

  it.each(EXPECTED_MODELS)(
    'renders $label with the correct identifier',
    ({ value }) => {
      renderSelection()

      expect(
        getCheckbox(value),
      ).toHaveAttribute('value', value)
    },
  )

  it.each(MODEL_OPTIONS)(
    'renders the description for $label',
    ({ description }) => {
      renderSelection()

      expect(
        screen.getByText(description, {
          exact: true,
        }),
      ).toBeInTheDocument()
    },
  )

  it.each(EXPECTED_MODELS)(
    'renders the correct model family for $label',
    ({ family }) => {
      renderSelection()

      expect(
        screen.getByText(family, {
          exact: true,
        }),
      ).toBeInTheDocument()
    },
  )

  it.each(EXPECTED_MODELS)(
    'matches the centralized parameter count for $label',
    ({ value, parameterCount }) => {
      expect(
        Object.keys(
          HYPERPARAMETER_DEFINITIONS[value],
        ),
      ).toHaveLength(parameterCount)
    },
  )

  it('renders two three-parameter algorithms', () => {
    renderSelection()

    expect(
      screen.getAllByText(
        '3 configurable hyperparameters',
      ),
    ).toHaveLength(2)
  })

  it('renders two five-parameter algorithms', () => {
    renderSelection()

    expect(
      screen.getAllByText(
        '5 configurable hyperparameters',
      ),
    ).toHaveLength(2)
  })

  it('renders one six-parameter algorithm', () => {
    renderSelection()

    expect(
      screen.getByText(
        '6 configurable hyperparameters',
      ),
    ).toBeInTheDocument()
  })

  it('renders all models as selected initially', () => {
    renderSelection()

    expectSelection(SUPPORTED_MODELS)
    expectSelectedCount(5)
  })

  it('renders an empty selection correctly', () => {
    renderSelection({
      selectedModels: [],
    })

    expectSelection([])
    expectSelectedCount(0)
  })

  it('renders a partial selection correctly', () => {
    const selected = [
      'logistic_regression',
      'random_forest',
    ]

    renderSelection({
      selectedModels: selected,
    })

    expectSelection(selected)
    expectSelectedCount(2)
  })

  it('defaults to an empty selection when omitted', () => {
    renderSelection({
      selectedModels: undefined,
    })

    expectSelection([])
    expectSelectedCount(0)
  })

  it('renders the automated comparison guidance', () => {
    renderSelection()

    expect(
      screen.getByText(
        'Automated model comparison',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /shared cross-validation splits/i,
      ),
    ).toBeInTheDocument()
  })

  it('explains that deselection preserves hyperparameters', () => {
    renderSelection()

    expect(
      screen.getByText(
        /Deselecting an algorithm preserves its/,
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Individual selection callbacks
// ============================================================

describe('ModelSelection individual selection', () => {
  it.each(EXPECTED_MODELS)(
    'reports deselection of $label',
    ({ value }) => {
      const { props } = renderSelection()

      fireEvent.click(getCheckbox(value))

      expect(
        props.onToggleModel,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onToggleModel,
      ).toHaveBeenCalledWith(value)

      expect(
        props.onSelectedModelsChange,
      ).not.toHaveBeenCalled()
    },
  )

  it.each(EXPECTED_MODELS)(
    'reports selection of $label',
    ({ value }) => {
      const { props } = renderSelection({
        selectedModels: [],
      })

      fireEvent.click(getCheckbox(value))

      expect(
        props.onToggleModel,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onToggleModel,
      ).toHaveBeenCalledWith(value)
    },
  )

  it('does not change controlled selection without updated props', () => {
    renderSelection({
      selectedModels: ['knn'],
    })

    fireEvent.click(
      getCheckbox('random_forest'),
    )

    expectSelection(['knn'])
    expectSelectedCount(1)
  })

  it('reflects updated selection props', () => {
    const { rerender, props } =
      renderSelection({
        selectedModels: ['knn'],
      })

    rerender(
      <ModelSelection
        {...props}
        selectedModels={[
          'decision_tree',
          'svm',
        ]}
      />,
    )

    expectSelection([
      'decision_tree',
      'svm',
    ])

    expectSelectedCount(2)
  })

  it('does not invoke callbacks during initial rendering', () => {
    const { props } = renderSelection()

    expect(
      props.onToggleModel,
    ).not.toHaveBeenCalled()

    expect(
      props.onSelectedModelsChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Bulk selection
// ============================================================

describe('ModelSelection bulk actions', () => {
  it('selects every supported model from an empty selection', () => {
    const { props } = renderSelection({
      selectedModels: [],
    })

    fireEvent.click(getSelectAllButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledTimes(1)

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledWith(
      [...SUPPORTED_MODELS],
    )

    expect(
      props.onToggleModel,
    ).not.toHaveBeenCalled()
  })

  it('selects every supported model from a partial selection', () => {
    const { props } = renderSelection({
      selectedModels: ['svm'],
    })

    fireEvent.click(getSelectAllButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledWith(
      [...SUPPORTED_MODELS],
    )
  })

  it('returns a new selection array', () => {
    const { props } = renderSelection({
      selectedModels: [],
    })

    fireEvent.click(getSelectAllButton())

    const result =
      props.onSelectedModelsChange
        .mock.calls[0][0]

    expect(result).toEqual(SUPPORTED_MODELS)
    expect(result).not.toBe(SUPPORTED_MODELS)
  })

  it('clears all selected models', () => {
    const { props } = renderSelection()

    fireEvent.click(getClearButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledTimes(1)

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledWith([])

    expect(
      props.onToggleModel,
    ).not.toHaveBeenCalled()
  })

  it('clears a partial selection', () => {
    const { props } = renderSelection({
      selectedModels: ['decision_tree'],
    })

    fireEvent.click(getClearButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledWith([])
  })

  it('disables Select all when every model is selected', () => {
    renderSelection()

    expect(
      getSelectAllButton(),
    ).toBeDisabled()

    expect(
      getClearButton(),
    ).toBeEnabled()
  })

  it('recognizes complete selection regardless of order', () => {
    renderSelection({
      selectedModels:
        [...SUPPORTED_MODELS].reverse(),
    })

    expect(
      getSelectAllButton(),
    ).toBeDisabled()
  })

  it('disables Clear selection when no model is selected', () => {
    renderSelection({
      selectedModels: [],
    })

    expect(
      getClearButton(),
    ).toBeDisabled()

    expect(
      getSelectAllButton(),
    ).toBeEnabled()
  })

  it('enables both actions for a partial selection', () => {
    renderSelection({
      selectedModels: ['knn'],
    })

    expect(
      getSelectAllButton(),
    ).toBeEnabled()

    expect(
      getClearButton(),
    ).toBeEnabled()
  })

  it('does not invoke the disabled Select all action', () => {
    const { props } = renderSelection()

    fireEvent.click(getSelectAllButton())

    expect(
      props.onSelectedModelsChange,
    ).not.toHaveBeenCalled()
  })

  it('does not invoke the disabled Clear selection action', () => {
    const { props } = renderSelection({
      selectedModels: [],
    })

    fireEvent.click(getClearButton())

    expect(
      props.onSelectedModelsChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Selection counts and malformed input
// ============================================================

describe('ModelSelection selection summary', () => {
  it.each([0, 1, 2, 3, 4, 5])(
    'displays the correct count for %i selected models',
    (count) => {
      renderSelection({
        selectedModels:
          SUPPORTED_MODELS.slice(0, count),
      })

      expectSelectedCount(count)
    },
  )

  it('does not count duplicate model identifiers twice', () => {
    renderSelection({
      selectedModels: [
        'knn',
        'knn',
        'svm',
      ],
    })

    expectSelectedCount(2)
  })

  it('does not count unsupported identifiers', () => {
    renderSelection({
      selectedModels: [
        'random_forest',
        'unsupported_model',
      ],
    })

    expectSelectedCount(1)
  })

  it.each([
    ['null', null],
    ['object', {}],
    ['string', 'knn'],
    ['number', 42],
    ['boolean', true],
  ])(
    'handles a malformed %s selection safely',
    (_, selectedModels) => {
      renderSelection({ selectedModels })

      expectSelection([])
      expectSelectedCount(0)
    },
  )

  it('allows Select all to repair duplicate selections', () => {
    const { props } = renderSelection({
      selectedModels: [
        ...SUPPORTED_MODELS,
        'knn',
      ],
    })

    expectSelectedCount(5)

    expect(
      getSelectAllButton(),
    ).toBeEnabled()

    fireEvent.click(getSelectAllButton())

    expect(
      props.onSelectedModelsChange,
    ).toHaveBeenCalledWith(
      [...SUPPORTED_MODELS],
    )
  })

  it('announces selection count changes accessibly', () => {
    renderSelection()

    const count = screen.getByText(
      '5 of 5 algorithms selected',
    )

    expect(count).toHaveAttribute(
      'aria-live',
      'polite',
    )

    expect(count).toHaveAttribute(
      'aria-atomic',
      'true',
    )
  })
})


// ============================================================
// Selection validation and accessibility
// ============================================================

describe('ModelSelection validation', () => {
  it('does not display an error without an error prop', () => {
    renderSelection()

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()
  })

  it('displays the empty selection validation error', () => {
    renderSelection({
      selectedModels: [],
      error: 'Select between one and five models.',
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Select between one and five models.',
    )
  })

  it('displays the unsupported model validation error', () => {
    renderSelection({
      selectedModels: ['unsupported_model'],
      error:
        'One or more selected models are unsupported.',
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'One or more selected models are unsupported.',
    )
  })

  it('displays the duplicate model validation error', () => {
    renderSelection({
      selectedModels: ['knn', 'knn'],
      error: 'Selected models must be unique.',
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Selected models must be unique.',
    )
  })

  it('marks the selection group as invalid', () => {
    renderSelection({
      selectedModels: [],
      error: 'Select between one and five models.',
    })

    expect(
      getSelectionGroup(),
    ).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('associates the error message with the selection group', () => {
    renderSelection({
      selectedModels: [],
      error: 'Select between one and five models.',
    })

    const error = screen.getByRole('alert')

    expect(error.id).not.toBe('')

    expect(
      getSelectionGroup(),
    ).toHaveAttribute(
      'aria-describedby',
      error.id,
    )
  })

  it('does not mark a valid group as invalid', () => {
    renderSelection()

    expect(
      getSelectionGroup(),
    ).not.toHaveAttribute('aria-invalid')

    expect(
      getSelectionGroup(),
    ).not.toHaveAttribute(
      'aria-describedby',
    )
  })

  it('removes validation feedback when the error is cleared', () => {
    const { rerender, props } =
      renderSelection({
        selectedModels: [],
        error:
          'Select between one and five models.',
      })

    rerender(
      <ModelSelection
        {...props}
        selectedModels={['knn']}
        error={undefined}
      />,
    )

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()

    expect(
      getSelectionGroup(),
    ).not.toHaveAttribute('aria-invalid')

    expect(
      getSelectionGroup(),
    ).not.toHaveAttribute(
      'aria-describedby',
    )
  })

  it('does not invent an error for an empty controlled selection', () => {
    renderSelection({
      selectedModels: [],
    })

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Algorithm guidance and backend constraints
// ============================================================

describe('ModelSelection algorithm guidance', () => {
  it('describes the KNN training sample limit', () => {
    renderSelection()

    expect(
      screen.getByText(
        /Supports up to 50,000 training samples/,
      ),
    ).toBeInTheDocument()
  })

  it('describes the KNN cross-validation feasibility constraint', () => {
    renderSelection()

    expect(
      screen.getByText(
        /must not exceed the smallest cross-validation training fold/,
      ),
    ).toBeInTheDocument()
  })

  it('describes the SVM training sample limit', () => {
    renderSelection()

    expect(
      screen.getByText(
        'Supports up to 20,000 training samples.',
      ),
    ).toBeInTheDocument()
  })

  it('describes the computational cost of random forests', () => {
    renderSelection()

    expect(
      screen.getByText(
        /Increasing the number of estimators generally increases computational cost/,
      ),
    ).toBeInTheDocument()
  })

  it('explains that candidate training can fail or be skipped', () => {
    renderSelection()

    expect(
      screen.getByText(
        /may be skipped or fail/,
      ),
    ).toBeInTheDocument()
  })

  it('retains algorithm guidance when no models are selected', () => {
    renderSelection({
      selectedModels: [],
    })

    expect(
      screen.getByText(
        /Supports up to 50,000 training samples/,
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Supports up to 20,000 training samples.',
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Disabled behavior
// ============================================================

describe('ModelSelection disabled state', () => {
  it('disables the selection fieldset', () => {
    renderSelection({
      disabled: true,
    })

    expect(
      getSelectionGroup(),
    ).toBeDisabled()
  })

  it.each(EXPECTED_MODELS)(
    'disables the $label checkbox',
    ({ value }) => {
      renderSelection({
        disabled: true,
      })

      expect(
        getCheckbox(value),
      ).toBeDisabled()
    },
  )

  it.each(EXPECTED_MODELS)(
    'prevents interaction with disabled $label',
    ({ value }) => {
      const { props } = renderSelection({
        disabled: true,
      })

      fireEvent.click(getCheckbox(value))

      expect(
        props.onToggleModel,
      ).not.toHaveBeenCalled()
    },
  )

  it('disables both bulk actions', () => {
    renderSelection({
      selectedModels: ['knn'],
      disabled: true,
    })

    expect(
      getSelectAllButton(),
    ).toBeDisabled()

    expect(
      getClearButton(),
    ).toBeDisabled()
  })

  it('prevents disabled bulk callbacks', () => {
    const { props } = renderSelection({
      selectedModels: ['knn'],
      disabled: true,
    })

    fireEvent.click(getSelectAllButton())
    fireEvent.click(getClearButton())

    expect(
      props.onSelectedModelsChange,
    ).not.toHaveBeenCalled()
  })

  it('preserves the visible selection when disabled', () => {
    renderSelection({
      selectedModels: [
        'random_forest',
        'svm',
      ],
      disabled: true,
    })

    expectSelection([
      'random_forest',
      'svm',
    ])

    expectSelectedCount(2)
  })

  it('restores interaction when re-enabled', () => {
    const { rerender, props } =
      renderSelection({
        selectedModels: ['knn'],
        disabled: true,
      })

    rerender(
      <ModelSelection
        {...props}
        disabled={false}
      />,
    )

    expect(
      getCheckbox('knn'),
    ).toBeEnabled()

    expect(
      getSelectAllButton(),
    ).toBeEnabled()

    expect(
      getClearButton(),
    ).toBeEnabled()

    fireEvent.click(getCheckbox('svm'))

    expect(
      props.onToggleModel,
    ).toHaveBeenCalledWith('svm')
  })
})


// ============================================================
// Real form hook integration
// ============================================================

describe('ModelSelection form hook integration', () => {
  it('updates the actual form when an algorithm is deselected', () => {
    render(<IntegratedSelection />)

    fireEvent.click(
      getCheckbox('random_forest'),
    )

    expect(
      readTrainingState().selected_models,
    ).toEqual(
      SUPPORTED_MODELS.filter(
        (model) => model !== 'random_forest',
      ),
    )

    expect(
      getCheckbox('random_forest'),
    ).not.toBeChecked()

    expectSelectedCount(4)
  })

  it('updates the actual form when an algorithm is selected', () => {
    render(
      <IntegratedSelection
        initialSelection={['knn']}
      />,
    )

    fireEvent.click(getCheckbox('svm'))

    expect(
      readTrainingState().selected_models,
    ).toEqual(['knn', 'svm'])

    expectSelectedCount(2)
  })

  it('supports deselecting and reselecting the same model', () => {
    render(<IntegratedSelection />)

    fireEvent.click(getCheckbox('knn'))
    fireEvent.click(getCheckbox('knn'))

    const selection =
      readTrainingState().selected_models

    expect(selection).toHaveLength(5)

    expect(new Set(selection)).toEqual(
      new Set(SUPPORTED_MODELS),
    )

    expectSelection(SUPPORTED_MODELS)
  })

  it('clears the actual selected_models configuration', () => {
    render(<IntegratedSelection />)

    fireEvent.click(getClearButton())

    expect(
      readTrainingState().selected_models,
    ).toEqual([])

    expectSelection([])
    expectSelectedCount(0)
  })

  it('validates an empty selection using the existing validator', () => {
    render(<IntegratedSelection />)

    fireEvent.click(getClearButton())

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Select between one and five models.',
    )
  })

  it('clears the validation error when a model is selected', () => {
    render(
      <IntegratedSelection
        initialSelection={[]}
      />,
    )

    expect(
      screen.getByRole('alert'),
    ).toBeInTheDocument()

    fireEvent.click(getCheckbox('svm'))

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()

    expectSelectedCount(1)
  })

  it('restores all algorithms using Select all', () => {
    render(
      <IntegratedSelection
        initialSelection={[]}
      />,
    )

    fireEvent.click(getSelectAllButton())

    expect(
      readTrainingState().selected_models,
    ).toEqual([...SUPPORTED_MODELS])

    expectSelection(SUPPORTED_MODELS)

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()
  })

  it('preserves customized hyperparameters during deselection', () => {
    const hyperparameters =
      createDefaultExperimentConfig('churn')
        .training.hyperparameters

    hyperparameters.random_forest.n_estimators =
      300

    render(
      <IntegratedSelection
        customHyperparameters={hyperparameters}
      />,
    )

    fireEvent.click(
      getCheckbox('random_forest'),
    )

    expect(
      readTrainingState()
        .hyperparameters
        .random_forest
        .n_estimators,
    ).toBe(300)
  })

  it('preserves customized hyperparameters during reselection', () => {
    const hyperparameters =
      createDefaultExperimentConfig('churn')
        .training.hyperparameters

    hyperparameters.random_forest.n_estimators =
      300

    render(
      <IntegratedSelection
        customHyperparameters={hyperparameters}
      />,
    )

    fireEvent.click(
      getCheckbox('random_forest'),
    )

    fireEvent.click(
      getCheckbox('random_forest'),
    )

    expect(
      readTrainingState()
        .hyperparameters
        .random_forest
        .n_estimators,
    ).toBe(300)

    expect(
      getCheckbox('random_forest'),
    ).toBeChecked()
  })

  it('preserves every hyperparameter when clearing selection', () => {
    render(<IntegratedSelection />)

    const before =
      readTrainingState().hyperparameters

    fireEvent.click(getClearButton())

    expect(
      readTrainingState().hyperparameters,
    ).toEqual(before)
  })

  it('preserves every hyperparameter when selecting all models', () => {
    render(
      <IntegratedSelection
        initialSelection={['knn']}
      />,
    )

    const before =
      readTrainingState().hyperparameters

    fireEvent.click(getSelectAllButton())

    expect(
      readTrainingState().hyperparameters,
    ).toEqual(before)
  })

  it('preserves the selection metric', () => {
    render(<IntegratedSelection />)

    const before =
      readTrainingState().selection_metric

    fireEvent.click(getClearButton())

    expect(
      readTrainingState().selection_metric,
    ).toBe(before)
  })

  it('preserves cross-validation configuration', () => {
    render(<IntegratedSelection />)

    const before =
      readTrainingState().cross_validation

    fireEvent.click(getClearButton())

    expect(
      readTrainingState().cross_validation,
    ).toEqual(before)
  })

  it('preserves the training random state', () => {
    render(<IntegratedSelection />)

    const before =
      readTrainingState().random_state

    fireEvent.click(getClearButton())

    expect(
      readTrainingState().random_state,
    ).toBe(before)
  })

  it('preserves the complete data preparation configuration', () => {
    render(<IntegratedSelection />)

    const before =
      readFormState()
        .configuration
        .data_preparation

    fireEvent.click(getClearButton())

    expect(
      readFormState()
        .configuration
        .data_preparation,
    ).toEqual(before)
  })

  it('preserves experiment metadata', () => {
    render(<IntegratedSelection />)

    const before = readFormState()

    fireEvent.click(getClearButton())

    const after = readFormState()

    expect(after.dataset_id).toBe(
      before.dataset_id,
    )

    expect(after.name).toBe(before.name)

    expect(after.description).toBe(
      before.description,
    )
  })

  it('prevents form changes while disabled', () => {
    render(
      <IntegratedSelection disabled />,
    )

    const before = readFormState()

    fireEvent.click(getCheckbox('knn'))
    fireEvent.click(getClearButton())

    expect(readFormState()).toEqual(before)
  })
})


// ============================================================
// Immutability
// ============================================================

describe('ModelSelection immutability', () => {
  it('does not mutate a frozen selection during individual interaction', () => {
    const selectedModels = Object.freeze([
      'knn',
      'svm',
    ])

    renderSelection({ selectedModels })

    fireEvent.click(getCheckbox('knn'))

    expect(selectedModels).toEqual([
      'knn',
      'svm',
    ])
  })

  it('does not mutate a frozen selection during bulk selection', () => {
    const selectedModels = Object.freeze([
      'knn',
    ])

    renderSelection({ selectedModels })

    fireEvent.click(getSelectAllButton())

    expect(selectedModels).toEqual(['knn'])
  })

  it('does not mutate a frozen selection during clearing', () => {
    const selectedModels = Object.freeze([
      ...SUPPORTED_MODELS,
    ])

    renderSelection({ selectedModels })

    fireEvent.click(getClearButton())

    expect(selectedModels).toEqual(
      SUPPORTED_MODELS,
    )
  })

  it('preserves the centralized supported model definitions', () => {
    const before = [...SUPPORTED_MODELS]

    renderSelection({
      selectedModels: [],
    })

    fireEvent.click(getSelectAllButton())

    expect(SUPPORTED_MODELS).toEqual(before)
  })
})
