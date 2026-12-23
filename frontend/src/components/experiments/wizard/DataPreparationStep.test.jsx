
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

import { DataPreparationStep } from './DataPreparationStep'

import { useExperimentForm } from '../../../hooks/useExperimentForm'

import {
  createDefaultExperimentForm,
  createDefaultPreprocessingConfig,
  createDefaultSplitConfig,
} from '../../../lib/experimentConfig'

import {
  validatePreprocessingConfig,
  validateSplitConfig,
} from '../../../lib/experimentValidation'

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

const PREPROCESSING_PATH =
  'configuration.data_preparation.preprocessing'

const SPLIT_PATH =
  'configuration.data_preparation.split'

const DATASET = makeDataset({
  row_count: 101,
})

function makeForm({
  datasetId = DATASET_ID,
  preprocessing = {},
  split = {},
} = {}) {
  const form = createDefaultExperimentForm({
    datasetId,
    targetColumn: 'churn',
  })

  form.name = 'Customer churn experiment'

  const preparation =
    form.configuration.data_preparation

  preparation.preprocessing = {
    ...preparation.preprocessing,
    ...preprocessing,
  }

  preparation.split = {
    ...preparation.split,
    ...split,
  }

  preparation.feature_selection
    .excluded_columns = ['age']

  return form
}


// ==========================================================
// Rendering helpers
// ==========================================================

function renderStep(overrides = {}) {
  const props = {
    form: makeForm(),
    dataset: DATASET,
    onPreprocessingChange: vi.fn(),
    onSplitChange: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <DataPreparationStep {...props} />,
    ),
    props,
  }
}

function getNumericalImputation() {
  return screen.getByRole('combobox', {
    name: 'Numerical imputation',
  })
}

function getCategoricalImputation() {
  return screen.getByRole('combobox', {
    name: 'Categorical imputation',
  })
}

function getNumericalScaling() {
  return screen.getByRole('combobox', {
    name: 'Numerical scaling',
  })
}

function getFillValue() {
  return screen.getByRole('textbox', {
    name: 'Categorical fill value',
  })
}

function getTestPercentage() {
  return screen.getByRole('spinbutton', {
    name: 'Test set percentage',
  })
}

function getRandomState() {
  return screen.getByRole('spinbutton', {
    name: 'Split random state',
  })
}

function getRestoreButton() {
  return screen.getByRole('button', {
    name: 'Restore defaults',
  })
}

function changeValue(control, value) {
  fireEvent.change(control, {
    target: {
      value: String(value),
    },
  })
}

function getOptionValues(control) {
  return within(control)
    .getAllByRole('option')
    .map((option) => option.value)
}


// ==========================================================
// Real form hook integration
// ==========================================================

function IntegratedStep({
  preprocessing = {},
  split = {},
  dataset = DATASET,
  disabled = false,
  showErrors = false,
} = {}) {
  const initialForm = makeForm({
    preprocessing,
    split,
  })

  const initialExperiment = makeExperiment({
    name: initialForm.name,
    configuration:
      initialForm.configuration,
  })

  const state = useExperimentForm({
    initialExperiment,
    dataset,
  })

  const preparation =
    state.form.configuration.data_preparation

  const errors = showErrors
    ? {
        ...validatePreprocessingConfig(
          preparation.preprocessing,
        ),
        ...validateSplitConfig(
          preparation.split,
        ),
      }
    : {}

  return (
    <>
      <DataPreparationStep
        form={state.form}
        dataset={dataset}
        errors={errors}
        disabled={disabled}
        onPreprocessingChange={
          state.setPreprocessingField
        }
        onSplitChange={
          state.setSplitField
        }
      />

      <output data-testid="experiment-form">
        {JSON.stringify(state.form)}
      </output>
    </>
  )
}

function readForm() {
  return JSON.parse(
    screen.getByTestId(
      'experiment-form',
    ).textContent,
  )
}

function readPreparation() {
  return readForm()
    .configuration.data_preparation
}


// ==========================================================
// Default rendering
// ==========================================================

describe('DataPreparationStep rendering', () => {
  it.each([
    'Feature preprocessing',
    'Missing-value handling',
    'Numerical feature scaling',
    'Categorical encoding',
    'Train-test split',
  ])(
    'renders the %s heading',
    (heading) => {
      renderStep()

      expect(
        screen.getByRole('heading', {
          name: heading,
        }),
      ).toBeInTheDocument()
    },
  )

  it('renders default numerical imputation', () => {
    renderStep()

    expect(getNumericalImputation())
      .toHaveValue('median')
  })

  it('renders default categorical imputation', () => {
    renderStep()

    expect(getCategoricalImputation())
      .toHaveValue('most_frequent')
  })

  it('renders default numerical scaling', () => {
    renderStep()

    expect(getNumericalScaling())
      .toHaveValue('standard')
  })

  it('renders the default fill value', () => {
    renderStep()

    expect(getFillValue())
      .toHaveValue('__MISSING__')
  })

  it('renders the default test percentage', () => {
    renderStep()

    expect(getTestPercentage())
      .toHaveValue(20)
  })

  it('renders the default random state', () => {
    renderStep()

    expect(getRandomState())
      .toHaveValue(42)
  })

  it('disables default restoration initially', () => {
    renderStep()

    expect(getRestoreButton())
      .toBeDisabled()
  })

  it('renders every supported numerical imputation option', () => {
    renderStep()

    expect(
      getOptionValues(
        getNumericalImputation(),
      ),
    ).toEqual([
      '',
      'mean',
      'median',
    ])
  })

  it('renders every supported categorical imputation option', () => {
    renderStep()

    expect(
      getOptionValues(
        getCategoricalImputation(),
      ),
    ).toEqual([
      '',
      'most_frequent',
      'constant',
    ])
  })

  it('renders every supported scaling option', () => {
    renderStep()

    expect(
      getOptionValues(
        getNumericalScaling(),
      ),
    ).toEqual([
      '',
      'standard',
      'minmax',
      'robust',
      'none',
    ])
  })

  it('marks all configuration controls as required', () => {
    renderStep()

    for (const control of [
      getNumericalImputation(),
      getCategoricalImputation(),
      getNumericalScaling(),
      getFillValue(),
      getTestPercentage(),
      getRandomState(),
    ]) {
      expect(control).toBeRequired()
    }
  })

  it('does not display default validation errors', () => {
    renderStep()

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)
  })
})


// ==========================================================
// Numerical imputation
// ==========================================================

describe('DataPreparationStep numerical imputation', () => {
  it.each(['mean', 'median'])(
    'restores %s imputation',
    (strategy) => {
      renderStep({
        form: makeForm({
          preprocessing: {
            numerical_imputation: strategy,
          },
        }),
      })

      expect(getNumericalImputation())
        .toHaveValue(strategy)
    },
  )

  it('reports selection of mean imputation', () => {
    const { props } = renderStep()

    changeValue(
      getNumericalImputation(),
      'mean',
    )

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledExactlyOnceWith(
        'numerical_imputation',
        'mean',
      )
  })

  it('reports selection of median imputation', () => {
    const { props } = renderStep({
      form: makeForm({
        preprocessing: {
          numerical_imputation: 'mean',
        },
      }),
    })

    changeValue(
      getNumericalImputation(),
      'median',
    )

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledExactlyOnceWith(
        'numerical_imputation',
        'median',
      )
  })

  it('explains mean imputation', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          numerical_imputation: 'mean',
        },
      }),
    })

    expect(getNumericalImputation())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'arithmetic mean',
        ),
      )
  })

  it('explains median imputation', () => {
    renderStep()

    expect(getNumericalImputation())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'extreme values',
        ),
      )
  })

  it('does not display an unsupported strategy as valid', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          numerical_imputation: 'unsupported',
        },
      }),
    })

    expect(getNumericalImputation())
      .toHaveValue('')
  })
})


// ==========================================================
// Categorical imputation
// ==========================================================

describe('DataPreparationStep categorical imputation', () => {
  it.each([
    'most_frequent',
    'constant',
  ])(
    'restores %s imputation',
    (strategy) => {
      renderStep({
        form: makeForm({
          preprocessing: {
            categorical_imputation: strategy,
          },
        }),
      })

      expect(getCategoricalImputation())
        .toHaveValue(strategy)
    },
  )

  it('reports selection of constant imputation', () => {
    const { props } = renderStep()

    changeValue(
      getCategoricalImputation(),
      'constant',
    )

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledExactlyOnceWith(
        'categorical_imputation',
        'constant',
      )
  })

  it('reports selection of most frequent imputation', () => {
    const { props } = renderStep({
      form: makeForm({
        preprocessing: {
          categorical_imputation: 'constant',
        },
      }),
    })

    changeValue(
      getCategoricalImputation(),
      'most_frequent',
    )

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledExactlyOnceWith(
        'categorical_imputation',
        'most_frequent',
      )
  })

  it('marks constant replacement inactive by default', () => {
    renderStep()

    expect(
      screen.getByText('Inactive', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('marks constant replacement active when selected', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          categorical_imputation: 'constant',
        },
      }),
    })

    expect(
      screen.getByText('Active', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('keeps the inactive fill value editable', () => {
    renderStep()

    expect(getFillValue()).toBeEnabled()
  })

  it('explains the inactive fill value requirement', () => {
    renderStep()

    expect(getFillValue())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'A valid value is required',
        ),
      )
  })

  it('explains the active fill value', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          categorical_imputation: 'constant',
        },
      }),
    })

    expect(getFillValue())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'Used to replace missing categorical values.',
        ),
      )
  })

  it('handles an unsupported categorical strategy', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          categorical_imputation: 'unknown',
        },
      }),
    })

    expect(getCategoricalImputation())
      .toHaveValue('')
  })
})


// ==========================================================
// Categorical fill value
// ==========================================================

describe('DataPreparationStep categorical fill value', () => {
  it.each([
    'Unknown',
    'Missing category',
    '  Unknown  ',
    '未分类',
    '🙂',
    '0',
    '',
    '   ',
  ])(
    'preserves the exact input %j',
    (value) => {
      const { props } = renderStep()

      changeValue(getFillValue(), value)

      expect(props.onPreprocessingChange)
        .toHaveBeenCalledExactlyOnceWith(
          'categorical_fill_value',
          value,
        )
    },
  )

  it.each([
    ['ABC', 3],
    ['  ABC  ', 7],
    ['🙂', 1],
    ['🙂🙂🙂', 3],
    ['未分类', 3],
    ['', 0],
    ['x'.repeat(100), 100],
    ['x'.repeat(101), 101],
  ])(
    'counts Unicode code points for %j',
    (value, length) => {
      renderStep({
        form: makeForm({
          preprocessing: {
            categorical_fill_value: value,
          },
        }),
      })

      expect(getFillValue())
        .toHaveAccessibleDescription(
          expect.stringContaining(
            `${length}/100 characters`,
          ),
        )
    },
  )

  it('does not truncate overlong values before validation', () => {
    const { props } = renderStep()

    const value = 'x'.repeat(101)

    changeValue(getFillValue(), value)

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledWith(
        'categorical_fill_value',
        value,
      )
  })

  it('renders a null fill value as empty', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          categorical_fill_value: null,
        },
      }),
    })

    expect(getFillValue()).toHaveValue('')
  })
})


// ==========================================================
// Numerical scaling
// ==========================================================

describe('DataPreparationStep numerical scaling', () => {
  it.each([
    'standard',
    'minmax',
    'robust',
    'none',
  ])(
    'restores %s scaling',
    (strategy) => {
      renderStep({
        form: makeForm({
          preprocessing: {
            numerical_scaling: strategy,
          },
        }),
      })

      expect(getNumericalScaling())
        .toHaveValue(strategy)
    },
  )

  it.each([
    'minmax',
    'robust',
    'none',
  ])(
    'reports selection of %s scaling',
    (strategy) => {
      const { props } = renderStep()

      changeValue(
        getNumericalScaling(),
        strategy,
      )

      expect(props.onPreprocessingChange)
        .toHaveBeenCalledExactlyOnceWith(
          'numerical_scaling',
          strategy,
        )
    },
  )

  it('reports selection of standard scaling', () => {
    const { props } = renderStep({
      form: makeForm({
        preprocessing: {
          numerical_scaling: 'none',
        },
      }),
    })

    changeValue(
      getNumericalScaling(),
      'standard',
    )

    expect(props.onPreprocessingChange)
      .toHaveBeenCalledExactlyOnceWith(
        'numerical_scaling',
        'standard',
      )
  })

  it.each([
    ['standard', 'standard deviation'],
    ['minmax', 'zero to one'],
    ['robust', 'interquartile range'],
    ['none', 'original numerical feature scales'],
  ])(
    'explains %s scaling',
    (strategy, description) => {
      renderStep({
        form: makeForm({
          preprocessing: {
            numerical_scaling: strategy,
          },
        }),
      })

      expect(getNumericalScaling())
        .toHaveAccessibleDescription(
          expect.stringContaining(
            description,
          ),
        )
    },
  )

  it('handles unsupported scaling', () => {
    renderStep({
      form: makeForm({
        preprocessing: {
          numerical_scaling: 'unknown',
        },
      }),
    })

    expect(getNumericalScaling())
      .toHaveValue('')
  })
})


// ==========================================================
// ML-specific guidance
// ==========================================================

describe('DataPreparationStep ML guidance', () => {
  it('renders automatic one-hot encoding', () => {
    renderStep()

    expect(
      screen.getByText('One-hot encoding', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('marks categorical encoding automatic', () => {
    renderStep()

    expect(
      screen.getByText('Automatic', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('does not expose an unsupported encoding selector', () => {
    renderStep()

    expect(
      screen.getAllByRole('combobox'),
    ).toHaveLength(3)
  })

  it('explains categorical cardinality handling', () => {
    renderStep()

    expect(
      screen.getByText(
        /Maximum 100 encoded categories/i,
      ),
    ).toBeInTheDocument()
  })

  it('explains previously unseen categories', () => {
    renderStep()

    expect(
      screen.getByText(
        /Previously unseen categories/i,
      ),
    ).toBeInTheDocument()
  })

  it('explains that target values are not imputed', () => {
    renderStep()

    expect(
      screen.getByText(
        'Target values are not imputed',
      ),
    ).toBeInTheDocument()
  })

  it('explains stratified sampling', () => {
    renderStep()

    expect(
      screen.getByText(
        'Stratified sampling',
      ),
    ).toBeInTheDocument()
  })

  it('explains the partition class requirement', () => {
    renderStep()

    expect(
      screen.getByText(
        /Both partitions must contain every/i,
      ),
    ).toBeInTheDocument()
  })

  it('explains data leakage prevention', () => {
    renderStep()

    expect(
      screen.getByText(
        'Preventing data leakage',
      ),
    ).toBeInTheDocument()
  })

  it('explains fold-specific preprocessing', () => {
    renderStep()

    expect(
      screen.getByText(
        /training portion of each cross-validation/i,
      ),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Test percentage conversion
// ==========================================================

describe('DataPreparationStep test percentage', () => {
  it.each([
    [0.1, 10],
    [0.15, 15],
    [0.2, 20],
    [0.25, 25],
    [0.275, 27.5],
    [0.333, 33.3],
    [0.4, 40],
  ])(
    'displays fraction %s as percentage %s',
    (testSize, percentage) => {
      renderStep({
        form: makeForm({
          split: {
            test_size: testSize,
          },
        }),
      })

      expect(getTestPercentage())
        .toHaveValue(percentage)
    },
  )

  it.each([
    [10, 0.1],
    [15, 0.15],
    [25, 0.25],
    [27.5, 0.275],
    [30, 0.3],
    [40, 0.4],
  ])(
    'converts percentage %s into fraction %s',
    (percentage, fraction) => {
      const { props } = renderStep()

      changeValue(
        getTestPercentage(),
        percentage,
      )

      expect(props.onSplitChange)
        .toHaveBeenCalledExactlyOnceWith(
          'test_size',
          fraction,
        )
    },
  )

  it.each([
    [0, 0],
    [-10, -0.1],
    [9, 0.09],
    [41, 0.41],
    [100, 1],
  ])(
    'preserves invalid percentage %s for validation',
    (percentage, fraction) => {
      const { props } = renderStep()

      changeValue(
        getTestPercentage(),
        percentage,
      )

      expect(props.onSplitChange)
        .toHaveBeenCalledExactlyOnceWith(
          'test_size',
          fraction,
        )
    },
  )

  it('converts an empty percentage to null', () => {
    const { props } = renderStep()

    changeValue(
      getTestPercentage(),
      '',
    )

    expect(props.onSplitChange)
      .toHaveBeenCalledExactlyOnceWith(
        'test_size',
        null,
      )
  })

  it('renders the supported numeric bounds', () => {
    renderStep()

    expect(getTestPercentage())
      .toHaveAttribute('min', '10')

    expect(getTestPercentage())
      .toHaveAttribute('max', '40')
  })

  it('supports fractional percentages', () => {
    renderStep()

    expect(getTestPercentage())
      .toHaveAttribute('step', 'any')
  })
})


// ==========================================================
// Random state
// ==========================================================

describe('DataPreparationStep random state', () => {
  it.each([
    0,
    1,
    42,
    123,
    4294967295,
  ])(
    'restores random state %s',
    (randomState) => {
      renderStep({
        form: makeForm({
          split: {
            random_state: randomState,
          },
        }),
      })

      expect(getRandomState())
        .toHaveValue(randomState)
    },
  )

  it.each([
    0,
    1,
    123,
    4294967295,
    -1,
    1.5,
    4294967296,
  ])(
    'reports numeric random state %s',
    (randomState) => {
      const { props } = renderStep()

      changeValue(
        getRandomState(),
        randomState,
      )

      expect(props.onSplitChange)
        .toHaveBeenCalledExactlyOnceWith(
          'random_state',
          randomState,
        )
    },
  )

  it('converts an empty random state to null', () => {
    const { props } = renderStep()

    changeValue(getRandomState(), '')

    expect(props.onSplitChange)
      .toHaveBeenCalledExactlyOnceWith(
        'random_state',
        null,
      )
  })

  it.each([
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    '42',
  ])(
    'renders invalid stored random state %s as empty',
    (randomState) => {
      renderStep({
        form: makeForm({
          split: {
            random_state: randomState,
          },
        }),
      })

      expect(getRandomState())
        .toHaveValue(null)
    },
  )

  it('renders the backend random state bounds', () => {
    renderStep()

    expect(getRandomState())
      .toHaveAttribute('min', '0')

    expect(getRandomState())
      .toHaveAttribute(
        'max',
        '4294967295',
      )

    expect(getRandomState())
      .toHaveAttribute('step', '1')
  })
})


// ==========================================================
// Split distribution
// ==========================================================

describe('DataPreparationStep split distribution', () => {
  it('renders default split percentages', () => {
    renderStep()

    expect(
      screen.getByText('80.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('20.00%'),
    ).toBeInTheDocument()
  })

  it('renders an accessible distribution graphic', () => {
    renderStep()

    expect(
      screen.getByRole('img', {
        name: 'Training set 80.00%, testing set 20.00%',
      }),
    ).toBeInTheDocument()
  })

  it.each([
    [100, 0.2, 80, 20],
    [101, 0.2, 80, 21],
    [103, 0.25, 77, 26],
    [11, 0.1, 9, 2],
    [10, 0.4, 6, 4],
    [1, 0.2, 0, 1],
    [1000, 0.275, 725, 275],
  ])(
    'estimates %s rows at test fraction %s',
    (
      rowCount,
      testSize,
      trainRows,
      testRows,
    ) => {
      renderStep({
        dataset: {
          ...DATASET,
          row_count: rowCount,
        },
        form: makeForm({
          split: {
            test_size: testSize,
          },
        }),
      })

      const expected = [
        `${trainRows.toLocaleString('en-US')} estimated rows`,
        `${testRows.toLocaleString('en-US')} estimated rows`,
      ]

      const actual = screen
        .getAllByText(/estimated rows$/)
        .map((element) =>
          element.textContent.trim(),
        )

      expect(actual).toEqual(expected)
    },
  )

  it('does not claim that estimated partitions are feasible', () => {
    renderStep()

    expect(
      screen.getByText(
        /Actual split feasibility depends/i,
      ),
    ).toBeInTheDocument()
  })

  it.each([
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    0,
    0.09,
    0.41,
    1,
    '0.2',
  ])(
    'hides the distribution for invalid test size %s',
    (testSize) => {
      renderStep({
        form: makeForm({
          split: {
            test_size: testSize,
          },
        }),
      })

      expect(
        screen.getByText(
          'Split preview unavailable',
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByRole('img'),
      ).not.toBeInTheDocument()

      expect(
        screen.queryAllByText(
          /estimated rows$/,
        ),
      ).toHaveLength(0)
    },
  )

  it('updates percentages after a configuration change', () => {
    const { props, rerender } = renderStep()

    rerender(
      <DataPreparationStep
        {...props}
        form={makeForm({
          split: {
            test_size: 0.3,
          },
        })}
      />,
    )

    expect(
      screen.getByRole('img', {
        name: 'Training set 70.00%, testing set 30.00%',
      }),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Dataset metadata
// ==========================================================

describe('DataPreparationStep dataset metadata', () => {
  it('supports missing dataset metadata', () => {
    renderStep({
      dataset: null,
    })

    expect(
      screen.getByText('80.00%'),
    ).toBeInTheDocument()

    expect(
      screen.queryAllByText(
        /estimated rows$/,
      ),
    ).toHaveLength(0)
  })

  it('ignores stale dataset metadata', () => {
    renderStep({
      dataset: {
        ...DATASET,
        id: '123e4567-e89b-12d3-a456-426614174099',
      },
    })

    expect(
      screen.queryAllByText(
        /estimated rows$/,
      ),
    ).toHaveLength(0)
  })

  it('requires an associated dataset identifier for row estimates', () => {
    renderStep({
      form: makeForm({
        datasetId: '',
      }),
    })

    expect(
      screen.queryAllByText(
        /estimated rows$/,
      ),
    ).toHaveLength(0)
  })

  it.each([
    undefined,
    null,
    0,
    -1,
    1.5,
    NaN,
    Infinity,
    '101',
    Number.MAX_SAFE_INTEGER + 1,
  ])(
    'ignores invalid row count %s',
    (rowCount) => {
      renderStep({
        dataset: {
          ...DATASET,
          row_count: rowCount,
        },
      })

      expect(
        screen.queryAllByText(
          /estimated rows$/,
        ),
      ).toHaveLength(0)

      expect(
        screen.getByText('80.00%'),
      ).toBeInTheDocument()
    },
  )

  it('updates estimates when metadata becomes available', () => {
    const { props, rerender } = renderStep({
      dataset: null,
    })

    rerender(
      <DataPreparationStep
        {...props}
        dataset={DATASET}
      />,
    )

    expect(
      screen.getByText('80 estimated rows'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('21 estimated rows'),
    ).toBeInTheDocument()
  })

  it('removes estimates when metadata becomes stale', () => {
    const { props, rerender } = renderStep()

    rerender(
      <DataPreparationStep
        {...props}
        dataset={null}
      />,
    )

    expect(
      screen.queryAllByText(
        /estimated rows$/,
      ),
    ).toHaveLength(0)
  })
})


// ==========================================================
// Restore defaults
// ==========================================================

describe('DataPreparationStep default restoration', () => {
  it.each([
    {
      numerical_imputation: 'mean',
    },
    {
      categorical_imputation: 'constant',
    },
    {
      numerical_scaling: 'none',
    },
    {
      categorical_fill_value: 'Unknown',
    },
  ])(
    'enables restoration for modified preprocessing %j',
    (preprocessing) => {
      renderStep({
        form: makeForm({
          preprocessing,
        }),
      })

      expect(getRestoreButton())
        .toBeEnabled()
    },
  )

  it.each([
    { test_size: 0.3 },
    { random_state: 123 },
    { random_state: null },
    { test_size: null },
  ])(
    'enables restoration for modified split %j',
    (split) => {
      renderStep({
        form: makeForm({
          split,
        }),
      })

      expect(getRestoreButton())
        .toBeEnabled()
    },
  )

  it('restores all four preprocessing fields', () => {
    const { props } = renderStep({
      form: makeForm({
        preprocessing: {
          numerical_imputation: 'mean',
          categorical_imputation: 'constant',
          numerical_scaling: 'none',
          categorical_fill_value: 'Unknown',
        },
      }),
    })

    fireEvent.click(getRestoreButton())

    expect(
      props.onPreprocessingChange.mock.calls,
    ).toEqual(
      Object.entries(
        createDefaultPreprocessingConfig(),
      ),
    )
  })

  it('restores both split fields', () => {
    const { props } = renderStep({
      form: makeForm({
        split: {
          test_size: 0.4,
          random_state: 123,
        },
      }),
    })

    fireEvent.click(getRestoreButton())

    expect(
      props.onSplitChange.mock.calls,
    ).toEqual(
      Object.entries(
        createDefaultSplitConfig(),
      ),
    )
  })

  it('does not invoke restoration for default configuration', () => {
    const { props } = renderStep()

    fireEvent.click(getRestoreButton())

    expect(props.onPreprocessingChange)
      .not.toHaveBeenCalled()

    expect(props.onSplitChange)
      .not.toHaveBeenCalled()
  })
})


// ==========================================================
// Validation and accessibility
// ==========================================================

describe('DataPreparationStep validation', () => {
  it.each([
    [
      `${PREPROCESSING_PATH}.numerical_imputation`,
      getNumericalImputation,
    ],
    [
      `${PREPROCESSING_PATH}.categorical_imputation`,
      getCategoricalImputation,
    ],
    [
      `${PREPROCESSING_PATH}.numerical_scaling`,
      getNumericalScaling,
    ],
    [
      `${PREPROCESSING_PATH}.categorical_fill_value`,
      getFillValue,
    ],
    [
      `${SPLIT_PATH}.test_size`,
      getTestPercentage,
    ],
    [
      `${SPLIT_PATH}.random_state`,
      getRandomState,
    ],
  ])(
    'associates validation errors with %s',
    (path, getControl) => {
      renderStep({
        errors: {
          [path]: 'Invalid configuration value.',
        },
      })

      expect(
        screen.getByText(
          'Invalid configuration value.',
        ),
      ).toBeInTheDocument()

      expect(getControl())
        .toHaveAttribute(
          'aria-invalid',
          'true',
        )

      expect(getControl())
        .toHaveAccessibleDescription(
          expect.stringContaining(
            'Invalid configuration value.',
          ),
        )
    },
  )

  it('renders preprocessing-level validation errors', () => {
    renderStep({
      errors: {
        [PREPROCESSING_PATH]:
          'Invalid preprocessing object.',
      },
    })

    expect(
      screen.getByText(
        'Invalid preprocessing configuration',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Invalid preprocessing object.',
    )
  })

  it('renders split-level validation errors', () => {
    renderStep({
      errors: {
        [SPLIT_PATH]:
          'Invalid split object.',
      },
    })

    expect(
      screen.getByText(
        'Invalid split configuration',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Invalid split object.',
    )
  })

  it('keeps fill value errors visible during most frequent imputation', () => {
    renderStep({
      errors: {
        [`${PREPROCESSING_PATH}.categorical_fill_value`]:
          'Categorical fill value cannot be blank.',
      },
    })

    expect(getCategoricalImputation())
      .toHaveValue('most_frequent')

    expect(getFillValue())
      .toHaveAttribute(
        'aria-invalid',
        'true',
      )
  })

  it('clears validation feedback when errors are removed', () => {
    const { props, rerender } = renderStep({
      errors: {
        [`${SPLIT_PATH}.random_state`]:
          'Invalid random state.',
      },
    })

    rerender(
      <DataPreparationStep
        {...props}
        errors={{}}
      />,
    )

    expect(
      screen.queryByText(
        'Invalid random state.',
      ),
    ).not.toBeInTheDocument()

    expect(getRandomState())
      .not.toHaveAttribute(
        'aria-invalid',
        'true',
      )
  })
})


// ==========================================================
// Real useExperimentForm integration
// ==========================================================

describe('DataPreparationStep form hook integration', () => {
  it('updates numerical imputation', () => {
    render(<IntegratedStep />)

    changeValue(
      getNumericalImputation(),
      'mean',
    )

    expect(
      readPreparation()
        .preprocessing.numerical_imputation,
    ).toBe('mean')
  })

  it('updates categorical imputation', () => {
    render(<IntegratedStep />)

    changeValue(
      getCategoricalImputation(),
      'constant',
    )

    expect(
      readPreparation()
        .preprocessing.categorical_imputation,
    ).toBe('constant')

    expect(
      screen.getByText('Active', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('updates numerical scaling', () => {
    render(<IntegratedStep />)

    changeValue(
      getNumericalScaling(),
      'robust',
    )

    expect(
      readPreparation()
        .preprocessing.numerical_scaling,
    ).toBe('robust')
  })

  it('updates the exact categorical fill value', () => {
    render(<IntegratedStep />)

    changeValue(
      getFillValue(),
      '  Unknown  ',
    )

    expect(
      readPreparation()
        .preprocessing.categorical_fill_value,
    ).toBe('  Unknown  ')
  })

  it('preserves fill values across strategy changes', () => {
    render(<IntegratedStep />)

    changeValue(
      getFillValue(),
      'Unknown',
    )

    changeValue(
      getCategoricalImputation(),
      'constant',
    )

    changeValue(
      getCategoricalImputation(),
      'most_frequent',
    )

    expect(getFillValue())
      .toHaveValue('Unknown')

    expect(
      readPreparation()
        .preprocessing.categorical_fill_value,
    ).toBe('Unknown')
  })

  it('stores test size as a number', () => {
    render(<IntegratedStep />)

    changeValue(
      getTestPercentage(),
      27.5,
    )

    expect(
      readPreparation().split.test_size,
    ).toBe(0.275)
  })

  it('updates partition estimates dynamically', () => {
    render(<IntegratedStep />)

    changeValue(
      getTestPercentage(),
      30,
    )

    expect(
      screen.getByText('70 estimated rows'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('31 estimated rows'),
    ).toBeInTheDocument()
  })

  it('stores random state as a number', () => {
    render(<IntegratedStep />)

    changeValue(getRandomState(), 123)

    expect(
      readPreparation().split.random_state,
    ).toBe(123)
  })

  it('preserves zero as a valid random state', () => {
    render(<IntegratedStep />)

    changeValue(getRandomState(), 0)

    expect(
      readPreparation().split.random_state,
    ).toBe(0)

    expect(getRandomState())
      .toHaveValue(0)
  })

  it('preserves an empty percentage as null', () => {
    render(<IntegratedStep />)

    changeValue(
      getTestPercentage(),
      '',
    )

    expect(
      readPreparation().split.test_size,
    ).toBeNull()

    expect(getTestPercentage())
      .toHaveValue(null)
  })

  it('preserves an empty random state as null', () => {
    render(<IntegratedStep />)

    changeValue(getRandomState(), '')

    expect(
      readPreparation().split.random_state,
    ).toBeNull()
  })

  it('validates an out-of-range test percentage', () => {
    render(
      <IntegratedStep showErrors />,
    )

    changeValue(
      getTestPercentage(),
      41,
    )

    expect(getTestPercentage())
      .toHaveAttribute(
        'aria-invalid',
        'true',
      )

    expect(
      screen.getByText(
        'Test size must be between 10% and 40%.',
      ),
    ).toBeInTheDocument()
  })

  it('clears split errors after correction', () => {
    render(
      <IntegratedStep showErrors />,
    )

    changeValue(
      getTestPercentage(),
      41,
    )

    changeValue(
      getTestPercentage(),
      25,
    )

    expect(getTestPercentage())
      .not.toHaveAttribute(
        'aria-invalid',
        'true',
      )

    expect(
      readPreparation().split.test_size,
    ).toBe(0.25)
  })

  it.each([
    -1,
    1.5,
    4294967296,
  ])(
    'validates invalid random state %s',
    (value) => {
      render(
        <IntegratedStep showErrors />,
      )

      changeValue(
        getRandomState(),
        value,
      )

      expect(getRandomState())
        .toHaveAttribute(
          'aria-invalid',
          'true',
        )
    },
  )

  it('validates blank categorical fill values', () => {
    render(
      <IntegratedStep showErrors />,
    )

    changeValue(getFillValue(), '   ')

    expect(
      screen.getByText(
        'Categorical fill value cannot be blank.',
      ),
    ).toBeInTheDocument()
  })

  it('accepts exactly 100 Unicode characters', () => {
    render(
      <IntegratedStep showErrors />,
    )

    changeValue(
      getFillValue(),
      '🙂'.repeat(100),
    )

    expect(getFillValue())
      .not.toHaveAttribute(
        'aria-invalid',
        'true',
      )
  })

  it('rejects more than 100 Unicode characters', () => {
    render(
      <IntegratedStep showErrors />,
    )

    changeValue(
      getFillValue(),
      '🙂'.repeat(101),
    )

    expect(
      screen.getByText(
        'Categorical fill value cannot exceed 100 characters.',
      ),
    ).toBeInTheDocument()
  })

  it('restores every preparation default through the actual hook', () => {
    render(
      <IntegratedStep
        preprocessing={{
          numerical_imputation: 'mean',
          categorical_imputation: 'constant',
          numerical_scaling: 'none',
          categorical_fill_value: 'Unknown',
        }}
        split={{
          test_size: 0.4,
          random_state: 123,
        }}
      />,
    )

    fireEvent.click(getRestoreButton())

    expect(
      readPreparation().preprocessing,
    ).toEqual(
      createDefaultPreprocessingConfig(),
    )

    expect(
      readPreparation().split,
    ).toEqual(
      createDefaultSplitConfig(),
    )

    expect(getRestoreButton())
      .toBeDisabled()
  })

  it('preserves all unrelated form fields during restoration', () => {
    render(
      <IntegratedStep
        preprocessing={{
          numerical_scaling: 'none',
        }}
        split={{
          random_state: 123,
        }}
      />,
    )

    const before = readForm()

    fireEvent.click(getRestoreButton())

    const expected = structuredClone(before)

    expected.configuration
      .data_preparation.preprocessing =
        createDefaultPreprocessingConfig()

    expected.configuration
      .data_preparation.split =
        createDefaultSplitConfig()

    expect(readForm()).toEqual(expected)
  })

  it('clears preparation errors after restoring defaults', () => {
    render(
      <IntegratedStep
        showErrors
        preprocessing={{
          categorical_fill_value: '',
        }}
        split={{
          test_size: 0.5,
          random_state: -1,
        }}
      />,
    )

    fireEvent.click(getRestoreButton())

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)

    expect(getRestoreButton())
      .toBeDisabled()
  })

  it('preserves multiple sequential configuration changes', () => {
    render(<IntegratedStep />)

    changeValue(
      getNumericalImputation(),
      'mean',
    )

    changeValue(
      getCategoricalImputation(),
      'constant',
    )

    changeValue(
      getNumericalScaling(),
      'minmax',
    )

    changeValue(
      getFillValue(),
      'Unknown',
    )

    changeValue(
      getTestPercentage(),
      25,
    )

    changeValue(
      getRandomState(),
      123,
    )

    expect(readPreparation()).toEqual({
      feature_selection: {
        target_column: 'churn',
        excluded_columns: ['age'],
      },
      preprocessing: {
        numerical_imputation: 'mean',
        categorical_imputation: 'constant',
        numerical_scaling: 'minmax',
        categorical_fill_value: 'Unknown',
      },
      split: {
        test_size: 0.25,
        random_state: 123,
      },
    })
  })
})


// ==========================================================
// Disabled state
// ==========================================================

describe('DataPreparationStep disabled state', () => {
  it('disables all configuration controls', () => {
    renderStep({
      disabled: true,
    })

    for (const control of [
      getNumericalImputation(),
      getCategoricalImputation(),
      getNumericalScaling(),
      getFillValue(),
      getTestPercentage(),
      getRandomState(),
    ]) {
      expect(control).toBeDisabled()
    }
  })

  it('disables restoration for modified configuration', () => {
    renderStep({
      disabled: true,
      form: makeForm({
        split: {
          random_state: 123,
        },
      }),
    })

    expect(getRestoreButton())
      .toBeDisabled()
  })

  it('does not restore defaults while disabled', () => {
    const { props } = renderStep({
      disabled: true,
      form: makeForm({
        split: {
          random_state: 123,
        },
      }),
    })

    fireEvent.click(getRestoreButton())

    expect(props.onPreprocessingChange)
      .not.toHaveBeenCalled()

    expect(props.onSplitChange)
      .not.toHaveBeenCalled()
  })

  it('preserves the split preview while disabled', () => {
    renderStep({
      disabled: true,
    })

    expect(
      screen.getByRole('img', {
        name: 'Training set 80.00%, testing set 20.00%',
      }),
    ).toBeInTheDocument()
  })

  it('restores controls when re-enabled', () => {
    const { props, rerender } = renderStep({
      disabled: true,
      form: makeForm({
        split: {
          random_state: 123,
        },
      }),
    })

    rerender(
      <DataPreparationStep
        {...props}
        disabled={false}
      />,
    )

    for (const control of [
      getNumericalImputation(),
      getCategoricalImputation(),
      getNumericalScaling(),
      getFillValue(),
      getTestPercentage(),
      getRandomState(),
      getRestoreButton(),
    ]) {
      expect(control).toBeEnabled()
    }
  })
})


// ==========================================================
// Immutability
// ==========================================================

describe('DataPreparationStep immutability', () => {
  it('does not mutate the supplied form', () => {
    const form = makeForm({
      split: {
        random_state: 123,
      },
    })

    const original = structuredClone(form)

    renderStep({ form })

    changeValue(
      getNumericalImputation(),
      'mean',
    )

    changeValue(
      getFillValue(),
      'Unknown',
    )

    changeValue(
      getTestPercentage(),
      30,
    )

    fireEvent.click(getRestoreButton())

    expect(form).toEqual(original)
  })

  it('does not mutate dataset metadata', () => {
    const dataset = structuredClone(DATASET)

    const original =
      structuredClone(dataset)

    renderStep({ dataset })

    changeValue(
      getTestPercentage(),
      30,
    )

    expect(dataset).toEqual(original)
  })
})
