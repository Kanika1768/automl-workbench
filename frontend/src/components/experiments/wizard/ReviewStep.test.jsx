
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

import { ReviewStep } from './ReviewStep'

import {
  createDefaultExperimentForm,
} from '../../../lib/experimentConfig'

import {
  validateExperimentForm,
} from '../../../lib/experimentValidation'

import {
  EXPERIMENT_WIZARD_STEPS,
  WIZARD_STEP_IDS,
} from '../../../lib/experimentWizard'

import {
  makeDataset,
} from '../../../test/datasetFixtures'


import {
  useExperimentForm,
} from '../../../hooks/useExperimentForm'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'
// ============================================================
// Test fixtures and helpers
// ============================================================

const DATASET = makeDataset()

const REVIEWABLE_STEPS =
  EXPERIMENT_WIZARD_STEPS.filter(
    (step) => step.id !== WIZARD_STEP_IDS.REVIEW,
  )

const OTHER_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174099'


function makeForm() {
  return {
    ...createDefaultExperimentForm({
      datasetId: DATASET.id,
      targetColumn: 'churn',
    }),

    name: 'Customer churn classification',

    description:
      'Compare classification algorithms.',
  }
}


function renderReview(overrides = {}) {
  const props = {
    form: makeForm(),
    dataset: DATASET,
    isEditMode: false,
    onEditStep: vi.fn(),
    disabled: false,
    ...overrides,
  }

  const result = render(
    <ReviewStep {...props} />,
  )

  return {
    ...result,
    props,
  }
}


function getValidationList() {
  return screen.getByRole('list', {
    name: 'Configuration step validation',
  })
}


function getStepItem(stepId) {
  const step = REVIEWABLE_STEPS.find(
    (item) => item.id === stepId,
  )

  return within(
    getValidationList(),
  ).getByText(
    step.title,
    { exact: true },
  ).closest('li')
}


function getStepEditButton(stepId) {
  const step = REVIEWABLE_STEPS.find(
    (item) => item.id === stepId,
  )

  return within(
    getStepItem(stepId),
  ).getByRole('button', {
    name: `Edit ${step.title.toLowerCase()}`,
  })
}


function getStatistic(label) {
  const statistics = screen.getByLabelText(
    'Configuration validation statistics',
  )

  return within(statistics)
    .getByText(label, { exact: true })
    .nextElementSibling
}


function expectStatistic(label, value) {
  expect(
    getStatistic(label).textContent
      .replace(/\s+/g, ' ')
      .trim(),
  ).toBe(String(value))
}


function expectCompleteErrorCount(
  form,
  dataset = DATASET,
) {
  const errors = validateExperimentForm(
    form,
    dataset,
  )

  expectStatistic(
    'Validation errors',
    Object.keys(errors).length,
  )
}


// ============================================================
// Rendering
// ============================================================

describe('ReviewStep rendering', () => {
  it('renders the review heading', () => {
    renderReview()

    expect(
      screen.getByRole('heading', {
        name: 'Review and save',
        level: 2,
      }),
    ).toBeInTheDocument()
  })

  it.each([
    'Experiment overview',
    'Configuration validation',
    'Configuration summary',
  ])('renders the %s section', (name) => {
    renderReview()

    expect(
      screen.getByRole('heading', {
        name,
        level: 3,
      }),
    ).toBeInTheDocument()
  })

  it('renders the experiment name', () => {
    renderReview()

    expect(
      screen.getByText(
        'Customer churn classification',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('renders the experiment description', () => {
    renderReview()

    expect(
      screen.getByText(
        'Compare classification algorithms.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('renders the classification badge', () => {
    renderReview()

    expect(
      screen.getByText(
        'Classification',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('renders the associated dataset', () => {
    renderReview()

    expect(
      screen.getAllByText(
        DATASET.name,
        { exact: true },
      ),
    ).toHaveLength(2)
  })

  it('renders the original dataset filename', () => {
    renderReview()

    expect(
      screen.getByText(
        DATASET.original_filename,
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('renders the dataset row count', () => {
    renderReview()

    const field = screen.getByText(
      'Dataset rows',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent(
      String(DATASET.row_count),
    )
  })

  it('renders the dataset column count', () => {
    renderReview()

    const field = screen.getByText(
      'Dataset columns',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent(
      String(DATASET.column_count),
    )
  })

  it('trims the displayed experiment metadata', () => {
    const form = makeForm()

    form.name = '  Churn experiment  '
    form.description = '  Compare models.  '

    renderReview({ form })

    expect(
      screen.getByText(
        'Churn experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Compare models.',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it.each([
    '',
    '   ',
    null,
    undefined,
  ])(
    'renders the description fallback for %s',
    (description) => {
      const form = makeForm()

      form.description = description

      renderReview({ form })

      expect(
        screen.getByText(
          'No description provided.',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it('renders a fallback for a missing name', () => {
    const form = makeForm()

    form.name = ''

    renderReview({ form })

    expect(
      screen.getByText(
        'Experiment name not provided',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('explains automatic preprocessing', () => {
    renderReview()

    expect(
      screen.getByText(
        'Automatic feature preprocessing',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('distinguishes validation from training feasibility', () => {
    renderReview()

    expect(
      screen.getByText(
        /Passing configuration validation does not guarantee/,
      ),
    ).toBeInTheDocument()
  })

  it('does not render an independent save button', () => {
    renderReview()

    expect(
      screen.queryByRole('button', {
        name: /save experiment/i,
      }),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Create and edit modes
// ============================================================

describe('ReviewStep experiment modes', () => {
  it('renders the new experiment badge by default', () => {
    renderReview()

    expect(
      screen.getByText(
        'New experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('explains new experiment persistence', () => {
    renderReview()

    expect(
      screen.getByText(
        'Saving a new experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /without training any models/,
      ),
    ).toBeInTheDocument()
  })

  it('renders the existing experiment badge in edit mode', () => {
    renderReview({
      isEditMode: true,
    })

    expect(
      screen.getByText(
        'Existing experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByText(
        'New experiment',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('explains that updating does not start training', () => {
    renderReview({
      isEditMode: true,
    })

    expect(
      screen.getByText(
        'Updating an existing experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /without starting a new training run/,
      ),
    ).toBeInTheDocument()
  })

  it('explains preservation of existing training configurations', () => {
    renderReview({
      isEditMode: true,
    })

    expect(
      screen.getByText(
        /Existing training runs retain their original configurations/,
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Dataset identity protection
// ============================================================

describe('ReviewStep dataset identity', () => {
  it('handles unavailable dataset metadata', () => {
    renderReview({
      dataset: null,
    })

    expect(
      screen.getAllByText(
        'Dataset metadata unavailable',
        { exact: true },
      ).length,
    ).toBeGreaterThan(0)

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not display another dataset', () => {
    renderReview({
      dataset: {
        ...DATASET,
        id: OTHER_DATASET_ID,
        name: 'Unrelated dataset',
        original_filename: 'unrelated.csv',
      },
    })

    expect(
      screen.queryByText(
        'Unrelated dataset',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'unrelated.csv',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('rejects mismatched metadata during validation', () => {
    const form = makeForm()

    renderReview({
      form,
      dataset: {
        ...DATASET,
        id: OTHER_DATASET_ID,
      },
    })

    expectCompleteErrorCount(form, null)

    expect(
      screen.queryByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('accepts equivalent uppercase UUID metadata', () => {
    renderReview({
      dataset: {
        ...DATASET,
        id: DATASET.id.toUpperCase(),
      },
    })

    expect(
      screen.getByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it.each([
    '',
    null,
    undefined,
    123,
  ])(
    'rejects metadata with invalid identity %s',
    (id) => {
      renderReview({
        dataset: {
          ...DATASET,
          id,
        },
      })

      expect(
        screen.queryByText(
          DATASET.original_filename,
          { exact: true },
        ),
      ).not.toBeInTheDocument()

      expect(
        screen.getByText(
          'Configuration requires attention',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it('rejects metadata when no dataset is selected', () => {
    const form = makeForm()

    form.dataset_id = ''

    renderReview({ form })

    expect(
      screen.queryByText(
        DATASET.original_filename,
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })

  it('does not display stale metadata after the dataset changes', () => {
    const { rerender, props } = renderReview()

    const form = makeForm()

    form.dataset_id = OTHER_DATASET_ID

    rerender(
      <ReviewStep
        {...props}
        form={form}
      />,
    )

    expect(
      screen.queryByText(
        DATASET.original_filename,
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Configuration summary reuse
// ============================================================

describe('ReviewStep configuration summary', () => {
  it('renders the existing configuration summary', () => {
    renderReview()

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
  ])(
    'renders the %s configuration summary',
    (name) => {
      renderReview()

      const summary = screen.getByRole(
        'region',
        {
          name: 'Experiment configuration',
        },
      )

      expect(
        within(summary).getByRole('heading', {
          name,
          level: 3,
        }),
      ).toBeInTheDocument()
    },
  )

  it('displays the configured target', () => {
    renderReview()

    const summary = screen.getByRole(
      'region',
      {
        name: 'Experiment configuration',
      },
    )

    expect(
      within(summary).getByText(
        'churn',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('displays the configured excluded features', () => {
    const form = makeForm()

    form.configuration.data_preparation
      .feature_selection.excluded_columns = [
        'age',
      ]

    renderReview({ form })

    const excluded = screen.getByRole(
      'list',
      {
        name: 'Excluded columns',
      },
    )

    expect(
      within(excluded).getByText('age'),
    ).toBeInTheDocument()
  })

  it('displays the configured train-test proportions', () => {
    const form = makeForm()

    form.configuration.data_preparation
      .split.test_size = 0.3

    renderReview({ form })

    expect(
      screen.getByText('70.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('30.00%'),
    ).toBeInTheDocument()
  })

  it('displays only the selected algorithms', () => {
    const form = makeForm()

    form.configuration.training.selected_models = [
      'random_forest',
    ]

    renderReview({ form })

    expect(
      screen.getByRole('heading', {
        name: 'Random Forest',
        level: 4,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Logistic Regression',
        level: 4,
      }),
    ).not.toBeInTheDocument()
  })

  it('displays custom model hyperparameters', () => {
    const form = makeForm()

    form.configuration.training.selected_models = [
      'random_forest',
    ]

    form.configuration.training
      .hyperparameters.random_forest
      .n_estimators = 250

    renderReview({ form })

    const field = screen.getByText(
      'Number of estimators',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent('250')
  })

  it('displays the configured selection metric', () => {
    const form = makeForm()

    form.configuration.training.selection_metric =
      'balanced_accuracy'

    renderReview({ form })

    expect(
      screen.getByText(
        'Balanced Accuracy',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Complete configuration validation
// ============================================================

describe('ReviewStep valid configuration', () => {
  it('reports successful client-side validation', () => {
    renderReview()

    expect(
      screen.getByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('reports zero validation errors', () => {
    renderReview()

    expectStatistic(
      'Validation errors',
      0,
    )
  })

  it('reports all five configuration steps as valid', () => {
    renderReview()

    expectStatistic(
      'Valid configuration steps',
      '5 / 5',
    )
  })

  it('renders exactly five reviewable steps', () => {
    renderReview()

    expect(
      within(
        getValidationList(),
      ).getAllByRole('listitem'),
    ).toHaveLength(5)
  })

  it.each(REVIEWABLE_STEPS)(
    'marks $title as valid',
    ({ id }) => {
      renderReview()

      expect(
        within(
          getStepItem(id),
        ).getByText(
          'Valid',
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it('does not render additional configuration errors', () => {
    renderReview()

    expect(
      screen.queryByText(
        'Additional configuration errors',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Invalid configuration fixtures
// ============================================================

const INVALID_CASES = [
  {
    label: 'missing experiment name',
    stepId: WIZARD_STEP_IDS.DETAILS,
    mutate: (form) => {
      form.name = ''
    },
  },

  {
    label: 'oversized description',
    stepId: WIZARD_STEP_IDS.DETAILS,
    mutate: (form) => {
      form.description = 'a'.repeat(2001)
    },
  },

  {
    label: 'missing target column',
    stepId: WIZARD_STEP_IDS.FEATURES,
    mutate: (form) => {
      form.configuration.data_preparation
        .feature_selection.target_column = ''
    },
  },

  {
    label: 'unknown target column',
    stepId: WIZARD_STEP_IDS.FEATURES,
    mutate: (form) => {
      form.configuration.data_preparation
        .feature_selection.target_column =
          'unknown_column'
    },
  },

  {
    label: 'all input features excluded',
    stepId: WIZARD_STEP_IDS.FEATURES,
    mutate: (form) => {
      form.configuration.data_preparation
        .feature_selection.excluded_columns =
          DATASET.column_names.filter(
            (column) => column !== 'churn',
          )
    },
  },

  {
    label: 'unsupported numerical imputation',
    stepId: WIZARD_STEP_IDS.PREPARATION,
    mutate: (form) => {
      form.configuration.data_preparation
        .preprocessing.numerical_imputation =
          'unsupported'
    },
  },

  {
    label: 'invalid test fraction',
    stepId: WIZARD_STEP_IDS.PREPARATION,
    mutate: (form) => {
      form.configuration.data_preparation
        .split.test_size = 0.9
    },
  },

  {
    label: 'empty algorithm selection',
    stepId: WIZARD_STEP_IDS.MODELS,
    mutate: (form) => {
      form.configuration.training
        .selected_models = []
    },
  },

  {
    label: 'invalid selected model hyperparameter',
    stepId: WIZARD_STEP_IDS.MODELS,
    mutate: (form) => {
      form.configuration.training
        .hyperparameters.knn.n_neighbors = 0
    },
  },

  {
    label: 'invalid unselected model hyperparameter',
    stepId: WIZARD_STEP_IDS.MODELS,
    mutate: (form) => {
      form.configuration.training
        .selected_models = ['random_forest']

      form.configuration.training
        .hyperparameters.knn.n_neighbors = 0
    },
  },

  {
    label: 'unsupported evaluation metric',
    stepId: WIZARD_STEP_IDS.EVALUATION,
    mutate: (form) => {
      form.configuration.training
        .selection_metric = 'unsupported'
    },
  },

  {
    label: 'invalid cross-validation folds',
    stepId: WIZARD_STEP_IDS.EVALUATION,
    mutate: (form) => {
      form.configuration.training
        .cross_validation.n_splits = 11
    },
  },

  {
    label: 'invalid training random state',
    stepId: WIZARD_STEP_IDS.EVALUATION,
    mutate: (form) => {
      form.configuration.training
        .random_state = -1
    },
  },

  {
    label: 'invalid cross-validation random state',
    stepId: WIZARD_STEP_IDS.EVALUATION,
    mutate: (form) => {
      form.configuration.training
        .cross_validation.random_state =
          4_294_967_296
    },
  },
]


// ============================================================
// Invalid configuration validation
// ============================================================

describe('ReviewStep invalid configuration', () => {
  it.each(INVALID_CASES)(
    'detects $label',
    ({ mutate, stepId }) => {
      const form = makeForm()

      mutate(form)

      renderReview({ form })

      expect(
        screen.getByText(
          'Configuration requires attention',
          { exact: true },
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByText(
          'Configuration is valid',
          { exact: true },
        ),
      ).not.toBeInTheDocument()

      expect(
        within(
          getStepItem(stepId),
        ).queryByText(
          'Valid',
          { exact: true },
        ),
      ).not.toBeInTheDocument()

      expectCompleteErrorCount(form)
    },
  )

  it.each(INVALID_CASES)(
    'displays validation messages for $label',
    ({ mutate, stepId }) => {
      const form = makeForm()

      mutate(form)

      renderReview({ form })

      const messages = within(
        getStepItem(stepId),
      ).getAllByRole('listitem')

      const completeErrors =
        Object.values(
          validateExperimentForm(
            form,
            DATASET,
          ),
        )

      expect(
        messages.length,
      ).toBeGreaterThan(0)

      for (const message of messages) {
        expect(
          completeErrors,
        ).toContain(
          message.textContent.trim(),
        )
      }
    },
  )

  it('reports four valid steps when one step is invalid', () => {
    const form = makeForm()

    form.name = ''

    renderReview({ form })

    expectStatistic(
      'Valid configuration steps',
      '4 / 5',
    )
  })

  it('reports errors across all five configuration steps', () => {
    const form = makeForm()

    form.name = ''

    form.configuration.data_preparation
      .feature_selection.target_column = ''

    form.configuration.data_preparation
      .split.test_size = 0.9

    form.configuration.training
      .selected_models = []

    form.configuration.training
      .cross_validation.n_splits = 11

    renderReview({ form })

    expectStatistic(
      'Valid configuration steps',
      '0 / 5',
    )

    expectCompleteErrorCount(form)

    for (const step of REVIEWABLE_STEPS) {
      expect(
        within(
          getStepItem(step.id),
        ).queryByText(
          'Valid',
          { exact: true },
        ),
      ).not.toBeInTheDocument()
    }
  })
})


// ============================================================
// Additional full-form errors
// ============================================================

describe('ReviewStep additional validation errors', () => {
  it('preserves unsupported top-level form errors', () => {
    const form = {
      ...makeForm(),
      unsupported_field: true,
    }

    renderReview({ form })

    expect(
      screen.getByText(
        'Additional configuration errors',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expectCompleteErrorCount(form)

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('preserves unsupported configuration fields', () => {
    const form = makeForm()

    form.configuration.unsupported_field = true

    renderReview({ form })

    expect(
      screen.getByText(
        'Additional configuration errors',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expectCompleteErrorCount(form)
  })

  it('does not report overall validity when all individual steps pass but full-form validation fails', () => {
    const form = {
      ...makeForm(),
      unsupported_field: true,
    }

    renderReview({ form })

    expectStatistic(
      'Valid configuration steps',
      '5 / 5',
    )

    expect(
      screen.queryByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not repeat ordinary step errors as additional errors', () => {
    const form = makeForm()

    form.name = ''

    renderReview({ form })

    expect(
      screen.queryByText(
        'Additional configuration errors',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Navigation
// ============================================================

describe('ReviewStep edit navigation', () => {
  it('requests navigation from the experiment overview', () => {
    const { props } = renderReview()

    const overviewButton =
      screen.getAllByRole('button', {
        name: 'Edit experiment details',
      }).find(
        (button) =>
          button.textContent.trim() ===
          'Edit experiment details',
      )

    expect(
      overviewButton,
    ).toBeDefined()

    fireEvent.click(overviewButton)

    expect(
      props.onEditStep,
    ).toHaveBeenCalledExactlyOnceWith(
      WIZARD_STEP_IDS.DETAILS,
    )
  })

  it.each(REVIEWABLE_STEPS)(
    'requests navigation to $title',
    ({ id }) => {
      const { props } = renderReview()

      fireEvent.click(
        getStepEditButton(id),
      )

      expect(
        props.onEditStep,
      ).toHaveBeenCalledExactlyOnceWith(id)
    },
  )

  it.each(INVALID_CASES)(
    'allows navigation to correct $label',
    ({ mutate, stepId }) => {
      const form = makeForm()

      mutate(form)

      const { props } = renderReview({
        form,
      })

      fireEvent.click(
        getStepEditButton(stepId),
      )

      expect(
        props.onEditStep,
      ).toHaveBeenCalledExactlyOnceWith(
        stepId,
      )
    },
  )
})


// ============================================================
// Configuration updates
// ============================================================

describe('ReviewStep configuration updates', () => {
  it.each(INVALID_CASES)(
    'clears validation errors after correcting $label',
    ({ mutate }) => {
      const form = makeForm()

      mutate(form)

      const {
        rerender,
        props,
      } = renderReview({ form })

      expect(
        screen.getByText(
          'Configuration requires attention',
          { exact: true },
        ),
      ).toBeInTheDocument()

      rerender(
        <ReviewStep
          {...props}
          form={makeForm()}
        />,
      )

      expect(
        screen.getByText(
          'Configuration is valid',
          { exact: true },
        ),
      ).toBeInTheDocument()

      expectStatistic(
        'Validation errors',
        0,
      )
    },
  )

  it('revalidates when a valid configuration becomes invalid', () => {
    const {
      rerender,
      props,
    } = renderReview()

    const form = makeForm()

    form.configuration.training
      .cross_validation.n_splits = 11

    rerender(
      <ReviewStep
        {...props}
        form={form}
      />,
    )

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expectCompleteErrorCount(form)
  })

  it('revalidates when dataset metadata becomes available', () => {
    const {
      rerender,
      props,
    } = renderReview({
      dataset: null,
    })

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()

    rerender(
      <ReviewStep
        {...props}
        dataset={DATASET}
      />,
    )

    expect(
      screen.getByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not mutate the supplied form', () => {
    const form = makeForm()

    const before = structuredClone(form)

    renderReview({ form })

    expect(form).toEqual(before)
  })

  it('does not mutate the supplied dataset', () => {
    const dataset = makeDataset()

    const before = structuredClone(dataset)

    renderReview({ dataset })

    expect(dataset).toEqual(before)
  })
})


// ============================================================
// Disabled state
// ============================================================

describe('ReviewStep disabled state', () => {
  it('disables all six edit controls', () => {
    renderReview({
      disabled: true,
    })

    const buttons =
      screen.getAllByRole('button')

    expect(buttons).toHaveLength(6)

    for (const button of buttons) {
      expect(button).toBeDisabled()
    }
  })

  it('blocks every navigation request while disabled', () => {
    const { props } = renderReview({
      disabled: true,
    })

    for (
      const button of screen.getAllByRole('button')
    ) {
      fireEvent.click(button)
    }

    expect(
      props.onEditStep,
    ).not.toHaveBeenCalled()
  })

  it('preserves the configuration summary while disabled', () => {
    renderReview({
      disabled: true,
    })

    expect(
      screen.getByRole('region', {
        name: 'Experiment configuration',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Configuration is valid',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('preserves validation errors while disabled', () => {
    const form = makeForm()

    form.name = ''

    renderReview({
      form,
      disabled: true,
    })

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expectCompleteErrorCount(form)
  })

  it('restores navigation when re-enabled', () => {
    const {
      rerender,
      props,
    } = renderReview({
      disabled: true,
    })

    rerender(
      <ReviewStep
        {...props}
        disabled={false}
      />,
    )

    fireEvent.click(
      getStepEditButton(
        WIZARD_STEP_IDS.MODELS,
      ),
    )

    expect(
      props.onEditStep,
    ).toHaveBeenCalledExactlyOnceWith(
      WIZARD_STEP_IDS.MODELS,
    )
  })
})

// ============================================================
// Real form hook integration harness
// ============================================================

function renderIntegratedReview({
  initialExperiment = null,
  dataset = DATASET,
  disabled = false,
} = {}) {
  let currentState

  function Harness() {
    const state = useExperimentForm({
      initialExperiment,
      dataset,
    })

    currentState = state

    return (
      <ReviewStep
        form={state.form}
        dataset={dataset}
        isEditMode={state.isEditMode}
        onEditStep={state.goToStep}
        disabled={disabled}
      />
    )
  }

  const result = render(<Harness />)

  return {
    ...result,

    getState: () => currentState,

    update: (callback) => {
      act(() => {
        callback(currentState)
      })
    },
  }
}


function initializeIntegratedForm(harness) {
  harness.update((state) => {
    state.setDatasetId(DATASET.id)
    state.setName('Customer churn classification')
    state.setDescription('Compare classification algorithms.')
    state.setTargetColumn('churn')
  })
}


function openIntegratedReview(harness) {
  harness.update((state) => {
    expect(
      state.goToStep(WIZARD_STEP_IDS.REVIEW),
    ).toBe(true)
  })
}


// ============================================================
// Real form initialization and validation
// ============================================================

describe('ReviewStep real form integration', () => {
  it('reports an incomplete new experiment as invalid', () => {
    const harness = renderIntegratedReview()

    expect(
      harness.getState().isFormValid,
    ).toBe(false)

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('reports a completed new experiment as valid', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    expect(
      harness.getState().isFormValid,
    ).toBe(true)

    expectStatistic(
      'Validation errors',
      0,
    )

    expectStatistic(
      'Valid configuration steps',
      '5 / 5',
    )
  })

  it('allows a valid configuration to reach the review step', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })

  it('displays saved configuration in edit mode', () => {
    const experiment = makeExperiment()

    const harness = renderIntegratedReview({
      initialExperiment: experiment,
    })

    expect(
      harness.getState().isEditMode,
    ).toBe(true)

    expect(
      screen.getByText(
        experiment.name,
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Existing experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('does not mark an unchanged saved experiment as dirty', () => {
    const harness = renderIntegratedReview({
      initialExperiment: makeExperiment(),
    })

    expect(
      harness.getState().isDirty,
    ).toBe(false)

    openIntegratedReview(harness)

    expect(
      harness.getState().isDirty,
    ).toBe(false)
  })
})


// ============================================================
// Real form navigation
// ============================================================

describe('ReviewStep real navigation integration', () => {
  it.each(REVIEWABLE_STEPS)(
    'navigates from review to $title',
    ({ id }) => {
      const harness = renderIntegratedReview()

      initializeIntegratedForm(harness)
      openIntegratedReview(harness)

      fireEvent.click(
        getStepEditButton(id),
      )

      expect(
        harness.getState().currentStep,
      ).toBe(id)
    },
  )

  it('preserves the configuration during backward navigation', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    const before = structuredClone(
      harness.getState().form,
    )

    fireEvent.click(
      getStepEditButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      harness.getState().form,
    ).toEqual(before)
  })

  it('allows returning to review after a valid edit', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    fireEvent.click(
      getStepEditButton(
        WIZARD_STEP_IDS.EVALUATION,
      ),
    )

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        8,
      )
    })

    openIntegratedReview(harness)

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)

    expect(
      harness.getState().form.configuration
        .training.cross_validation.n_splits,
    ).toBe(8)
  })

  it('blocks returning to review after an invalid edit', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    fireEvent.click(
      getStepEditButton(
        WIZARD_STEP_IDS.EVALUATION,
      ),
    )

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    harness.update((state) => {
      expect(
        state.goToStep(WIZARD_STEP_IDS.REVIEW),
      ).toBe(false)
    })

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.EVALUATION)

    expect(
      harness.getState().isFormValid,
    ).toBe(false)
  })

  it('prevents navigation while submission is disabled', () => {
    const harness = renderIntegratedReview({
      disabled: true,
    })

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    fireEvent.click(
      getStepEditButton(
        WIZARD_STEP_IDS.MODELS,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })
})


// ============================================================
// Live configuration updates
// ============================================================

describe('ReviewStep real configuration updates', () => {
  it('reflects experiment name changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setName('Updated classification experiment')
    })

    expect(
      screen.getByText(
        'Updated classification experiment',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('reflects target column changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setTargetColumn('active')
    })

    const summary = screen.getByRole(
      'region',
      { name: 'Experiment configuration' },
    )

    const field = within(summary).getByText(
      'Target column',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent('active')
  })

  it('reflects feature exclusion changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.toggleExcludedColumn('age')
    })

    const excluded = screen.getByRole(
      'list',
      { name: 'Excluded columns' },
    )

    expect(
      within(excluded).getByText('age'),
    ).toBeInTheDocument()
  })

  it('reflects preprocessing changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setPreprocessingField(
        'numerical_imputation',
        'mean',
      )
    })

    const summary = screen.getByRole(
      'region',
      { name: 'Experiment configuration' },
    )

    const field = within(summary).getByText(
      'Numerical imputation',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent('Mean')
  })

  it('reflects data splitting changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setSplitField(
        'test_size',
        0.3,
      )
    })

    expect(
      screen.getByText('70.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('30.00%'),
    ).toBeInTheDocument()
  })

  it('reflects model selection changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setSelectedModels([
        'random_forest',
      ])
    })

    expect(
      screen.getByRole('heading', {
        name: 'Random Forest',
        level: 4,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Logistic Regression',
        level: 4,
      }),
    ).not.toBeInTheDocument()
  })

  it('reflects hyperparameter changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setModelHyperparameter(
        'random_forest',
        'n_estimators',
        300,
      )
    })

    const field = screen.getByText(
      'Number of estimators',
      { exact: true },
    )

    expect(
      field.nextElementSibling,
    ).toHaveTextContent('300')
  })

  it('reflects evaluation metric changes', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setEvaluationField(
        'selection_metric',
        'balanced_accuracy',
      )
    })

    expect(
      screen.getByText(
        'Balanced Accuracy',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('detects and clears live validation errors', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setModelHyperparameter(
        'knn',
        'n_neighbors',
        0,
      )
    })

    expect(
      harness.getState().isFormValid,
    ).toBe(false)

    expect(
      screen.getByText(
        'Configuration requires attention',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expectStatistic(
      'Validation errors',
      1,
    )

    harness.update((state) => {
      state.setModelHyperparameter(
        'knn',
        'n_neighbors',
        5,
      )
    })

    expect(
      harness.getState().isFormValid,
    ).toBe(true)

    expectStatistic(
      'Validation errors',
      0,
    )
  })

  it('rejects stale metadata after changing the dataset', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setDatasetId(OTHER_DATASET_ID)
    })

    expect(
      harness.getState().isFormValid,
    ).toBe(false)

    expect(
      screen.queryByText(
        DATASET.original_filename,
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Validated API payload integration
// ============================================================

describe('ReviewStep real payload integration', () => {
  it('builds the complete validated creation payload', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)
    openIntegratedReview(harness)

    const state = harness.getState()

    expect(
      state.buildPayload(),
    ).toEqual({
      dataset_id: DATASET.id,
      name: 'Customer churn classification',
      description: 'Compare classification algorithms.',
      configuration: state.form.configuration,
    })
  })

  it('builds a validated update payload without dataset identity', () => {
    const harness = renderIntegratedReview({
      initialExperiment: makeExperiment(),
    })

    harness.update((state) => {
      state.setName('Updated experiment')
    })

    openIntegratedReview(harness)

    const state = harness.getState()
    const payload = state.buildPayload()

    expect(payload).toEqual({
      name: 'Updated experiment',
      description: state.form.description,
      configuration: state.form.configuration,
    })

    expect(payload).not.toHaveProperty(
      'dataset_id',
    )
  })

  it('normalizes experiment metadata before submission', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setName('  Churn experiment  ')
      state.setDescription('   ')
    })

    const payload =
      harness.getState().buildPayload()

    expect(payload.name).toBe(
      'Churn experiment',
    )

    expect(payload.description).toBeNull()
  })

  it('rejects invalid configuration payloads', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    expect(
      () => harness.getState().buildPayload(),
    ).toThrow(
      'Experiment configuration is invalid.',
    )
  })

  it('builds an independent configuration payload', () => {
    const harness = renderIntegratedReview()

    initializeIntegratedForm(harness)

    const state = harness.getState()
    const payload = state.buildPayload()

    payload.configuration.training
      .cross_validation.n_splits = 10

    expect(
      state.form.configuration.training
        .cross_validation.n_splits,
    ).toBe(5)
  })
})


// ============================================================
// Optimization configuration review
// ============================================================

describe('ReviewStep optimization configuration', () => {
  it('displays the configured optimization strategy and search budget', () => {
    const form = makeForm()

    form.configuration.training.selected_models = [
      'logistic_regression',
      'random_forest',
    ]

    form.configuration.training.optimization = {
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    }

    renderReview({ form })

    const summary = within(
      screen.getByLabelText(
        'Optimization configuration summary',
      ),
    )

    expect(
      summary.getByText('Optimized', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      summary.getByText('12', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      summary.getByText('90 seconds', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      summary.getByText('24', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expectStatistic('Validation errors', 0)
  })

  it('assigns invalid optimization settings to the model configuration step', () => {
    const form = makeForm()

    form.configuration.training.optimization = {
      enabled: true,
      n_trials: 31,
      timeout_seconds: 9,
    }

    renderReview({ form })

    const modelStep = within(
      getStepItem(WIZARD_STEP_IDS.MODELS),
    )

    expect(
      modelStep.getByText(
        'Trials per model must be an integer between 1 and 30.',
      ),
    ).toBeInTheDocument()

    expect(
      modelStep.getByText(
        'Search timeout must be an integer between 10 and 120 seconds.',
      ),
    ).toBeInTheDocument()

    expectStatistic('Validation errors', 2)

    expectCompleteErrorCount(form)
  })
})
