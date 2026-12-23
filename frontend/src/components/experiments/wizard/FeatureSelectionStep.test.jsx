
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

import { FeatureSelectionStep } from './FeatureSelectionStep'

import { useExperimentForm } from '../../../hooks/useExperimentForm'

import {
  createDefaultExperimentForm,
} from '../../../lib/experimentConfig'

import {
  DATASET_ID,
  makeDataset,
} from '../../../test/datasetFixtures'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'


// ==========================================================
// Fixtures
// ==========================================================

const FEATURE_PATH =
  'configuration.data_preparation.feature_selection'

const TARGET_PATH =
  `${FEATURE_PATH}.target_column`

const EXCLUDED_PATH =
  `${FEATURE_PATH}.excluded_columns`

const COLUMNS = [
  'customer_id',
  'age',
  'income',
  'region',
  'active',
  'churn',
]

const DATASET = makeDataset({
  name: 'Customer churn',
  row_count: 1000,
  column_count: COLUMNS.length,
  column_names: COLUMNS,
  column_types: {
    customer_id: 'int64',
    age: 'int64',
    income: 'float64',
    region: 'object',
    active: 'bool',
    churn: 'object',
  },
})

function makeForm({
  datasetId = DATASET_ID,
  targetColumn = 'churn',
  excludedColumns = [],
} = {}) {
  const form = createDefaultExperimentForm({
    datasetId,
    targetColumn,
  })

  form.configuration
    .data_preparation
    .feature_selection
    .excluded_columns = [...excludedColumns]

  return form
}


// ==========================================================
// Rendering helpers
// ==========================================================

function renderStep(overrides = {}) {
  const props = {
    form: makeForm(),
    dataset: DATASET,
    onTargetChange: vi.fn(),
    onToggleExcludedColumn: vi.fn(),
    onExcludedColumnsChange: vi.fn(),
    onRetryDataset: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <FeatureSelectionStep {...props} />,
    ),
    props,
  }
}

function getTargetSelect() {
  return screen.getByRole('combobox', {
    name: 'Target column',
  })
}

function getFeatureCheckbox(column) {
  return screen.getByRole('checkbox', {
    name: `Include ${column} as an input feature`,
  })
}

function getFeatureGroup() {
  return screen.getByRole('group', {
    name: 'Available input features',
  })
}



function readStatistic(label) {
  const term = screen.getByText(label, {
    selector: 'dt',
  })

  return term.parentElement.nextElementSibling
}

function expectStatistics({
  total,
  target,
  included,
  excluded,
}) {
  expect(readStatistic('Total columns'))
    .toHaveTextContent(String(total))

  expect(readStatistic('Target columns'))
    .toHaveTextContent(String(target))

  expect(readStatistic('Input features'))
    .toHaveTextContent(String(included))

  expect(readStatistic('Excluded columns'))
    .toHaveTextContent(String(excluded))
}

function getIncludeAllButton() {
  return screen.getByRole('button', {
    name: 'Include all input features',
  })
}


// ==========================================================
// Real form hook integration
// ==========================================================

function IntegratedStep({
  targetColumn = 'churn',
  excludedColumns = [],
  disabled = false,
} = {}) {
  const initialForm = makeForm({
    targetColumn,
    excludedColumns,
  })

  const experiment = makeExperiment({
    configuration: initialForm.configuration,
  })

  const state = useExperimentForm({
    initialExperiment: experiment,
    dataset: DATASET,
  })

  return (
    <>
      <FeatureSelectionStep
        form={state.form}
        dataset={DATASET}
        disabled={disabled}
        onTargetChange={state.setTargetColumn}
        onToggleExcludedColumn={
          state.toggleExcludedColumn
        }
        onExcludedColumnsChange={
          state.setExcludedColumns
        }
      />

      <output data-testid="feature-configuration">
        {JSON.stringify(
          state.form.configuration
            .data_preparation
            .feature_selection,
        )}
      </output>
    </>
  )
}

function readConfiguration() {
  return JSON.parse(
    screen.getByTestId(
      'feature-configuration',
    ).textContent,
  )
}


// ==========================================================
// Rendering
// ==========================================================

describe('FeatureSelectionStep rendering', () => {
  it('renders the selected dataset name', () => {
    renderStep()

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()
  })

  it('renders dataset dimensions', () => {
    renderStep()

    expect(
      screen.getByText('1,000 rows · 6 columns'),
    ).toBeInTheDocument()
  })

  it('renders the prediction target heading', () => {
    renderStep()

    expect(
      screen.getByRole('heading', {
        name: 'Prediction target',
      }),
    ).toBeInTheDocument()
  })

  it('renders the input features heading', () => {
    renderStep()

    expect(
      screen.getByRole('heading', {
        name: 'Input features',
      }),
    ).toBeInTheDocument()
  })

  it('renders a required target selector', () => {
    renderStep()

    expect(getTargetSelect()).toBeRequired()
  })

  it('renders every dataset column as an option', () => {
    renderStep()

    const options = within(
      getTargetSelect(),
    ).getAllByRole('option')

    expect(
      options.map((option) => option.value),
    ).toEqual(['', ...COLUMNS])
  })

  it.each(COLUMNS)(
    'renders a checkbox for %s',
    (column) => {
      renderStep()

      expect(
        getFeatureCheckbox(column),
      ).toBeInTheDocument()
    },
  )

  it('renders the complete feature collection', () => {
    renderStep()

    expect(
      within(getFeatureGroup())
        .getAllByRole('checkbox'),
    ).toHaveLength(COLUMNS.length)
  })

  it.each([
    ['customer_id', 'int64'],
    ['age', 'int64'],
    ['income', 'float64'],
    ['region', 'object'],
    ['active', 'bool'],
    ['churn', 'object'],
  ])(
    'displays the data type of %s',
    (column, dtype) => {
      renderStep()

      expect(
        getFeatureCheckbox(column),
      ).toHaveAccessibleDescription(dtype)
    },
  )

  it('renders machine learning guidance', () => {
    renderStep()

    expect(
      screen.getByText(
        'Choosing meaningful features',
      ),
    ).toBeInTheDocument()
  })

  it('explains indirect target leakage', () => {
    renderStep()

    expect(
      screen.getByText(
        /information derived from the target/i,
      ),
    ).toBeInTheDocument()
  })

  it('does not guarantee training feasibility', () => {
    renderStep()

    expect(
      screen.getByText(
        /column selection alone does not guarantee/i,
      ),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Target selection
// ==========================================================

describe('FeatureSelectionStep target selection', () => {
  it('restores the configured target', () => {
    renderStep()

    expect(getTargetSelect())
      .toHaveValue('churn')
  })

  it('supports an initially unselected target', () => {
    renderStep({
      form: makeForm({
        targetColumn: '',
      }),
    })

    expect(getTargetSelect()).toHaveValue('')
  })

  it.each(COLUMNS)(
    'restores %s as the target',
    (column) => {
      renderStep({
        form: makeForm({
          targetColumn: column,
        }),
      })

      expect(getTargetSelect())
        .toHaveValue(column)
    },
  )

  it.each([
    'customer_id',
    'age',
    'income',
    'region',
    'active',
  ])(
    'reports selection of %s',
    (column) => {
      const { props } = renderStep()

      fireEvent.change(getTargetSelect(), {
        target: {
          value: column,
        },
      })

      expect(props.onTargetChange)
        .toHaveBeenCalledTimes(1)

      expect(props.onTargetChange)
        .toHaveBeenCalledWith(column)
    },
  )

  it('displays the selected target as unchecked', () => {
    renderStep()

    expect(
      getFeatureCheckbox('churn'),
    ).not.toBeChecked()
  })

  it('disables the target checkbox', () => {
    renderStep()

    expect(
      getFeatureCheckbox('churn'),
    ).toBeDisabled()
  })

  it('does not toggle the target column', () => {
    const { props } = renderStep()

    fireEvent.click(
      getFeatureCheckbox('churn'),
    )

    expect(props.onToggleExcludedColumn)
      .not.toHaveBeenCalled()
  })

  it('renders the target role', () => {
    renderStep()

    expect(
      screen.getByText('Target', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('warns when the saved target is unavailable', () => {
    renderStep({
      form: makeForm({
        targetColumn: 'removed_column',
      }),
    })

    expect(
      screen.getByText(
        'Saved target unavailable',
      ),
    ).toBeInTheDocument()

    expect(getTargetSelect()).toHaveValue('')
  })
})


// ==========================================================
// Feature inclusion and exclusion
// ==========================================================

describe('FeatureSelectionStep feature controls', () => {
  it.each([
    'customer_id',
    'age',
    'income',
    'region',
    'active',
  ])(
    'includes %s by default',
    (column) => {
      renderStep()

      expect(
        getFeatureCheckbox(column),
      ).toBeChecked()
    },
  )

  it.each([
    'customer_id',
    'age',
    'income',
    'region',
    'active',
  ])(
    'reports toggling %s',
    (column) => {
      const { props } = renderStep()

      fireEvent.click(
        getFeatureCheckbox(column),
      )

      expect(props.onToggleExcludedColumn)
        .toHaveBeenCalledTimes(1)

      expect(props.onToggleExcludedColumn)
        .toHaveBeenCalledWith(column)
    },
  )

  it('restores excluded columns', () => {
    renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'region',
        ],
      }),
    })

    expect(
      getFeatureCheckbox('customer_id'),
    ).not.toBeChecked()

    expect(
      getFeatureCheckbox('region'),
    ).not.toBeChecked()

    expect(
      getFeatureCheckbox('age'),
    ).toBeChecked()
  })

  it('allows an excluded column to be restored', () => {
    const { props } = renderStep({
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    fireEvent.click(
      getFeatureCheckbox('customer_id'),
    )

    expect(props.onToggleExcludedColumn)
      .toHaveBeenCalledWith('customer_id')
  })

  it('renders excluded column roles', () => {
    renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'region',
        ],
      }),
    })

    expect(
      screen.getAllByText('Excluded', {
        exact: true,
      }),
    ).toHaveLength(2)
  })

  it('renders included feature roles', () => {
    renderStep()

    expect(
      screen.getAllByText('Feature', {
        exact: true,
      }),
    ).toHaveLength(5)
  })

  it('does not automatically exclude identifiers', () => {
    renderStep()

    expect(
      getFeatureCheckbox('customer_id'),
    ).toBeChecked()
  })

  it('does not automatically exclude categorical columns', () => {
    renderStep()

    expect(
      getFeatureCheckbox('region'),
    ).toBeChecked()
  })

  it('does not automatically exclude boolean columns', () => {
    renderStep()

    expect(
      getFeatureCheckbox('active'),
    ).toBeChecked()
  })
})


// ==========================================================
// Feature statistics
// ==========================================================

describe('FeatureSelectionStep statistics', () => {
  it('calculates default feature statistics', () => {
    renderStep()

    expectStatistics({
      total: 6,
      target: 1,
      included: 5,
      excluded: 0,
    })
  })

  it('calculates statistics with excluded features', () => {
    renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'region',
        ],
      }),
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 3,
      excluded: 2,
    })
  })

  it('calculates statistics without a target', () => {
    renderStep({
      form: makeForm({
        targetColumn: '',
      }),
    })

    expectStatistics({
      total: 6,
      target: 0,
      included: 6,
      excluded: 0,
    })
  })

  it('ignores unknown excluded columns in statistics', () => {
    renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'unknown_column',
        ],
      }),
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 4,
      excluded: 1,
    })
  })

  it('does not double count duplicate exclusions', () => {
    renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'customer_id',
        ],
      }),
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 4,
      excluded: 1,
    })
  })

  it('does not count the target as an excluded feature', () => {
    renderStep({
      form: makeForm({
        excludedColumns: ['churn'],
      }),
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 5,
      excluded: 0,
    })
  })

  it('does not count an unknown target as selected', () => {
    renderStep({
      form: makeForm({
        targetColumn: 'unknown_column',
      }),
    })

    expectStatistics({
      total: 6,
      target: 0,
      included: 6,
      excluded: 0,
    })
  })

  it('supports zero remaining input features', () => {
    renderStep({
      form: makeForm({
        excludedColumns: COLUMNS.filter(
          (column) => column !== 'churn',
        ),
      }),
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 0,
      excluded: 5,
    })
  })

  it('uses actual column membership rather than reported column count', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_count: 999,
      },
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 5,
      excluded: 0,
    })
  })
})


// ==========================================================
// Bulk inclusion
// ==========================================================

describe('FeatureSelectionStep bulk inclusion', () => {
  it('disables bulk inclusion when nothing is excluded', () => {
    renderStep()

    expect(getIncludeAllButton())
      .toBeDisabled()
  })

  it('enables bulk inclusion when features are excluded', () => {
    renderStep({
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    expect(getIncludeAllButton())
      .toBeEnabled()
  })

  it('reports an empty exclusion list', () => {
    const { props } = renderStep({
      form: makeForm({
        excludedColumns: [
          'customer_id',
          'region',
        ],
      }),
    })

    fireEvent.click(getIncludeAllButton())

    expect(props.onExcludedColumnsChange)
      .toHaveBeenCalledTimes(1)

    expect(props.onExcludedColumnsChange)
      .toHaveBeenCalledWith([])
  })

  it('does not invoke the target change callback', () => {
    const { props } = renderStep({
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    fireEvent.click(getIncludeAllButton())

    expect(props.onTargetChange)
      .not.toHaveBeenCalled()
  })
})


// ==========================================================
// Real useExperimentForm integration
// ==========================================================

describe('FeatureSelectionStep form hook integration', () => {
  it('restores the saved configuration', () => {
    render(
      <IntegratedStep
        excludedColumns={['customer_id']}
      />,
    )

    expect(readConfiguration()).toEqual({
      target_column: 'churn',
      excluded_columns: ['customer_id'],
    })
  })

  it('updates the target in the actual form hook', () => {
    render(<IntegratedStep />)

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    expect(readConfiguration())
      .toMatchObject({
        target_column: 'region',
      })
  })

  it('removes a newly selected target from exclusions', () => {
    render(
      <IntegratedStep
        excludedColumns={[
          'customer_id',
          'region',
        ]}
      />,
    )

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    expect(readConfiguration()).toEqual({
      target_column: 'region',
      excluded_columns: ['customer_id'],
    })
  })

  it('restores the previous target as an input feature', () => {
    render(<IntegratedStep />)

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    expect(
      getFeatureCheckbox('churn'),
    ).toBeChecked()

    expect(
      getFeatureCheckbox('churn'),
    ).toBeEnabled()
  })

  it('disables the newly selected target checkbox', () => {
    render(<IntegratedStep />)

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    expect(
      getFeatureCheckbox('region'),
    ).toBeDisabled()

    expect(
      getFeatureCheckbox('region'),
    ).not.toBeChecked()
  })

  it('excludes a feature in the actual form hook', () => {
    render(<IntegratedStep />)

    fireEvent.click(
      getFeatureCheckbox('customer_id'),
    )

    expect(readConfiguration()).toEqual({
      target_column: 'churn',
      excluded_columns: ['customer_id'],
    })
  })

  it('restores an excluded feature', () => {
    render(
      <IntegratedStep
        excludedColumns={['customer_id']}
      />,
    )

    fireEvent.click(
      getFeatureCheckbox('customer_id'),
    )

    expect(readConfiguration()).toEqual({
      target_column: 'churn',
      excluded_columns: [],
    })

    expect(
      getFeatureCheckbox('customer_id'),
    ).toBeChecked()
  })

  it('updates statistics after excluding a feature', () => {
    render(<IntegratedStep />)

    fireEvent.click(
      getFeatureCheckbox('customer_id'),
    )

    expectStatistics({
      total: 6,
      target: 1,
      included: 4,
      excluded: 1,
    })
  })

  it('updates statistics after changing to an excluded target', () => {
    render(
      <IntegratedStep
        excludedColumns={['region']}
      />,
    )

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 5,
      excluded: 0,
    })
  })

  it('restores all input features through the form hook', () => {
    render(
      <IntegratedStep
        excludedColumns={[
          'customer_id',
          'age',
          'region',
        ]}
      />,
    )

    fireEvent.click(getIncludeAllButton())

    expect(readConfiguration()).toEqual({
      target_column: 'churn',
      excluded_columns: [],
    })

    expectStatistics({
      total: 6,
      target: 1,
      included: 5,
      excluded: 0,
    })
  })

  it('preserves target protection after bulk inclusion', () => {
    render(
      <IntegratedStep
        excludedColumns={['customer_id']}
      />,
    )

    fireEvent.click(getIncludeAllButton())

    expect(
      getFeatureCheckbox('churn'),
    ).toBeDisabled()

    expect(
      getFeatureCheckbox('churn'),
    ).not.toBeChecked()
  })

  it('reports zero input features immediately', () => {
    render(<IntegratedStep />)

    for (const column of COLUMNS) {
      if (column !== 'churn') {
        fireEvent.click(
          getFeatureCheckbox(column),
        )
      }
    }

    expect(
      screen.getByText(
        'At least one input feature must remain selected.',
      ),
    ).toBeInTheDocument()
  })

  it('clears the zero-feature warning after recovery', () => {
    render(
      <IntegratedStep
        excludedColumns={COLUMNS.filter(
          (column) => column !== 'churn',
        )}
      />,
    )

    fireEvent.click(
      getFeatureCheckbox('age'),
    )

    expect(
      screen.queryByText(
        'At least one input feature must remain selected.',
      ),
    ).not.toBeInTheDocument()
  })

  it('handles repeated feature toggling without duplicate exclusions', () => {
    render(<IntegratedStep />)

    const checkbox =
      getFeatureCheckbox('customer_id')

    fireEvent.click(checkbox)
    fireEvent.click(checkbox)
    fireEvent.click(checkbox)

    expect(readConfiguration()).toEqual({
      target_column: 'churn',
      excluded_columns: ['customer_id'],
    })
  })
})


// ==========================================================
// Validation and accessibility
// ==========================================================

describe('FeatureSelectionStep validation', () => {
  it('renders a target validation error', () => {
    renderStep({
      errors: {
        [TARGET_PATH]: 'Select a target column.',
      },
    })

    expect(
      screen.getByText(
        'Select a target column.',
      ),
    ).toBeInTheDocument()
  })

  it('marks the target selector invalid', () => {
    renderStep({
      errors: {
        [TARGET_PATH]: 'Invalid target.',
      },
    })

    expect(getTargetSelect())
      .toHaveAttribute('aria-invalid', 'true')
  })

  it('associates target errors with the selector', () => {
    renderStep({
      errors: {
        [TARGET_PATH]: 'Invalid target.',
      },
    })

    expect(getTargetSelect())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'Invalid target.',
        ),
      )
  })

  it('renders an excluded-column validation error', () => {
    renderStep({
      errors: {
        [EXCLUDED_PATH]:
          'Excluded columns must be unique.',
      },
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Excluded columns must be unique.',
    )
  })

  it('marks the feature group invalid', () => {
    renderStep({
      errors: {
        [EXCLUDED_PATH]: 'Invalid exclusions.',
      },
    })

    expect(getFeatureGroup())
      .toHaveAttribute('aria-invalid', 'true')
  })

  it('associates exclusion errors with the feature group', () => {
    renderStep({
      errors: {
        [EXCLUDED_PATH]: 'Invalid exclusions.',
      },
    })

    expect(getFeatureGroup())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'Invalid exclusions.',
        ),
      )
  })

  it('renders configuration-level validation errors', () => {
    renderStep({
      errors: {
        [FEATURE_PATH]:
          'Valid dataset column metadata is required.',
      },
    })

    expect(
      screen.getByText(
        'Invalid feature selection',
      ),
    ).toBeInTheDocument()
  })

  it('renders immediate feedback when no input features remain', () => {
    renderStep({
      form: makeForm({
        excludedColumns: COLUMNS.filter(
          (column) => column !== 'churn',
        ),
      }),
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'At least one input feature must remain selected.',
    )
  })

  it('prioritizes supplied validation errors', () => {
    renderStep({
      form: makeForm({
        excludedColumns: COLUMNS.filter(
          (column) => column !== 'churn',
        ),
      }),
      errors: {
        [EXCLUDED_PATH]: 'Invalid exclusions.',
      },
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Invalid exclusions.',
    )

    expect(
      screen.queryByText(
        'At least one input feature must remain selected.',
      ),
    ).not.toBeInTheDocument()
  })

  it('does not display validation errors for the default configuration', () => {
    renderStep()

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)
  })

  it('clears validation feedback when errors are removed', () => {
    const { props, rerender } = renderStep({
      errors: {
        [TARGET_PATH]: 'Invalid target.',
        [EXCLUDED_PATH]: 'Invalid exclusions.',
      },
    })

    rerender(
      <FeatureSelectionStep
        {...props}
        errors={{}}
      />,
    )

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)

    expect(getTargetSelect())
      .not.toHaveAttribute('aria-invalid', 'true')

    expect(getFeatureGroup())
      .not.toHaveAttribute('aria-invalid', 'true')
  })
})


// ==========================================================
// Metadata lifecycle
// ==========================================================

describe('FeatureSelectionStep dataset metadata', () => {
  it('renders the metadata loading state', () => {
    renderStep({
      datasetLoading: true,
    })

    expect(
      screen.getByText(
        'Loading dataset columns...',
      ),
    ).toBeInTheDocument()
  })

  it('hides feature controls during loading', () => {
    renderStep({
      datasetLoading: true,
    })

    expect(
      screen.queryByRole('combobox'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryAllByRole('checkbox'),
    ).toHaveLength(0)
  })

  it('renders metadata retrieval errors', () => {
    renderStep({
      datasetError: 'Network unavailable.',
    })

    expect(
      screen.getByText(
        'Unable to load dataset metadata',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Network unavailable.'),
    ).toBeInTheDocument()
  })

  it('supports retrying metadata retrieval', () => {
    const { props } = renderStep({
      datasetError: 'Network unavailable.',
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(props.onRetryDataset)
      .toHaveBeenCalledTimes(1)
  })

  it('does not offer retry while disabled', () => {
    renderStep({
      datasetError: 'Network unavailable.',
      disabled: true,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Try again',
      }),
    ).not.toBeInTheDocument()
  })

  it('handles unavailable dataset metadata', () => {
    renderStep({
      dataset: null,
    })

    expect(
      screen.getByText(
        'Dataset metadata unavailable',
      ),
    ).toBeInTheDocument()
  })

  it('does not render stale dataset columns', () => {
    renderStep({
      dataset: {
        ...DATASET,
        id: '123e4567-e89b-12d3-a456-426614174099',
      },
    })

    expect(
      screen.queryAllByRole('checkbox'),
    ).toHaveLength(0)

    expect(
      screen.getByText(
        'Dataset metadata unavailable',
      ),
    ).toBeInTheDocument()
  })

  it('requires a selected dataset identifier', () => {
    renderStep({
      form: makeForm({
        datasetId: '',
      }),
    })

    expect(
      screen.queryByRole('combobox'),
    ).not.toBeInTheDocument()
  })

  it('renders feature controls when metadata becomes available', () => {
    const { props, rerender } = renderStep({
      dataset: null,
      datasetLoading: true,
    })

    rerender(
      <FeatureSelectionStep
        {...props}
        dataset={DATASET}
        datasetLoading={false}
      />,
    )

    expect(getTargetSelect())
      .toBeInTheDocument()

    expect(
      screen.getAllByRole('checkbox'),
    ).toHaveLength(6)
  })

  it('removes stale feature controls when metadata becomes unavailable', () => {
    const { props, rerender } = renderStep()

    rerender(
      <FeatureSelectionStep
        {...props}
        dataset={null}
      />,
    )

    expect(
      screen.queryAllByRole('checkbox'),
    ).toHaveLength(0)
  })
})


// ==========================================================
// Invalid metadata and edge cases
// ==========================================================

describe('FeatureSelectionStep metadata edge cases', () => {
  it.each([
    ['missing columns', undefined],
    ['null columns', null],
    ['empty columns', []],
    ['non-array columns', 'age'],
    ['duplicate columns', ['age', 'age']],
    ['empty column name', ['age', '']],
    ['blank column name', ['age', '  ']],
    ['numeric column name', ['age', 123]],
    ['null column name', ['age', null]],
    ['sparse columns', new Array(2)],
  ])(
    'rejects %s',
    (_, columnNames) => {
      renderStep({
        dataset: {
          ...DATASET,
          column_names: columnNames,
        },
      })

      expect(
        screen.getByText(
          'Invalid dataset column metadata',
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByRole('combobox'),
      ).not.toBeInTheDocument()
    },
  )

  it('supports retrying invalid metadata', () => {
    const { props } = renderStep({
      dataset: {
        ...DATASET,
        column_names: [],
      },
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    )

    expect(props.onRetryDataset)
      .toHaveBeenCalledTimes(1)
  })

  it('disables invalid metadata retry during submission', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_names: [],
      },
      disabled: true,
    })

    expect(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    ).toBeDisabled()
  })

  it('warns when the dataset contains only one column', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_names: ['churn'],
        column_count: 1,
      },
    })

    expect(
      screen.getByText(
        'Insufficient dataset columns',
      ),
    ).toBeInTheDocument()

    expectStatistics({
      total: 1,
      target: 1,
      included: 0,
      excluded: 0,
    })
  })

  it.each([
    ['missing types', undefined],
    ['null types', null],
    ['empty type mapping', {}],
    ['blank type', { age: '' }],
    ['numeric type', { age: 123 }],
    ['null type', { age: null }],
  ])(
    'handles %s',
    (_, columnTypes) => {
      renderStep({
        dataset: {
          ...DATASET,
          column_types: columnTypes,
        },
      })

      expect(
        getFeatureCheckbox('age'),
      ).toHaveAccessibleDescription(
        'Unknown type',
      )
    },
  )

  it('supports column names containing spaces', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_names: [
          'annual income',
          'churn',
        ],
        column_types: {
          'annual income': 'float64',
          churn: 'object',
        },
      },
    })

    expect(
      getFeatureCheckbox('annual income'),
    ).toBeChecked()
  })

  it('supports Unicode column names', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_names: ['收入', 'churn'],
        column_types: {
          收入: 'float64',
          churn: 'object',
        },
      },
    })

    expect(
      getFeatureCheckbox('收入'),
    ).toBeChecked()
  })

  it('does not interpret inherited object properties as column types', () => {
    renderStep({
      dataset: {
        ...DATASET,
        column_names: [
          'constructor',
          'churn',
        ],
        column_types: {},
      },
    })

    expect(
      getFeatureCheckbox('constructor'),
    ).toHaveAccessibleDescription(
      'Unknown type',
    )
  })
})


// ==========================================================
// Disabled state
// ==========================================================

describe('FeatureSelectionStep disabled state', () => {
  it('disables target selection', () => {
    renderStep({
      disabled: true,
    })

    expect(getTargetSelect())
      .toBeDisabled()
  })

  it('disables every feature checkbox', () => {
    renderStep({
      disabled: true,
    })

    for (
      const checkbox of
      screen.getAllByRole('checkbox')
    ) {
      expect(checkbox).toBeDisabled()
    }
  })

  it('disables bulk inclusion', () => {
    renderStep({
      disabled: true,
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    expect(getIncludeAllButton())
      .toBeDisabled()
  })

  it('does not toggle features while disabled', () => {
    const { props } = renderStep({
      disabled: true,
    })

    fireEvent.click(
      getFeatureCheckbox('age'),
    )

    expect(props.onToggleExcludedColumn)
      .not.toHaveBeenCalled()
  })

  it('does not invoke bulk inclusion while disabled', () => {
    const { props } = renderStep({
      disabled: true,
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    fireEvent.click(getIncludeAllButton())

    expect(props.onExcludedColumnsChange)
      .not.toHaveBeenCalled()
  })

  it('restores controls when re-enabled', () => {
    const { props, rerender } = renderStep({
      disabled: true,
      form: makeForm({
        excludedColumns: ['customer_id'],
      }),
    })

    rerender(
      <FeatureSelectionStep
        {...props}
        disabled={false}
      />,
    )

    expect(getTargetSelect()).toBeEnabled()

    expect(
      getFeatureCheckbox('age'),
    ).toBeEnabled()

    expect(getIncludeAllButton())
      .toBeEnabled()

    expect(
      getFeatureCheckbox('churn'),
    ).toBeDisabled()
  })
})


// ==========================================================
// Immutability
// ==========================================================

describe('FeatureSelectionStep immutability', () => {
  it('does not mutate the supplied form', () => {
    const form = makeForm({
      excludedColumns: ['customer_id'],
    })

    const original = structuredClone(form)

    renderStep({ form })

    fireEvent.change(getTargetSelect(), {
      target: {
        value: 'region',
      },
    })

    fireEvent.click(
      getFeatureCheckbox('age'),
    )

    fireEvent.click(getIncludeAllButton())

    expect(form).toEqual(original)
  })

  it('does not mutate dataset metadata', () => {
    const dataset = structuredClone(DATASET)
    const original = structuredClone(dataset)

    renderStep({ dataset })

    fireEvent.click(
      getFeatureCheckbox('age'),
    )

    expect(dataset).toEqual(original)
  })
})
