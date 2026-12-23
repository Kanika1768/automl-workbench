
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

import { ModelHyperparameters } from './ModelHyperparameters'

import {
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
  createDefaultHyperparameters,
  createDefaultModelHyperparameters,
  createDefaultExperimentConfig,
} from '../../../lib/experimentConfig'

import {
  validateHyperparameters,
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

const BASE_PATH =
  'configuration.training.hyperparameters'

const DATASET = makeDataset()

const PARAMETER_CASES = SUPPORTED_MODELS.flatMap(
  (modelName) =>
    Object.entries(
      HYPERPARAMETER_DEFINITIONS[modelName],
    ).map(([field, definition]) => ({
      modelName,
      field,
      definition,
    })),
)

const NUMERIC_CASES = PARAMETER_CASES.filter(
  ({ definition }) =>
    definition.type === 'integer' ||
    definition.type === 'number' ||
    definition.type === 'number-or-select',
)

const OPTION_CASES = PARAMETER_CASES.filter(
  ({ definition }) =>
    definition.type === 'select',
)

const INTEGER_CASES = NUMERIC_CASES.filter(
  ({ definition }) =>
    definition.type === 'integer',
)


// ============================================================
// Rendering helpers
// ============================================================

function renderHyperparameters(overrides = {}) {
  const props = {
    hyperparameters: createDefaultHyperparameters(),
    selectedModels: [...SUPPORTED_MODELS],
    errors: {},
    onParameterChange: vi.fn(),
    onResetModel: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <ModelHyperparameters {...props} />,
    ),
    props,
  }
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


function getModelPanel(modelName) {
  const model = MODEL_OPTIONS.find(
    (option) => option.value === modelName,
  )

  return screen.getByRole('region', {
    name: model.label,
    exact: true,
  })
}


function getResetButton() {
  return screen.getByRole('button', {
    name: 'Reset defaults',
  })
}


function getNumericField(definition) {
  return screen.getByRole('spinbutton', {
    name: definition.label,
    exact: true,
  })
}


function getOptionField(definition) {
  return screen.getByRole('combobox', {
    name: definition.label,
    exact: true,
  })
}


function getModeField(definition) {
  return screen.getByRole('combobox', {
    name: `${definition.label} mode`,
    exact: true,
  })
}


function prepareNumericField(
  modelName,
  field,
  definition,
  value,
) {
  const hyperparameters =
    createDefaultHyperparameters()

  hyperparameters[modelName][field] = value

  const result = renderHyperparameters({
    hyperparameters,
  })

  selectAlgorithm(modelName)

  return {
    ...result,
    input: getNumericField(definition),
  }
}


// ============================================================
// Real form hook integration harness
// ============================================================

function IntegratedHyperparameters({
  initialHyperparameters,
  selectedModels = [...SUPPORTED_MODELS],
  disabled = false,
}) {
  const configuration =
    createDefaultExperimentConfig('churn')

  configuration.training.selected_models =
    [...selectedModels]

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

  const errors = validateHyperparameters(
    training.hyperparameters,
  )

  return (
    <>
      <ModelHyperparameters
        hyperparameters={
          training.hyperparameters
        }
        selectedModels={
          training.selected_models
        }
        errors={errors}
        onParameterChange={
          state.setModelHyperparameter
        }
        onResetModel={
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


function readHyperparameters() {
  return readFormState()
    .configuration
    .training
    .hyperparameters
}


function readValidationErrors() {
  return JSON.parse(
    screen.getByTestId('validation-state')
      .textContent,
  )
}


// ============================================================
// Rendering and algorithm navigation
// ============================================================

describe('ModelHyperparameters rendering', () => {
  it('renders the hyperparameter editor region', () => {
    renderHyperparameters()

    expect(
      screen.getByRole('region', {
        name: 'Algorithm hyperparameters',
      }),
    ).toBeInTheDocument()
  })

  it('renders all five algorithm options', () => {
    renderHyperparameters()

    expect(
      within(getAlgorithmSelector())
        .getAllByRole('option'),
    ).toHaveLength(5)
  })

  it('initially displays Logistic Regression', () => {
    renderHyperparameters()

    expect(
      getAlgorithmSelector(),
    ).toHaveValue('logistic_regression')

    expect(
      getModelPanel('logistic_regression'),
    ).toBeInTheDocument()
  })

  it.each(MODEL_OPTIONS)(
    'initially displays $label when it is the only selected model',
    ({ value }) => {
      renderHyperparameters({
        selectedModels: [value],
      })

      expect(
        getAlgorithmSelector(),
      ).toHaveValue(value)

      expect(
        getModelPanel(value),
      ).toBeInTheDocument()
    },
  )

  it('uses canonical algorithm order for initial selection', () => {
    renderHyperparameters({
      selectedModels: [
        'svm',
        'knn',
      ],
    })

    expect(
      getAlgorithmSelector(),
    ).toHaveValue('knn')
  })

  it('falls back to Logistic Regression with no selected models', () => {
    renderHyperparameters({
      selectedModels: [],
    })

    expect(
      getAlgorithmSelector(),
    ).toHaveValue('logistic_regression')
  })

  it.each(MODEL_OPTIONS)(
    'navigates to $label',
    ({ value }) => {
      renderHyperparameters()

      selectAlgorithm(value)

      expect(
        getAlgorithmSelector(),
      ).toHaveValue(value)

      expect(
        getModelPanel(value),
      ).toBeInTheDocument()
    },
  )

  it.each(MODEL_OPTIONS)(
    'displays the correct parameter count for $label',
    ({ value }) => {
      renderHyperparameters()

      selectAlgorithm(value)

      const count = Object.keys(
        HYPERPARAMETER_DEFINITIONS[value],
      ).length

      expect(
        within(getModelPanel(value))
          .getByText(
            `${count} hyperparameters`,
            { exact: true },
          ),
      ).toBeInTheDocument()
    },
  )

  it('allows navigation to unselected algorithms', () => {
    renderHyperparameters({
      selectedModels: ['knn'],
    })

    selectAlgorithm('random_forest')

    expect(
      getModelPanel('random_forest'),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Algorithm not selected',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not modify configuration during navigation', () => {
    const { props } =
      renderHyperparameters()

    selectAlgorithm('svm')
    selectAlgorithm('knn')

    expect(
      props.onParameterChange,
    ).not.toHaveBeenCalled()

    expect(
      props.onResetModel,
    ).not.toHaveBeenCalled()
  })

  it('preserves the active model when selection changes', () => {
    const { props, rerender } =
      renderHyperparameters()

    selectAlgorithm('random_forest')

    rerender(
      <ModelHyperparameters
        {...props}
        selectedModels={['knn']}
      />,
    )

    expect(
      getAlgorithmSelector(),
    ).toHaveValue('random_forest')

    expect(
      within(getModelPanel('random_forest'))
        .getByText('Not selected for training'),
    ).toBeInTheDocument()
  })

  it('explains that valid parameters do not guarantee training success', () => {
    renderHyperparameters()

    expect(
      screen.getByText(
        'Configuration and training feasibility',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /Valid hyperparameter values do not guarantee successful training/,
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// All 22 hyperparameter definitions
// ============================================================

describe('ModelHyperparameters field rendering', () => {
  it('covers exactly 22 configurable fields', () => {
    expect(PARAMETER_CASES).toHaveLength(22)
  })

  it.each(PARAMETER_CASES)(
    'renders the default $modelName / $field value',
    ({ modelName, definition }) => {
      renderHyperparameters()

      selectAlgorithm(modelName)

      if (definition.type === 'select') {
        const index =
          definition.options.indexOf(
            definition.defaultValue,
          )

        expect(
          getOptionField(definition),
        ).toHaveValue(String(index))

        return
      }

      if (definition.nullable) {
        expect(
          getModeField(definition),
        ).toHaveValue('unlimited')

        expect(
          screen.queryByRole('spinbutton', {
            name: definition.label,
            exact: true,
          }),
        ).not.toBeInTheDocument()

        return
      }

      if (
        definition.type ===
        'number-or-select'
      ) {
        expect(
          getModeField(definition),
        ).toHaveValue(
          definition.defaultValue,
        )

        return
      }

      expect(
        getNumericField(definition),
      ).toHaveValue(
        definition.defaultValue,
      )
    },
  )
})


// ============================================================
// Numerical hyperparameter behavior
// ============================================================

describe('ModelHyperparameters numerical controls', () => {
  it.each(NUMERIC_CASES)(
    'renders correct numerical constraints for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input } = prepareNumericField(
        modelName,
        field,
        definition,
        definition.min,
      )

      expect(input).toHaveAttribute(
        'type',
        'number',
      )

      expect(input).toHaveAttribute(
        'min',
        String(definition.min),
      )

      expect(input).toHaveAttribute(
        'max',
        String(definition.max),
      )

      expect(input).toHaveAttribute(
        'step',
        definition.type === 'integer'
          ? '1'
          : 'any',
      )

      expect(input).toBeRequired()
    },
  )

  it.each(NUMERIC_CASES)(
    'reports the minimum value as a number for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input, props } =
        prepareNumericField(
          modelName,
          field,
          definition,
          definition.max,
        )

      fireEvent.change(input, {
        target: {
          value: String(definition.min),
        },
      })

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        definition.min,
      )
    },
  )

  it.each(NUMERIC_CASES)(
    'reports the maximum value as a number for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input, props } =
        prepareNumericField(
          modelName,
          field,
          definition,
          definition.min,
        )

      fireEvent.change(input, {
        target: {
          value: String(definition.max),
        },
      })

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        definition.max,
      )
    },
  )

  it.each(NUMERIC_CASES)(
    'preserves an empty draft for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input, props } =
        prepareNumericField(
          modelName,
          field,
          definition,
          definition.min,
        )

      fireEvent.change(input, {
        target: { value: '' },
      })

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        '',
      )
    },
  )

  it.each(NUMERIC_CASES)(
    'does not silently clamp out-of-range values for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input, props } =
        prepareNumericField(
          modelName,
          field,
          definition,
          definition.min,
        )

      const invalidValue =
        definition.max + 1

      fireEvent.change(input, {
        target: {
          value: String(invalidValue),
        },
      })

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        invalidValue,
      )
    },
  )

  it.each(INTEGER_CASES)(
    'does not silently round fractional values for $modelName / $field',
    ({ modelName, field, definition }) => {
      const { input, props } =
        prepareNumericField(
          modelName,
          field,
          definition,
          definition.min,
        )

      const fractionalValue =
        definition.min + 0.5

      fireEvent.change(input, {
        target: {
          value: String(fractionalValue),
        },
      })

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        fractionalValue,
      )
    },
  )

  it('preserves decimal regularization values', () => {
    const { props } =
      renderHyperparameters()

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Regularization strength (C)',
      }),
      {
        target: { value: '0.25' },
      },
    )

    expect(
      props.onParameterChange,
    ).toHaveBeenCalledExactlyOnceWith(
      'logistic_regression',
      'C',
      0.25,
    )
  })

  it.each(NUMERIC_CASES)(
    'blocks disabled numerical updates for $modelName / $field',
    ({ modelName, field, definition }) => {
      const hyperparameters =
        createDefaultHyperparameters()

      hyperparameters[modelName][field] =
        definition.min

      const { props } =
        renderHyperparameters({
          hyperparameters,
          selectedModels: [modelName],
          disabled: true,
        })

      const input =
        getNumericField(definition)

      expect(input).toBeDisabled()

      fireEvent.change(input, {
        target: {
          value: String(definition.max),
        },
      })

      expect(
        props.onParameterChange,
      ).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// Enumerated hyperparameter behavior
// ============================================================

describe('ModelHyperparameters option controls', () => {
  it.each(OPTION_CASES)(
    'renders all allowed options for $modelName / $field',
    ({ modelName, definition }) => {
      renderHyperparameters()

      selectAlgorithm(modelName)

      const options = within(
        getOptionField(definition),
      ).getAllByRole('option')

      expect(options).toHaveLength(
        definition.options.length + 1,
      )

      expect(options[0]).toBeDisabled()

      expect(options[0]).toHaveValue('')

      definition.options.forEach(
        (_, index) => {
          expect(
            options[index + 1],
          ).toHaveValue(String(index))
        },
      )
    },
  )

  const optionValueCases =
    OPTION_CASES.flatMap((testCase) =>
      testCase.definition.options.map(
        (value, index) => ({
          ...testCase,
          value,
          index,
        }),
      ),
    )

  it.each(optionValueCases)(
    'preserves the typed option $value for $modelName / $field',
    ({
      modelName,
      field,
      definition,
      value,
      index,
    }) => {
      const hyperparameters =
        createDefaultHyperparameters()

      const otherIndex =
        (index + 1) %
        definition.options.length

      hyperparameters[modelName][field] =
        definition.options[otherIndex]

      const { props } =
        renderHyperparameters({
          hyperparameters,
        })

      selectAlgorithm(modelName)

      fireEvent.change(
        getOptionField(definition),
        {
          target: {
            value: String(index),
          },
        },
      )

      expect(
        props.onParameterChange,
      ).toHaveBeenCalledExactlyOnceWith(
        modelName,
        field,
        value,
      )
    },
  )

  it.each(OPTION_CASES)(
    'ignores placeholder selection for $modelName / $field',
    ({ modelName, definition }) => {
      const { props } =
        renderHyperparameters()

      selectAlgorithm(modelName)

      fireEvent.change(
        getOptionField(definition),
        {
          target: { value: '' },
        },
      )

      expect(
        props.onParameterChange,
      ).not.toHaveBeenCalled()
    },
  )

  it.each(OPTION_CASES)(
    'blocks disabled option updates for $modelName / $field',
    ({ modelName, definition }) => {
      const { props } =
        renderHyperparameters({
          selectedModels: [modelName],
          disabled: true,
        })

      const select =
        getOptionField(definition)

      const currentIndex =
        definition.options.indexOf(
          definition.defaultValue,
        )

      const nextIndex =
        (currentIndex + 1) %
        definition.options.length

      expect(select).toBeDisabled()

      fireEvent.change(select, {
        target: {
          value: String(nextIndex),
        },
      })

      expect(
        props.onParameterChange,
      ).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// Nullable maximum depth
// ============================================================

describe('ModelHyperparameters maximum depth', () => {
  const treeModels = [
    'decision_tree',
    'random_forest',
  ]

  it.each(treeModels)(
    'switches %s from unlimited to custom depth',
    (modelName) => {
      render(
        <IntegratedHyperparameters
          selectedModels={[modelName]}
        />,
      )

      fireEvent.change(
        screen.getByRole('combobox', {
          name: 'Maximum depth mode',
        }),
        {
          target: { value: 'custom' },
        },
      )

      expect(
        readHyperparameters()[modelName].max_depth,
      ).toBe(1)

      expect(
        screen.getByRole('spinbutton', {
          name: 'Maximum depth',
        }),
      ).toHaveValue(1)
    },
  )

  it.each(treeModels)(
    'switches %s from custom to unlimited depth',
    (modelName) => {
      const hyperparameters =
        createDefaultHyperparameters()

      hyperparameters[modelName].max_depth =
        12

      render(
        <IntegratedHyperparameters
          initialHyperparameters={
            hyperparameters
          }
          selectedModels={[modelName]}
        />,
      )

      fireEvent.change(
        screen.getByRole('combobox', {
          name: 'Maximum depth mode',
        }),
        {
          target: { value: 'unlimited' },
        },
      )

      expect(
        readHyperparameters()[modelName].max_depth,
      ).toBeNull()

      expect(
        screen.queryByRole('spinbutton', {
          name: 'Maximum depth',
        }),
      ).not.toBeInTheDocument()
    },
  )

  it.each(treeModels)(
    'preserves a custom numerical depth for %s',
    (modelName) => {
      render(
        <IntegratedHyperparameters
          selectedModels={[modelName]}
        />,
      )

      fireEvent.change(
        screen.getByRole('combobox', {
          name: 'Maximum depth mode',
        }),
        {
          target: { value: 'custom' },
        },
      )

      fireEvent.change(
        screen.getByRole('spinbutton', {
          name: 'Maximum depth',
        }),
        {
          target: { value: '15' },
        },
      )

      expect(
        readHyperparameters()[modelName].max_depth,
      ).toBe(15)
    },
  )

  it.each(treeModels)(
    'does not interpret an empty custom depth as unlimited for %s',
    (modelName) => {
      const hyperparameters =
        createDefaultHyperparameters()

      hyperparameters[modelName].max_depth =
        12

      render(
        <IntegratedHyperparameters
          initialHyperparameters={
            hyperparameters
          }
          selectedModels={[modelName]}
        />,
      )

      fireEvent.change(
        screen.getByRole('spinbutton', {
          name: 'Maximum depth',
        }),
        {
          target: { value: '' },
        },
      )

      expect(
        readHyperparameters()[modelName].max_depth,
      ).toBe('')

      expect(
        screen.getByRole('combobox', {
          name: 'Maximum depth mode',
        }),
      ).toHaveValue('custom')

      expect(
        readValidationErrors(),
      ).toHaveProperty(
        [
          `${BASE_PATH}.${modelName}.max_depth`,
        ],
      )
    },
  )

  it.each(treeModels)(
    'blocks disabled depth mode changes for %s',
    (modelName) => {
      const { props } =
        renderHyperparameters({
          selectedModels: [modelName],
          disabled: true,
        })

      const mode =
        screen.getByRole('combobox', {
          name: 'Maximum depth mode',
        })

      expect(mode).toBeDisabled()

      fireEvent.change(mode, {
        target: { value: 'custom' },
      })

      expect(
        props.onParameterChange,
      ).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// SVM gamma behavior
// ============================================================

describe('ModelHyperparameters SVM gamma', () => {
  function getGammaMode() {
    return screen.getByRole('combobox', {
      name: 'Kernel coefficient (gamma) mode',
    })
  }

  function getGammaInput() {
    return screen.getByRole('spinbutton', {
      name: 'Kernel coefficient (gamma)',
    })
  }

  it('defaults to scale mode', () => {
    renderHyperparameters({
      selectedModels: ['svm'],
    })

    expect(
      getGammaMode(),
    ).toHaveValue('scale')

    expect(
      screen.queryByRole('spinbutton', {
        name: 'Kernel coefficient (gamma)',
      }),
    ).not.toBeInTheDocument()
  })

  it('switches from scale to auto', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['svm']}
      />,
    )

    fireEvent.change(getGammaMode(), {
      target: { value: 'auto' },
    })

    expect(
      readHyperparameters().svm.gamma,
    ).toBe('auto')

    expect(
      getGammaMode(),
    ).toHaveValue('auto')
  })

  it('switches from auto to scale', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.svm.gamma = 'auto'

    render(
      <IntegratedHyperparameters
        selectedModels={['svm']}
        initialHyperparameters={
          hyperparameters
        }
      />,
    )

    fireEvent.change(getGammaMode(), {
      target: { value: 'scale' },
    })

    expect(
      readHyperparameters().svm.gamma,
    ).toBe('scale')
  })

  it('starts custom mode with an empty draft', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['svm']}
      />,
    )

    fireEvent.change(getGammaMode(), {
      target: { value: 'custom' },
    })

    expect(
      readHyperparameters().svm.gamma,
    ).toBe('')

    expect(
      getGammaMode(),
    ).toHaveValue('custom')

    expect(
      getGammaInput(),
    ).toHaveValue(null)

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${BASE_PATH}.svm.gamma`,
    ])
  })

  it('stores a custom gamma as a number', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['svm']}
      />,
    )

    fireEvent.change(getGammaMode(), {
      target: { value: 'custom' },
    })

    fireEvent.change(getGammaInput(), {
      target: { value: '0.01' },
    })

    expect(
      readHyperparameters().svm.gamma,
    ).toBe(0.01)

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it.each(['scale', 'auto'])(
    'switches a custom gamma back to %s',
    (mode) => {
      const hyperparameters =
        createDefaultHyperparameters()

      hyperparameters.svm.gamma = 0.05

      render(
        <IntegratedHyperparameters
          selectedModels={['svm']}
          initialHyperparameters={
            hyperparameters
          }
        />,
      )

      fireEvent.change(getGammaMode(), {
        target: { value: mode },
      })

      expect(
        readHyperparameters().svm.gamma,
      ).toBe(mode)

      expect(
        screen.queryByRole('spinbutton', {
          name: 'Kernel coefficient (gamma)',
        }),
      ).not.toBeInTheDocument()
    },
  )

  it('preserves gamma and degree when the kernel changes', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.svm.gamma = 0.05
    hyperparameters.svm.degree = 4

    render(
      <IntegratedHyperparameters
        selectedModels={['svm']}
        initialHyperparameters={
          hyperparameters
        }
      />,
    )

    fireEvent.change(
      screen.getByRole('combobox', {
        name: 'Kernel',
      }),
      {
        target: { value: '0' },
      },
    )

    expect(
      readHyperparameters().svm,
    ).toMatchObject({
      kernel: 'linear',
      gamma: 0.05,
      degree: 4,
    })
  })

  it('blocks disabled gamma mode changes', () => {
    const { props } =
      renderHyperparameters({
        selectedModels: ['svm'],
        disabled: true,
      })

    expect(
      getGammaMode(),
    ).toBeDisabled()

    fireEvent.change(getGammaMode(), {
      target: { value: 'custom' },
    })

    expect(
      props.onParameterChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Validation feedback
// ============================================================

describe('ModelHyperparameters validation', () => {
  it('does not display an error summary for valid configuration', () => {
    renderHyperparameters()

    expect(
      screen.queryByText(
        'Review hyperparameter configuration',
      ),
    ).not.toBeInTheDocument()
  })

  it('displays the actual field validation error', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.knn.n_neighbors = 0

    renderHyperparameters({
      hyperparameters,
      selectedModels: ['knn'],
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    const input =
      screen.getByRole('spinbutton', {
        name: 'Number of neighbors',
      })

    expect(input).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    expect(
      screen.getByText(
        'Enter an integer between 1 and 100.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('associates a field error with its input', () => {
    const message =
      'Enter an integer between 1 and 100.'

    renderHyperparameters({
      selectedModels: ['knn'],
      errors: {
        [`${BASE_PATH}.knn.n_neighbors`]:
          message,
      },
    })

    const input =
      screen.getByRole('spinbutton', {
        name: 'Number of neighbors',
      })

    const error =
      screen.getByText(message, {
        exact: true,
      })

    expect(error.id).not.toBe('')

    expect(
      input.getAttribute('aria-describedby')
        .split(/\s+/),
    ).toContain(error.id)
  })

  it('displays unsupported model configuration errors', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.unsupported_model = {}

    renderHyperparameters({
      hyperparameters,
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    expect(
      screen.getByText(
        'Unsupported configuration fields are present.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('displays unsupported parameter errors at the model level', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.random_forest
      .unsupported_parameter = 50

    renderHyperparameters({
      hyperparameters,
      selectedModels: ['random_forest'],
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    const panel =
      getModelPanel('random_forest')

    expect(
      within(panel).getByText(
        'Invalid model configuration',
      ),
    ).toBeInTheDocument()

    expect(
      within(panel).getByText(
        'Unsupported configuration fields are present.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('displays a missing model configuration error', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    delete hyperparameters.knn

    renderHyperparameters({
      hyperparameters,
      selectedModels: ['knn'],
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    expect(
      within(getModelPanel('knn'))
        .getByText(
          'A valid configuration object is required.',
          { exact: true },
        ),
    ).toBeInTheDocument()
  })

  it('displays invalid root configuration feedback', () => {
    renderHyperparameters({
      hyperparameters: null,
      errors: validateHyperparameters(null),
    })

    expect(
      screen.getByText(
        'A valid configuration object is required.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('navigates to an invalid unselected model', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.svm.degree = 10

    renderHyperparameters({
      hyperparameters,
      selectedModels: ['knn'],
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Support Vector Machine · 1 · Not selected',
      }),
    )

    expect(
      getAlgorithmSelector(),
    ).toHaveValue('svm')

    expect(
      screen.getByRole('spinbutton', {
        name: 'Polynomial degree',
      }),
    ).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('counts multiple errors for an algorithm', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.knn.n_neighbors = 0
    hyperparameters.knn.p = 3

    renderHyperparameters({
      hyperparameters,
      selectedModels: ['knn'],
      errors: validateHyperparameters(
        hyperparameters,
      ),
    })

    expect(
      screen.getByRole('button', {
        name: 'K-Nearest Neighbors · 2',
      }),
    ).toBeInTheDocument()

    expect(
      within(getModelPanel('knn'))
        .getByText('2 errors'),
    ).toBeInTheDocument()
  })

  it('removes validation feedback after a value is corrected', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.knn.n_neighbors = 0

    render(
      <IntegratedHyperparameters
        selectedModels={['knn']}
        initialHyperparameters={
          hyperparameters
        }
      />,
    )

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of neighbors',
      }),
      {
        target: { value: '5' },
      },
    )

    expect(
      readValidationErrors(),
    ).toEqual({})

    expect(
      screen.queryByText(
        'Review hyperparameter configuration',
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Individual algorithm reset
// ============================================================

describe('ModelHyperparameters reset behavior', () => {
  it.each(MODEL_OPTIONS)(
    'reports a reset for $label only',
    ({ value }) => {
      const { props } =
        renderHyperparameters()

      selectAlgorithm(value)

      fireEvent.click(getResetButton())

      expect(
        props.onResetModel,
      ).toHaveBeenCalledExactlyOnceWith(
        value,
      )

      expect(
        props.onParameterChange,
      ).not.toHaveBeenCalled()
    },
  )

  it.each(MODEL_OPTIONS)(
    'restores the complete default configuration for $label',
    ({ value }) => {
      const hyperparameters =
        createDefaultHyperparameters()

      const definitions =
        HYPERPARAMETER_DEFINITIONS[value]

      for (const [field, definition] of
        Object.entries(definitions)) {
        if (definition.type === 'select') {
          hyperparameters[value][field] =
            definition.options.find(
              (option) =>
                option !==
                definition.defaultValue,
            )
        } else {
          hyperparameters[value][field] =
            definition.defaultValue ===
            definition.min
              ? definition.max
              : definition.min
        }
      }

      render(
        <IntegratedHyperparameters
          initialHyperparameters={
            hyperparameters
          }
          selectedModels={[value]}
        />,
      )

      fireEvent.click(getResetButton())

      expect(
        readHyperparameters()[value],
      ).toEqual(
        createDefaultModelHyperparameters(
          value,
        ),
      )
    },
  )

  it('preserves every other model during reset', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.random_forest
      .n_estimators = 300

    hyperparameters.knn.n_neighbors = 9
    hyperparameters.svm.C = 2.5

    render(
      <IntegratedHyperparameters
        initialHyperparameters={
          hyperparameters
        }
        selectedModels={['random_forest']}
      />,
    )

    fireEvent.click(getResetButton())

    expect(
      readHyperparameters(),
    ).toEqual({
      ...hyperparameters,
      random_forest:
        createDefaultModelHyperparameters(
          'random_forest',
        ),
    })
  })

  it('removes unsupported parameters through model reset', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    hyperparameters.knn
      .unsupported_parameter = 10

    render(
      <IntegratedHyperparameters
        initialHyperparameters={
          hyperparameters
        }
        selectedModels={['knn']}
      />,
    )

    fireEvent.click(getResetButton())

    expect(
      readHyperparameters().knn,
    ).toEqual(
      createDefaultModelHyperparameters(
        'knn',
      ),
    )

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it('blocks reset while disabled', () => {
    const { props } =
      renderHyperparameters({
        disabled: true,
      })

    expect(
      getResetButton(),
    ).toBeDisabled()

    fireEvent.click(getResetButton())

    expect(
      props.onResetModel,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Disabled navigation
// ============================================================

describe('ModelHyperparameters disabled navigation', () => {
  it('disables algorithm navigation', () => {
    renderHyperparameters({
      disabled: true,
    })

    expect(
      getAlgorithmSelector(),
    ).toBeDisabled()
  })

  it('does not change the active panel while disabled', () => {
    renderHyperparameters({
      disabled: true,
    })

    selectAlgorithm('svm')

    expect(
      getModelPanel('logistic_regression'),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Support Vector Machine',
        exact: true,
      }),
    ).not.toBeInTheDocument()
  })

  it('disables validation-summary navigation', () => {
    renderHyperparameters({
      disabled: true,
      errors: {
        [`${BASE_PATH}.svm.degree`]:
          'Invalid polynomial degree.',
      },
    })

    const button =
      screen.getByRole('button', {
        name: 'Support Vector Machine · 1',
      })

    expect(button).toBeDisabled()

    fireEvent.click(button)

    expect(
      getModelPanel('logistic_regression'),
    ).toBeInTheDocument()
  })

  it('restores navigation when re-enabled', () => {
    const { props, rerender } =
      renderHyperparameters({
        disabled: true,
      })

    rerender(
      <ModelHyperparameters
        {...props}
        disabled={false}
      />,
    )

    selectAlgorithm('svm')

    expect(
      getModelPanel('svm'),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Real form state preservation
// ============================================================

describe('ModelHyperparameters form integration', () => {
  it('updates only the intended hyperparameter', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['random_forest']}
      />,
    )

    const before = readFormState()

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
      {
        target: { value: '250' },
      },
    )

    const expected =
      structuredClone(before)

    expected.configuration.training
      .hyperparameters.random_forest
      .n_estimators = 250

    expect(
      readFormState(),
    ).toEqual(expected)
  })

  it('preserves changes when switching algorithm panels', () => {
    render(
      <IntegratedHyperparameters />,
    )

    selectAlgorithm('random_forest')

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
      {
        target: { value: '250' },
      },
    )

    selectAlgorithm('knn')
    selectAlgorithm('random_forest')

    expect(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
    ).toHaveValue(250)
  })

  it('supports editing an unselected model', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['knn']}
      />,
    )

    selectAlgorithm('random_forest')

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
      {
        target: { value: '250' },
      },
    )

    expect(
      readHyperparameters()
        .random_forest.n_estimators,
    ).toBe(250)

    expect(
      readFormState()
        .configuration.training
        .selected_models,
    ).toEqual(['knn'])
  })

  it('validates unselected model parameters', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['knn']}
      />,
    )

    selectAlgorithm('random_forest')

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
      {
        target: { value: '501' },
      },
    )

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${BASE_PATH}.random_forest.n_estimators`,
    ])
  })

  it('rejects fractional integer parameters through validation', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['knn']}
      />,
    )

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of neighbors',
      }),
      {
        target: { value: '5.5' },
      },
    )

    expect(
      readHyperparameters().knn.n_neighbors,
    ).toBe(5.5)

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${BASE_PATH}.knn.n_neighbors`,
    ])
  })

  it('prevents all form changes while disabled', () => {
    render(
      <IntegratedHyperparameters
        selectedModels={['random_forest']}
        disabled
      />,
    )

    const before = readFormState()

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of estimators',
      }),
      {
        target: { value: '300' },
      },
    )

    fireEvent.change(
      screen.getByRole('combobox', {
        name: 'Split criterion',
      }),
      {
        target: { value: '1' },
      },
    )

    fireEvent.change(
      screen.getByRole('combobox', {
        name: 'Maximum depth mode',
      }),
      {
        target: { value: 'custom' },
      },
    )

    fireEvent.click(getResetButton())

    expect(
      readFormState(),
    ).toEqual(before)
  })

  it('does not mutate the original hyperparameter configuration', () => {
    const hyperparameters =
      createDefaultHyperparameters()

    const original =
      structuredClone(hyperparameters)

    for (const model of Object.values(
      hyperparameters,
    )) {
      Object.freeze(model)
    }

    Object.freeze(hyperparameters)

    render(
      <IntegratedHyperparameters
        initialHyperparameters={
          hyperparameters
        }
        selectedModels={['knn']}
      />,
    )

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Number of neighbors',
      }),
      {
        target: { value: '10' },
      },
    )

    expect(
      readHyperparameters().knn.n_neighbors,
    ).toBe(10)

    expect(hyperparameters).toEqual(original)
  })
})
