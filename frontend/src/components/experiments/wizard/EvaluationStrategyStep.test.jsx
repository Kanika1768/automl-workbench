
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

import {
  EvaluationStrategyStep,
} from './EvaluationStrategyStep'

import {
  SELECTION_METRIC_OPTIONS,
  SUPPORTED_MODELS,
  createDefaultExperimentConfig,
} from '../../../lib/experimentConfig'

import {
  makeDataset,
} from '../../../test/datasetFixtures'

import {
  validateEvaluationConfig,
  validateExperimentConfig,
} from '../../../lib/experimentValidation'

import {
  useExperimentForm,
} from '../../../hooks/useExperimentForm'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'
// ============================================================
// Test constants
// ============================================================

const TRAINING_PATH =
  'configuration.training'

const CV_PATH =
  `${TRAINING_PATH}.cross_validation`

const DATASET = makeDataset()

const FOLD_COUNTS =
  Array.from(
    { length: 9 },
    (_, index) => index + 2,
  )

const NUMERIC_FIELDS = [
  {
    label: 'Cross-validation folds',
    field: 'n_splits',
    callback: 'onCrossValidationChange',
    path: `${CV_PATH}.n_splits`,
    min: 2,
    max: 10,
  },
  {
    label: 'Training random state',
    field: 'random_state',
    callback: 'onEvaluationChange',
    path: `${TRAINING_PATH}.random_state`,
    min: 0,
    max: 4_294_967_295,
  },
  {
    label: 'Cross-validation random state',
    field: 'random_state',
    callback: 'onCrossValidationChange',
    path: `${CV_PATH}.random_state`,
    min: 0,
    max: 4_294_967_295,
  },
]


// ============================================================
// Fixtures and rendering helpers
// ============================================================

function makeForm() {
  return {
    dataset_id: DATASET.id,
    name: 'Customer churn classification',
    description: '',
    configuration:
      createDefaultExperimentConfig('churn'),
  }
}


function renderEvaluation(overrides = {}) {
  const props = {
    form: makeForm(),
    errors: {},
    dataset: DATASET,
    onEvaluationChange: vi.fn(),
    onCrossValidationChange: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <EvaluationStrategyStep {...props} />,
    ),
    props,
  }
}


function getMetricField() {
  return screen.getByRole('combobox', {
    name: 'Selection metric',
    exact: true,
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
    target: {
      value: String(value),
    },
  })
}


function getRestoreButton() {
  return screen.getByRole('button', {
    name: 'Restore defaults',
    exact: true,
  })
}


function getStatistics() {
  return screen.getByLabelText(
    'Cross-validation statistics',
  )
}


function expectStatistic(label, value) {
  const term = within(getStatistics())
    .getByText(label, {
      exact: true,
    })

  expect(term.tagName).toBe('DT')

  expect(
    term.nextElementSibling?.tagName,
  ).toBe('DD')

  expect(
    term.nextElementSibling?.textContent.trim(),
  ).toBe(String(value))
}


// ============================================================
// Default rendering
// ============================================================

describe('EvaluationStrategyStep rendering', () => {
  it('renders the evaluation strategy heading', () => {
    renderEvaluation()

    expect(
      screen.getByRole('heading', {
        name: 'Evaluation strategy',
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it.each([
    'Model selection metric',
    'Stratified cross-validation',
    'Reproducibility',
  ])('renders the %s section', (heading) => {
    renderEvaluation()

    expect(
      screen.getByRole('region', {
        name: heading,
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('renders the default selection metric', () => {
    renderEvaluation()

    expect(getMetricField()).toHaveValue(
      'f1_macro',
    )
  })

  it('renders five folds by default', () => {
    renderEvaluation()

    expect(
      getNumericField(
        'Cross-validation folds',
      ),
    ).toHaveValue(5)
  })

  it('renders both default random seeds', () => {
    renderEvaluation()

    expect(
      getNumericField(
        'Training random state',
      ),
    ).toHaveValue(42)

    expect(
      getNumericField(
        'Cross-validation random state',
      ),
    ).toHaveValue(42)
  })

  it('identifies valid random seeds', () => {
    renderEvaluation()

    expect(
      screen.getByText(
        'Valid random seeds',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('disables restoration for default settings', () => {
    renderEvaluation()

    expect(
      getRestoreButton(),
    ).toBeDisabled()
  })

  it('explains leakage-safe evaluation', () => {
    renderEvaluation()

    expect(
      screen.getByText(
        'Leakage-safe model evaluation',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('explains candidate ranking', () => {
    renderEvaluation()

    expect(
      screen.getByText(
        'How models are ranked',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Metric selection
// ============================================================

describe('EvaluationStrategyStep metric selection', () => {
  it('renders every supported metric option', () => {
    renderEvaluation()

    for (const metric of SELECTION_METRIC_OPTIONS) {
      expect(
        within(getMetricField()).getByRole(
          'option',
          {
            name: metric.label,
            exact: true,
          },
        ),
      ).toHaveValue(metric.value)
    }
  })

  it.each(SELECTION_METRIC_OPTIONS)(
    'renders the saved $label metric',
    (metric) => {
      const form = makeForm()

      form.configuration.training
        .selection_metric = metric.value

      renderEvaluation({ form })

      expect(
        getMetricField(),
      ).toHaveValue(metric.value)

      expect(
        screen.getByText(
          metric.description,
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it.each(
    SELECTION_METRIC_OPTIONS.filter(
      (metric) => metric.value !== 'f1_macro',
    ),
  )(
    'forwards selection of $label',
    (metric) => {
      const { props } =
        renderEvaluation()

      fireEvent.change(getMetricField(), {
        target: {
          value: metric.value,
        },
      })

      expect(
        props.onEvaluationChange,
      ).toHaveBeenCalledExactlyOnceWith(
        'selection_metric',
        metric.value,
      )

      expect(
        props.onCrossValidationChange,
      ).not.toHaveBeenCalled()
    },
  )

  it('identifies Macro F1 as the default metric', () => {
    renderEvaluation()

    expect(
      screen.getByText(
        'Default metric',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not label other metrics as the default', () => {
    const form = makeForm()

    form.configuration.training
      .selection_metric = 'accuracy'

    renderEvaluation({ form })

    expect(
      screen.queryByText(
        'Default metric',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('handles an unsupported saved metric', () => {
    const form = makeForm()

    form.configuration.training
      .selection_metric = 'unsupported_metric'

    renderEvaluation({ form })

    expect(
      getMetricField(),
    ).toHaveValue('')
  })

  it('ignores an unsupported metric update', () => {
    const { props } =
      renderEvaluation()

    fireEvent.change(getMetricField(), {
      target: {
        value: 'unsupported_metric',
      },
    })

    expect(
      props.onEvaluationChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Numerical configuration controls
// ============================================================

describe('EvaluationStrategyStep numerical controls', () => {
  it.each(NUMERIC_FIELDS)(
    'renders the correct constraints for $label',
    ({ label, min, max }) => {
      renderEvaluation()

      const input =
        getNumericField(label)

      expect(input).toHaveAttribute(
        'min',
        String(min),
      )

      expect(input).toHaveAttribute(
        'max',
        String(max),
      )

      expect(input).toHaveAttribute(
        'step',
        '1',
      )

      expect(input).toBeRequired()
    },
  )

  it.each(NUMERIC_FIELDS)(
    'forwards the minimum value for $label',
    ({ label, field, callback, min }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(label, min)

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        min,
      )
    },
  )

  it.each(NUMERIC_FIELDS)(
    'forwards the maximum value for $label',
    ({ label, field, callback, max }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(label, max)

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        max,
      )
    },
  )

  it.each(NUMERIC_FIELDS)(
    'preserves an empty draft for $label',
    ({ label, field, callback }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(label, '')

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        null,
      )
    },
  )

  it.each(NUMERIC_FIELDS)(
    'does not clamp values below the minimum for $label',
    ({ label, field, callback, min }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(label, min - 1)

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        min - 1,
      )
    },
  )

  it.each(NUMERIC_FIELDS)(
    'does not clamp values above the maximum for $label',
    ({ label, field, callback, max }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(label, max + 1)

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        max + 1,
      )
    },
  )

  it.each(NUMERIC_FIELDS)(
    'does not round fractional values for $label',
    ({ label, field, callback, min }) => {
      const { props } =
        renderEvaluation()

      changeNumericField(
        label,
        min + 0.5,
      )

      expect(
        props[callback],
      ).toHaveBeenCalledExactlyOnceWith(
        field,
        min + 0.5,
      )
    },
  )
})


// ============================================================
// Cross-validation calculations
// ============================================================

describe('EvaluationStrategyStep cross-validation preview', () => {
  it.each(FOLD_COUNTS)(
    'renders the correct preview for %i folds',
    (folds) => {
      const form = makeForm()

      form.configuration.training
        .cross_validation.n_splits = folds

      renderEvaluation({ form })

      expect(
        screen.getByRole('img', {
          name:
            `${folds}-fold cross-validation with one validation partition per fold`,
        }),
      ).toBeInTheDocument()

      expectStatistic(
        'Approximate training fraction per fold',
        `${(((folds - 1) / folds) * 100).toFixed(2)}%`,
      )

      expectStatistic(
        'Approximate validation fraction per fold',
        `${(100 / folds).toFixed(2)}%`,
      )

      expectStatistic(
        'Planned cross-validation fits',
        folds * SUPPORTED_MODELS.length,
      )
    },
  )

  it.each([null, 0, 1, 11, 2.5, '5', NaN, Infinity])(
    'does not render a preview for invalid folds: %s',
    (folds) => {
      const form = makeForm()

      form.configuration.training
        .cross_validation.n_splits = folds

      renderEvaluation({ form })

      expect(
        screen.getByText(
          'Cross-validation preview unavailable',
          { exact: true },
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByLabelText(
          'Cross-validation statistics',
        ),
      ).not.toBeInTheDocument()
    },
  )

  it.each([0, 1, 2, 3, 4, 5])(
    'calculates planned fits for %i selected algorithms',
    (count) => {
      const form = makeForm()

      form.configuration.training
        .selected_models =
          SUPPORTED_MODELS.slice(0, count)

      renderEvaluation({ form })

      expectStatistic(
        'Selected algorithms',
        count,
      )

      expectStatistic(
        'Planned cross-validation fits',
        count * 5,
      )
    },
  )

  it('does not count duplicate or unsupported algorithms', () => {
    const form = makeForm()

    form.configuration.training
      .selected_models = [
        'knn',
        'knn',
        'random_forest',
        'unsupported_model',
      ]

    renderEvaluation({ form })

    expectStatistic(
      'Selected algorithms',
      2,
    )

    expectStatistic(
      'Planned cross-validation fits',
      10,
    )
  })

  it('handles a missing model selection', () => {
    const form = makeForm()

    form.configuration.training
      .selected_models = null

    renderEvaluation({ form })

    expectStatistic(
      'Selected algorithms',
      0,
    )

    expectStatistic(
      'Planned cross-validation fits',
      0,
    )
  })
})


// ============================================================
// Dataset-dependent feasibility
// ============================================================

describe('EvaluationStrategyStep dataset feasibility', () => {
  it('estimates training rows using the configured split', () => {
    renderEvaluation()

    expectStatistic(
      'Estimated training rows',
      80,
    )
  })

  it.each([
    [101, 0.2, 80],
    [100, 0.1, 90],
    [100, 0.4, 60],
    [11, 0.2, 8],
    [1, 0.2, 0],
  ])(
    'estimates rows for dataset size %i and test fraction %s',
    (rows, testSize, expected) => {
      const form = makeForm()

      form.configuration.data_preparation
        .split.test_size = testSize

      renderEvaluation({
        form,
        dataset: {
          ...DATASET,
          row_count: rows,
        },
      })

      expectStatistic(
        'Estimated training rows',
        expected,
      )
    },
  )

  it('warns when estimated rows are insufficient', () => {
    renderEvaluation({
      dataset: {
        ...DATASET,
        row_count: 10,
      },
    })

    expect(
      screen.getByText(
        'Insufficient estimated training rows',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not show the insufficient-row warning at the minimum', () => {
    renderEvaluation({
      dataset: {
        ...DATASET,
        row_count: 13,
      },
    })

    expectStatistic(
      'Estimated training rows',
      10,
    )

    expect(
      screen.queryByText(
        'Insufficient estimated training rows',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('does not guarantee feasibility for a large dataset', () => {
    renderEvaluation({
      dataset: {
        ...DATASET,
        row_count: 10_000,
      },
    })

    expect(
      screen.getByText(
        /Dataset size alone cannot guarantee feasibility/,
      ),
    ).toBeInTheDocument()
  })

  it('omits estimates when metadata is unavailable', () => {
    renderEvaluation({
      dataset: null,
    })

    expect(
      screen.queryByText(
        'Estimated training rows',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('ignores metadata belonging to another dataset', () => {
    renderEvaluation({
      dataset: {
        ...DATASET,
        id: 'different-dataset',
      },
    })

    expect(
      screen.queryByText(
        'Estimated training rows',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it.each([
    0,
    -1,
    2.5,
    NaN,
    Infinity,
    '100',
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    'ignores invalid dataset row count %s',
    (rowCount) => {
      renderEvaluation({
        dataset: {
          ...DATASET,
          row_count: rowCount,
        },
      })

      expect(
        screen.queryByText(
          'Estimated training rows',
          { exact: true },
        ),
      ).not.toBeInTheDocument()
    },
  )

  it.each([
    null,
    0,
    0.09,
    0.41,
    NaN,
    Infinity,
    '0.2',
  ])(
    'omits estimates for invalid test fraction %s',
    (testSize) => {
      const form = makeForm()

      form.configuration.data_preparation
        .split.test_size = testSize

      renderEvaluation({ form })

      expect(
        screen.queryByText(
          'Estimated training rows',
          { exact: true },
        ),
      ).not.toBeInTheDocument()
    },
  )
})


// ============================================================
// Validation error routing
// ============================================================

describe('EvaluationStrategyStep validation routing', () => {
  it('routes metric validation errors', () => {
    renderEvaluation({
      errors: {
        [`${TRAINING_PATH}.selection_metric`]:
          'Select a valid metric.',
      },
    })

    expect(
      getMetricField(),
    ).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    expect(
      getMetricField(),
    ).toHaveAccessibleDescription(
      /Select a valid metric\./,
    )
  })

  it.each(NUMERIC_FIELDS)(
    'routes validation errors to $label',
    ({ label, path }) => {
      renderEvaluation({
        errors: {
          [path]: 'Invalid numerical value.',
        },
      })

      const input =
        getNumericField(label)

      expect(input).toHaveAttribute(
        'aria-invalid',
        'true',
      )

      expect(input).toHaveAccessibleDescription(
        /Invalid numerical value\./,
      )
    },
  )

  it('displays training-level errors', () => {
    renderEvaluation({
      errors: {
        [TRAINING_PATH]:
          'Invalid training settings.',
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
        'Invalid training settings.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('displays cross-validation configuration errors', () => {
    renderEvaluation({
      errors: {
        [CV_PATH]:
          'Invalid cross-validation settings.',
      },
    })

    expect(
      screen.getByText(
        'Invalid cross-validation configuration',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Invalid cross-validation settings.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('ignores validation errors from other wizard steps', () => {
    renderEvaluation({
      errors: {
        name: 'Invalid experiment name.',
        [`${TRAINING_PATH}.selected_models`]:
          'Invalid model selection.',
        [`${TRAINING_PATH}.hyperparameters`]:
          'Invalid hyperparameters.',
      },
    })

    for (const message of [
      'Invalid experiment name.',
      'Invalid model selection.',
      'Invalid hyperparameters.',
    ]) {
      expect(
        screen.queryByText(message),
      ).not.toBeInTheDocument()
    }
  })
})


// ============================================================
// Reproducibility and default restoration
// ============================================================

describe('EvaluationStrategyStep reproducibility', () => {
  it.each([
    null,
    -1,
    4_294_967_296,
    1.5,
    '42',
    NaN,
    Infinity,
  ])(
    'identifies an invalid training seed: %s',
    (seed) => {
      const form = makeForm()

      form.configuration.training
        .random_state = seed

      renderEvaluation({ form })

      expect(
        screen.getByText(
          'Review random seeds',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it.each([
    null,
    -1,
    4_294_967_296,
    1.5,
    '42',
    NaN,
    Infinity,
  ])(
    'identifies an invalid CV seed: %s',
    (seed) => {
      const form = makeForm()

      form.configuration.training
        .cross_validation.random_state = seed

      renderEvaluation({ form })

      expect(
        screen.getByText(
          'Review random seeds',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it('accepts independent random seeds', () => {
    const form = makeForm()

    form.configuration.training
      .random_state = 0

    form.configuration.training
      .cross_validation.random_state =
        4_294_967_295

    renderEvaluation({ form })

    expect(
      screen.getByText(
        'Valid random seeds',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('restores the four evaluation defaults', () => {
    const form = makeForm()

    const training =
      form.configuration.training

    training.selection_metric = 'accuracy'
    training.random_state = 123
    training.cross_validation.n_splits = 10
    training.cross_validation.random_state = 456

    const { props } =
      renderEvaluation({ form })

    expect(
      getRestoreButton(),
    ).toBeEnabled()

    fireEvent.click(getRestoreButton())

    expect(
      props.onEvaluationChange.mock.calls,
    ).toEqual([
      ['selection_metric', 'f1_macro'],
      ['random_state', 42],
    ])

    expect(
      props.onCrossValidationChange.mock.calls,
    ).toEqual([
      ['n_splits', 5],
      ['random_state', 42],
    ])
  })

  it('does not restore settings that are already default', () => {
    const { props } =
      renderEvaluation()

    fireEvent.click(getRestoreButton())

    expect(
      props.onEvaluationChange,
    ).not.toHaveBeenCalled()

    expect(
      props.onCrossValidationChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Disabled-state behavior
// ============================================================

describe('EvaluationStrategyStep disabled state', () => {
  it('disables every evaluation control', () => {
    renderEvaluation({
      disabled: true,
    })

    expect(
      getMetricField(),
    ).toBeDisabled()

    for (const { label } of NUMERIC_FIELDS) {
      expect(
        getNumericField(label),
      ).toBeDisabled()
    }

    expect(
      getRestoreButton(),
    ).toBeDisabled()
  })

  it('blocks metric updates while disabled', () => {
    const { props } =
      renderEvaluation({
        disabled: true,
      })

    fireEvent.change(getMetricField(), {
      target: {
        value: 'accuracy',
      },
    })

    expect(
      props.onEvaluationChange,
    ).not.toHaveBeenCalled()
  })

  it.each(NUMERIC_FIELDS)(
    'blocks disabled updates for $label',
    ({ label, callback, max }) => {
      const { props } =
        renderEvaluation({
          disabled: true,
        })

      changeNumericField(label, max)

      expect(
        props[callback],
      ).not.toHaveBeenCalled()
    },
  )

  it('blocks default restoration while disabled', () => {
    const form = makeForm()

    form.configuration.training
      .selection_metric = 'accuracy'

    const { props } =
      renderEvaluation({
        form,
        disabled: true,
      })

    expect(
      getRestoreButton(),
    ).toBeDisabled()

    fireEvent.click(getRestoreButton())

    expect(
      props.onEvaluationChange,
    ).not.toHaveBeenCalled()

    expect(
      props.onCrossValidationChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Real form hook integration harness
// ============================================================

function IntegratedEvaluation({
  initialConfiguration,
  dataset = DATASET,
  disabled = false,
}) {
  const configuration = initialConfiguration
    ? structuredClone(initialConfiguration)
    : createDefaultExperimentConfig('churn')

  const state = useExperimentForm({
    initialExperiment: makeExperiment({
      configuration,
    }),
    dataset,
  })

  const errors = validateEvaluationConfig(
    state.form.configuration.training,
  )

  return (
    <>
      <EvaluationStrategyStep
        form={state.form}
        errors={errors}
        dataset={dataset}
        onEvaluationChange={
          state.setEvaluationField
        }
        onCrossValidationChange={
          state.setCrossValidationField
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


function readValidationErrors() {
  return JSON.parse(
    screen.getByTestId('validation-state')
      .textContent,
  )
}


function changeMetric(value) {
  fireEvent.change(getMetricField(), {
    target: { value },
  })
}


// ============================================================
// Real form state integration
// ============================================================

describe('EvaluationStrategyStep form integration', () => {
  it('starts with a valid default evaluation configuration', () => {
    render(<IntegratedEvaluation />)

    expect(
      readValidationErrors(),
    ).toEqual({})

    expect(
      validateExperimentConfig(
        readFormState().configuration,
        DATASET.column_names,
      ),
    ).toEqual({})
  })

  it('updates only the selected evaluation metric', () => {
    render(<IntegratedEvaluation />)

    const expected = readFormState()

    expected.configuration.training
      .selection_metric = 'balanced_accuracy'

    changeMetric('balanced_accuracy')

    expect(
      readFormState(),
    ).toEqual(expected)

    expect(
      getMetricField(),
    ).toHaveValue('balanced_accuracy')
  })

  it('updates only the cross-validation fold count', () => {
    render(<IntegratedEvaluation />)

    const expected = readFormState()

    expected.configuration.training
      .cross_validation.n_splits = 8

    changeNumericField(
      'Cross-validation folds',
      8,
    )

    expect(
      readFormState(),
    ).toEqual(expected)
  })

  it('updates the training random state independently', () => {
    render(<IntegratedEvaluation />)

    const expected = readFormState()

    expected.configuration.training
      .random_state = 123

    changeNumericField(
      'Training random state',
      123,
    )

    expect(
      readFormState(),
    ).toEqual(expected)
  })

  it('updates the cross-validation random state independently', () => {
    render(<IntegratedEvaluation />)

    const expected = readFormState()

    expected.configuration.training
      .cross_validation.random_state = 456

    changeNumericField(
      'Cross-validation random state',
      456,
    )

    expect(
      readFormState(),
    ).toEqual(expected)
  })

  it('updates cross-validation statistics after changing folds', () => {
    render(<IntegratedEvaluation />)

    changeNumericField(
      'Cross-validation folds',
      10,
    )

    expectStatistic(
      'Planned cross-validation fits',
      50,
    )

    expectStatistic(
      'Approximate training fraction per fold',
      '90.00%',
    )

    expectStatistic(
      'Approximate validation fraction per fold',
      '10.00%',
    )
  })

  it('uses the actual selected algorithm count', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.training.selected_models = [
      'knn',
      'random_forest',
    ]

    render(
      <IntegratedEvaluation
        initialConfiguration={configuration}
      />,
    )

    changeNumericField(
      'Cross-validation folds',
      8,
    )

    expectStatistic(
      'Selected algorithms',
      2,
    )

    expectStatistic(
      'Planned cross-validation fits',
      16,
    )
  })

  it('uses the saved train-test split configuration', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.data_preparation
      .split.test_size = 0.4

    render(
      <IntegratedEvaluation
        initialConfiguration={configuration}
      />,
    )

    expectStatistic(
      'Estimated training rows',
      60,
    )
  })

  it('updates feasibility warnings when the fold count changes', () => {
    render(
      <IntegratedEvaluation
        dataset={{
          ...DATASET,
          row_count: 10,
        }}
      />,
    )

    expect(
      screen.getByText(
        'Insufficient estimated training rows',
        { exact: true },
      ),
    ).toBeInTheDocument()

    changeNumericField(
      'Cross-validation folds',
      2,
    )

    expect(
      screen.queryByText(
        'Insufficient estimated training rows',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('preserves all unrelated configuration during combined edits', () => {
    render(<IntegratedEvaluation />)

    const expected = readFormState()

    expected.configuration.training
      .selection_metric = 'accuracy'

    expected.configuration.training
      .random_state = 123

    expected.configuration.training
      .cross_validation.n_splits = 8

    expected.configuration.training
      .cross_validation.random_state = 456

    changeMetric('accuracy')

    changeNumericField(
      'Training random state',
      123,
    )

    changeNumericField(
      'Cross-validation folds',
      8,
    )

    changeNumericField(
      'Cross-validation random state',
      456,
    )

    expect(
      readFormState(),
    ).toEqual(expected)

    expect(
      readValidationErrors(),
    ).toEqual({})
  })

  it('produces a valid configuration after combined evaluation edits', () => {
    render(<IntegratedEvaluation />)

    changeMetric('recall_macro')

    changeNumericField(
      'Cross-validation folds',
      10,
    )

    changeNumericField(
      'Training random state',
      0,
    )

    changeNumericField(
      'Cross-validation random state',
      4_294_967_295,
    )

    expect(
      validateExperimentConfig(
        readFormState().configuration,
        DATASET.column_names,
      ),
    ).toEqual({})
  })
})


// ============================================================
// Live validation integration
// ============================================================

describe('EvaluationStrategyStep live validation', () => {
  it.each([
    0,
    1,
    11,
    2.5,
    '',
  ])(
    'detects an invalid fold count: %s',
    (value) => {
      render(<IntegratedEvaluation />)

      changeNumericField(
        'Cross-validation folds',
        value,
      )

      expect(
        readValidationErrors(),
      ).toHaveProperty([
        `${CV_PATH}.n_splits`,
      ])

      expect(
        getNumericField(
          'Cross-validation folds',
        ),
      ).toHaveAttribute(
        'aria-invalid',
        'true',
      )

      expect(
        screen.getByText(
          'Cross-validation preview unavailable',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it('restores the preview after correcting the fold count', () => {
    render(<IntegratedEvaluation />)

    changeNumericField(
      'Cross-validation folds',
      11,
    )

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${CV_PATH}.n_splits`,
    ])

    changeNumericField(
      'Cross-validation folds',
      4,
    )

    expect(
      readValidationErrors(),
    ).toEqual({})

    expect(
      screen.getByRole('img', {
        name: '4-fold cross-validation with one validation partition per fold',
      }),
    ).toBeInTheDocument()

    expectStatistic(
      'Planned cross-validation fits',
      20,
    )
  })

  it.each(
    NUMERIC_FIELDS.filter(
      ({ field }) => field === 'random_state',
    ),
  )(
    'detects and clears validation errors for $label',
    ({ label, path }) => {
      render(<IntegratedEvaluation />)

      changeNumericField(label, -1)

      expect(
        readValidationErrors(),
      ).toHaveProperty([path])

      expect(
        screen.getByText(
          'Review random seeds',
          { exact: true },
        ),
      ).toBeInTheDocument()

      changeNumericField(label, 0)

      expect(
        readValidationErrors(),
      ).toEqual({})

      expect(
        screen.getByText(
          'Valid random seeds',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it.each(NUMERIC_FIELDS)(
    'preserves an empty invalid draft for $label',
    ({ label, path }) => {
      render(<IntegratedEvaluation />)

      changeNumericField(label, '')

      expect(
        readValidationErrors(),
      ).toHaveProperty([path])

      expect(
        getNumericField(label),
      ).toHaveValue(null)
    },
  )

  it('preserves independent validation errors', () => {
    render(<IntegratedEvaluation />)

    changeNumericField(
      'Training random state',
      -1,
    )

    changeNumericField(
      'Cross-validation folds',
      11,
    )

    changeNumericField(
      'Cross-validation random state',
      4_294_967_296,
    )

    expect(
      Object.keys(readValidationErrors()),
    ).toHaveLength(3)

    changeNumericField(
      'Cross-validation folds',
      5,
    )

    expect(
      readValidationErrors(),
    ).not.toHaveProperty([
      `${CV_PATH}.n_splits`,
    ])

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${TRAINING_PATH}.random_state`,
    ])

    expect(
      readValidationErrors(),
    ).toHaveProperty([
      `${CV_PATH}.random_state`,
    ])
  })

  it('does not modify the metric after an unsupported update', () => {
    render(<IntegratedEvaluation />)

    const before = readFormState()

    changeMetric('unsupported_metric')

    expect(
      readFormState(),
    ).toEqual(before)
  })
})


// ============================================================
// Default restoration integration
// ============================================================

describe('EvaluationStrategyStep default restoration integration', () => {
  it('restores only evaluation settings', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.training.selected_models = [
      'knn',
      'random_forest',
    ]

    configuration.training
      .hyperparameters.knn.n_neighbors = 15

    configuration.training
      .hyperparameters.random_forest
      .n_estimators = 250

    configuration.data_preparation
      .split.test_size = 0.3

    configuration.data_preparation
      .split.random_state = 99

    configuration.training.selection_metric =
      'accuracy'

    configuration.training.random_state = 123

    configuration.training
      .cross_validation.n_splits = 8

    configuration.training
      .cross_validation.random_state = 456

    render(
      <IntegratedEvaluation
        initialConfiguration={configuration}
      />,
    )

    const expected = readFormState()

    expected.configuration.training
      .selection_metric = 'f1_macro'

    expected.configuration.training
      .random_state = 42

    expected.configuration.training
      .cross_validation.n_splits = 5

    expected.configuration.training
      .cross_validation.random_state = 42

    fireEvent.click(getRestoreButton())

    expect(
      readFormState(),
    ).toEqual(expected)

    expect(
      getRestoreButton(),
    ).toBeDisabled()
  })

  it('clears invalid evaluation settings after restoring defaults', () => {
    render(<IntegratedEvaluation />)

    changeNumericField(
      'Cross-validation folds',
      11,
    )

    changeNumericField(
      'Training random state',
      -1,
    )

    changeNumericField(
      'Cross-validation random state',
      '',
    )

    expect(
      Object.keys(readValidationErrors()),
    ).toHaveLength(3)

    fireEvent.click(getRestoreButton())

    expect(
      readValidationErrors(),
    ).toEqual({})

    expect(
      readTrainingState().random_state,
    ).toBe(42)

    expect(
      readTrainingState().cross_validation,
    ).toEqual({
      n_splits: 5,
      random_state: 42,
    })

    expectStatistic(
      'Planned cross-validation fits',
      25,
    )
  })

  it('enables restoration after editing default settings', () => {
    render(<IntegratedEvaluation />)

    expect(
      getRestoreButton(),
    ).toBeDisabled()

    changeMetric('accuracy')

    expect(
      getRestoreButton(),
    ).toBeEnabled()

    fireEvent.click(getRestoreButton())

    expect(
      getMetricField(),
    ).toHaveValue('f1_macro')

    expect(
      getRestoreButton(),
    ).toBeDisabled()
  })
})


// ============================================================
// Disabled form integration
// ============================================================

describe('EvaluationStrategyStep disabled form integration', () => {
  it('preserves the complete form while disabled', () => {
    const configuration =
      createDefaultExperimentConfig('churn')

    configuration.training.selection_metric =
      'accuracy'

    render(
      <IntegratedEvaluation
        initialConfiguration={configuration}
        disabled
      />,
    )

    const before = readFormState()

    changeMetric('recall_macro')

    changeNumericField(
      'Cross-validation folds',
      10,
    )

    changeNumericField(
      'Training random state',
      123,
    )

    changeNumericField(
      'Cross-validation random state',
      456,
    )

    fireEvent.click(getRestoreButton())

    expect(
      readFormState(),
    ).toEqual(before)
  })

  it('restores editing when the component is re-enabled', () => {
    const { rerender } = render(
      <IntegratedEvaluation disabled />,
    )

    const before = readFormState()

    rerender(
      <IntegratedEvaluation
        disabled={false}
      />,
    )

    expect(
      readFormState(),
    ).toEqual(before)

    changeMetric('accuracy')

    changeNumericField(
      'Cross-validation folds',
      8,
    )

    expect(
      readTrainingState().selection_metric,
    ).toBe('accuracy')

    expect(
      readTrainingState()
        .cross_validation.n_splits,
    ).toBe(8)

    expectStatistic(
      'Planned cross-validation fits',
      40,
    )

    expect(
      readValidationErrors(),
    ).toEqual({})
  })
})
