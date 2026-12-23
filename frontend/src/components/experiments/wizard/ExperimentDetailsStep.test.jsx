
import { useState } from 'react'

import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { ExperimentDetailsStep } from './ExperimentDetailsStep'

import { listDatasets } from '../../../api/datasets'

import {
  createDefaultExperimentForm,
} from '../../../lib/experimentConfig'

import {
  DATASET_ID,
  makeDataset,
  makeDatasetList,
} from '../../../test/datasetFixtures'


// ==========================================================
// API boundary
// ==========================================================

vi.mock('../../../api/datasets', async (importOriginal) => {
  const actual = await importOriginal()

  return {
    ...actual,
    listDatasets: vi.fn(),
  }
})


// ==========================================================
// Fixtures
// ==========================================================

const SECOND_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const FIRST_DATASET = makeDataset({
  id: DATASET_ID,
  name: 'Customer churn',
  original_filename: 'customer_churn.csv',
})

const SECOND_DATASET = makeDataset({
  id: SECOND_DATASET_ID,
  name: 'Employee attrition',
  original_filename: 'employee_attrition.csv',
})

const DATASETS = [
  FIRST_DATASET,
  SECOND_DATASET,
]

function makeForm(overrides = {}) {
  return {
    ...createDefaultExperimentForm(),
    ...overrides,
  }
}


// ==========================================================
// Helpers
// ==========================================================

function renderStep(overrides = {}) {
  const props = {
    form: makeForm(),
    onNameChange: vi.fn(),
    onDescriptionChange: vi.fn(),
    onDatasetChange: vi.fn(),
    onRetryDataset: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <ExperimentDetailsStep {...props} />,
    ),
    props,
  }
}

function getNameInput() {
  return screen.getByRole('textbox', {
    name: 'Experiment name',
  })
}

function getDescriptionInput() {
  return screen.getByRole('textbox', {
    name: 'Description',
  })
}

async function waitForDatasets() {
  await screen.findByRole('radio', {
    name: /customer churn/i,
  })
}

function ControlledStep({
  initialForm = makeForm(),
  ...props
}) {
  const [form, setForm] = useState(initialForm)

  const dataset =
    DATASETS.find(
      (item) => item.id === form.dataset_id,
    ) ?? null

  return (
    <ExperimentDetailsStep
      form={form}
      dataset={dataset}
      onNameChange={(name) => {
        setForm((previous) => ({
          ...previous,
          name,
        }))
      }}
      onDescriptionChange={(description) => {
        setForm((previous) => ({
          ...previous,
          description,
        }))
      }}
      onDatasetChange={(datasetId) => {
        setForm((previous) => ({
          ...previous,
          dataset_id: datasetId,
        }))
      }}
      {...props}
    />
  )
}

beforeEach(() => {
  vi.resetAllMocks()

  listDatasets.mockResolvedValue(
    makeDatasetList(DATASETS),
  )
})


// ==========================================================
// Identity fields
// ==========================================================

describe('ExperimentDetailsStep identity fields', () => {
  it('renders the experiment name input', async () => {
    renderStep()

    expect(getNameInput()).toBeInTheDocument()

    await waitForDatasets()
  })

  it('renders the description input', async () => {
    renderStep()

    expect(
      getDescriptionInput(),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('requires an experiment name', async () => {
    renderStep()

    expect(getNameInput()).toBeRequired()

    await waitForDatasets()
  })

  it('does not require a description', async () => {
    renderStep()

    expect(
      getDescriptionInput(),
    ).not.toBeRequired()

    await waitForDatasets()
  })

  it('starts with an empty experiment name', async () => {
    renderStep()

    expect(getNameInput()).toHaveValue('')

    await waitForDatasets()
  })

  it('starts with an empty description', async () => {
    renderStep()

    expect(
      getDescriptionInput(),
    ).toHaveValue('')

    await waitForDatasets()
  })

  it('renders the supplied experiment name', async () => {
    renderStep({
      form: makeForm({
        name: 'Churn experiment',
      }),
    })

    expect(getNameInput()).toHaveValue(
      'Churn experiment',
    )

    await waitForDatasets()
  })

  it('renders the supplied description', async () => {
    renderStep({
      form: makeForm({
        description: 'Compare five classifiers.',
      }),
    })

    expect(getDescriptionInput()).toHaveValue(
      'Compare five classifiers.',
    )

    await waitForDatasets()
  })

  it('normalizes a null description to an empty input', async () => {
    renderStep({
      form: makeForm({
        description: null,
      }),
    })

    expect(
      getDescriptionInput(),
    ).toHaveValue('')

    await waitForDatasets()
  })

  it('renders the name placeholder', async () => {
    renderStep()

    expect(getNameInput()).toHaveAttribute(
      'placeholder',
      'e.g. Customer churn classification',
    )

    await waitForDatasets()
  })

  it('renders the description placeholder', async () => {
    renderStep()

    expect(getDescriptionInput()).toHaveAttribute(
      'placeholder',
      'Describe the objective of this experiment...',
    )

    await waitForDatasets()
  })

  it('uses a multiline description control', async () => {
    renderStep()

    expect(getDescriptionInput().tagName)
      .toBe('TEXTAREA')

    expect(getDescriptionInput())
      .toHaveAttribute('rows', '4')

    await waitForDatasets()
  })
})


// ==========================================================
// Controlled input behavior
// ==========================================================

describe('ExperimentDetailsStep controlled inputs', () => {
  it('reports experiment name changes', async () => {
    const { props } = renderStep()

    fireEvent.change(getNameInput(), {
      target: {
        value: 'New experiment',
      },
    })

    expect(props.onNameChange)
      .toHaveBeenCalledTimes(1)

    expect(props.onNameChange)
      .toHaveBeenCalledWith('New experiment')

    await waitForDatasets()
  })

  it('reports description changes', async () => {
    const { props } = renderStep()

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'Evaluate classifier performance.',
      },
    })

    expect(props.onDescriptionChange)
      .toHaveBeenCalledTimes(1)

    expect(props.onDescriptionChange)
      .toHaveBeenCalledWith(
        'Evaluate classifier performance.',
      )

    await waitForDatasets()
  })

  it('preserves raw name whitespace in the callback', async () => {
    const { props } = renderStep()

    fireEvent.change(getNameInput(), {
      target: {
        value: '  Churn experiment  ',
      },
    })

    expect(props.onNameChange)
      .toHaveBeenCalledWith(
        '  Churn experiment  ',
      )

    await waitForDatasets()
  })

  it('preserves multiline description content', async () => {
    const { props } = renderStep()

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'First objective\nSecond objective',
      },
    })

    expect(props.onDescriptionChange)
      .toHaveBeenCalledWith(
        'First objective\nSecond objective',
      )

    await waitForDatasets()
  })

  it('supports clearing the experiment name', async () => {
    const { props } = renderStep({
      form: makeForm({
        name: 'Existing name',
      }),
    })

    fireEvent.change(getNameInput(), {
      target: {
        value: '',
      },
    })

    expect(props.onNameChange)
      .toHaveBeenCalledWith('')

    await waitForDatasets()
  })

  it('supports clearing the description', async () => {
    const { props } = renderStep({
      form: makeForm({
        description: 'Existing description',
      }),
    })

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: '',
      },
    })

    expect(props.onDescriptionChange)
      .toHaveBeenCalledWith('')

    await waitForDatasets()
  })

  it('updates the name in a controlled parent', async () => {
    render(<ControlledStep />)

    fireEvent.change(getNameInput(), {
      target: {
        value: 'Churn experiment',
      },
    })

    expect(getNameInput()).toHaveValue(
      'Churn experiment',
    )

    await waitForDatasets()
  })

  it('updates the description in a controlled parent', async () => {
    render(<ControlledStep />)

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'Compare models.',
      },
    })

    expect(getDescriptionInput()).toHaveValue(
      'Compare models.',
    )

    await waitForDatasets()
  })

  it('does not change the description when editing the name', async () => {
    render(
      <ControlledStep
        initialForm={makeForm({
          description: 'Original description',
        })}
      />,
    )

    fireEvent.change(getNameInput(), {
      target: {
        value: 'Updated name',
      },
    })

    expect(getDescriptionInput()).toHaveValue(
      'Original description',
    )

    await waitForDatasets()
  })

  it('does not change the name when editing the description', async () => {
    render(
      <ControlledStep
        initialForm={makeForm({
          name: 'Original name',
        })}
      />,
    )

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'Updated description',
      },
    })

    expect(getNameInput()).toHaveValue(
      'Original name',
    )

    await waitForDatasets()
  })
})


// ==========================================================
// Character counters
// ==========================================================

describe('ExperimentDetailsStep character counters', () => {
  it('renders the initial name character count', async () => {
    renderStep()

    expect(
      screen.getByText('0/150 characters'),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('renders the initial description character count', async () => {
    renderStep()

    expect(
      screen.getByText(
        'Optional · 0/2000 characters',
      ),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it.each([
    ['Experiment', 10],
    ['  Experiment  ', 10],
    ['   ', 0],
    ['😀', 1],
    ['A😀B', 3],
    ['模型', 2],
    ['e\u0301', 2],
    ['a'.repeat(150), 150],
    ['a'.repeat(151), 151],
  ])(
    'counts name characters correctly: %s',
    async (name, expectedLength) => {
      renderStep({
        form: makeForm({ name }),
      })

      expect(
        screen.getByText(
          `${expectedLength}/150 characters`,
        ),
      ).toBeInTheDocument()

      await waitForDatasets()
    },
  )

  it.each([
    ['Compare models', 14],
    ['  Compare models  ', 14],
    ['   ', 0],
    ['😀😀', 2],
    ['A😀B', 3],
    ['First\nSecond', 12],
    ['a'.repeat(2000), 2000],
    ['a'.repeat(2001), 2001],
  ])(
    'counts description characters correctly: %s',
    async (description, expectedLength) => {
      renderStep({
        form: makeForm({ description }),
      })

      expect(
        screen.getByText(
          `Optional · ${expectedLength}/2000 characters`,
        ),
      ).toBeInTheDocument()

      await waitForDatasets()
    },
  )

  it('updates the name counter after editing', async () => {
    render(<ControlledStep />)

    fireEvent.change(getNameInput(), {
      target: {
        value: 'Churn',
      },
    })

    expect(
      screen.getByText('5/150 characters'),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('updates the description counter after editing', async () => {
    render(<ControlledStep />)

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'Compare',
      },
    })

    expect(
      screen.getByText(
        'Optional · 7/2000 characters',
      ),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('does not impose a UTF-16 name length restriction', async () => {
    renderStep()

    expect(getNameInput())
      .not.toHaveAttribute('maxlength')

    await waitForDatasets()
  })

  it('does not impose a UTF-16 description length restriction', async () => {
    renderStep()

    expect(getDescriptionInput())
      .not.toHaveAttribute('maxlength')

    await waitForDatasets()
  })
})


// ==========================================================
// Classification information
// ==========================================================

describe('ExperimentDetailsStep problem type', () => {
  it('renders the problem type heading', async () => {
    renderStep()

    expect(
      screen.getByRole('heading', {
        name: 'Problem type',
      }),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('identifies classification as the supported problem type', async () => {
    renderStep()

    expect(
      screen.getByText('Classification'),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('explains the classification objective', async () => {
    renderStep()

    expect(
      screen.getByText(
        /predict categorical target values/i,
      ),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('identifies binary and multiclass support', async () => {
    renderStep()

    expect(
      screen.getByText(
        /binary and multiclass classification experiments/i,
      ),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('does not expose unsupported problem type controls', async () => {
    renderStep()

    await waitForDatasets()

    expect(
      screen.queryByRole('combobox'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('radio', {
        name: /regression/i,
      }),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Dataset integration
// ==========================================================

describe('ExperimentDetailsStep dataset integration', () => {
  it('renders the dataset picker', async () => {
    renderStep()

    expect(
      screen.getByRole('region', {
        name: 'Dataset',
      }),
    ).toBeInTheDocument()

    await waitForDatasets()
  })

  it('retrieves the available datasets', async () => {
    renderStep()

    await waitForDatasets()

    expect(listDatasets)
      .toHaveBeenCalledWith({
        limit: 20,
        offset: 0,
        signal: expect.any(AbortSignal),
      })
  })

  it('reports dataset selection to the parent', async () => {
    const { props } = renderStep()

    await waitForDatasets()

    fireEvent.click(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    )

    expect(props.onDatasetChange)
      .toHaveBeenCalledTimes(1)

    expect(props.onDatasetChange)
      .toHaveBeenCalledWith(DATASET_ID)
  })

  it('reports selection of a different dataset', async () => {
    const { props } = renderStep()

    await waitForDatasets()

    fireEvent.click(
      screen.getByRole('radio', {
        name: /employee attrition/i,
      }),
    )

    expect(props.onDatasetChange)
      .toHaveBeenCalledWith(SECOND_DATASET_ID)
  })

  it('reflects the selected dataset from the form', async () => {
    renderStep({
      form: makeForm({
        dataset_id: DATASET_ID,
      }),
      dataset: FIRST_DATASET,
    })

    await waitForDatasets()

    expect(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    ).toBeChecked()

    expect(
      screen.getByText('Selected dataset'),
    ).toBeInTheDocument()
  })

  it('updates dataset selection in a controlled parent', async () => {
    render(<ControlledStep />)

    await waitForDatasets()

    fireEvent.click(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    )

    expect(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    ).toBeChecked()
  })

  it('preserves experiment identity when selecting a dataset', async () => {
    render(
      <ControlledStep
        initialForm={makeForm({
          name: 'Churn experiment',
          description: 'Compare classifiers.',
        })}
      />,
    )

    await waitForDatasets()

    fireEvent.click(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    )

    expect(getNameInput()).toHaveValue(
      'Churn experiment',
    )

    expect(getDescriptionInput()).toHaveValue(
      'Compare classifiers.',
    )
  })

  it('preserves dataset selection when editing the name', async () => {
    render(
      <ControlledStep
        initialForm={makeForm({
          dataset_id: DATASET_ID,
        })}
      />,
    )

    await waitForDatasets()

    fireEvent.change(getNameInput(), {
      target: {
        value: 'Updated experiment',
      },
    })

    expect(
      screen.getByRole('radio', {
        name: /customer churn/i,
      }),
    ).toBeChecked()

    expect(listDatasets)
      .toHaveBeenCalledTimes(1)
  })

  it('renders the empty dataset collection', async () => {
    listDatasets.mockResolvedValue(
      makeDatasetList([]),
    )

    renderStep()

    expect(
      await screen.findByText(
        'No datasets available',
      ),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Validation and accessibility
// ==========================================================

describe('ExperimentDetailsStep validation', () => {
  it('renders the experiment name error', async () => {
    renderStep({
      errors: {
        name: 'Enter an experiment name.',
      },
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Enter an experiment name.',
    )

    await waitForDatasets()
  })

  it('marks the name input invalid', async () => {
    renderStep({
      errors: {
        name: 'Invalid name.',
      },
    })

    expect(getNameInput()).toHaveAttribute(
      'aria-invalid',
      'true',
    )

    await waitForDatasets()
  })

  it('associates the name error with the input', async () => {
    renderStep({
      errors: {
        name: 'Invalid name.',
      },
    })

    expect(getNameInput())
      .toHaveAccessibleDescription(
        expect.stringContaining('Invalid name.'),
      )

    await waitForDatasets()
  })

  it('renders the description error', async () => {
    renderStep({
      errors: {
        description: 'Description is too long.',
      },
    })

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Description is too long.',
    )

    await waitForDatasets()
  })

  it('marks the description input invalid', async () => {
    renderStep({
      errors: {
        description: 'Invalid description.',
      },
    })

    expect(getDescriptionInput())
      .toHaveAttribute('aria-invalid', 'true')

    await waitForDatasets()
  })

  it('associates the description error with the input', async () => {
    renderStep({
      errors: {
        description: 'Invalid description.',
      },
    })

    expect(getDescriptionInput())
      .toHaveAccessibleDescription(
        expect.stringContaining(
          'Invalid description.',
        ),
      )

    await waitForDatasets()
  })

  it('passes dataset validation errors to the picker', async () => {
    renderStep({
      errors: {
        dataset_id: 'Select a dataset.',
      },
    })

    await waitForDatasets()

    const picker = screen.getByRole('region', {
      name: 'Dataset',
    })

    expect(
      within(picker).getByRole('alert'),
    ).toHaveTextContent('Select a dataset.')
  })

  it('associates the dataset error with its radio group', async () => {
    renderStep({
      errors: {
        dataset_id: 'Select a dataset.',
      },
    })

    await waitForDatasets()

    expect(
      screen.getByRole('group', {
        name: 'Available datasets',
      }),
    ).toHaveAccessibleDescription(
      'Select a dataset.',
    )
  })

  it('renders multiple field errors simultaneously', async () => {
    renderStep({
      errors: {
        name: 'Invalid name.',
        description: 'Invalid description.',
        dataset_id: 'Select a dataset.',
      },
    })

    await waitForDatasets()

    expect(
      screen.getAllByRole('alert'),
    ).toHaveLength(3)
  })

  it('does not display validation errors by default', async () => {
    renderStep()

    await waitForDatasets()

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)
  })

  it('removes validation feedback when errors are cleared', async () => {
    const { props, rerender } = renderStep({
      errors: {
        name: 'Invalid name.',
        description: 'Invalid description.',
        dataset_id: 'Select a dataset.',
      },
    })

    await waitForDatasets()

    rerender(
      <ExperimentDetailsStep
        {...props}
        errors={{}}
      />,
    )

    expect(
      screen.queryAllByRole('alert'),
    ).toHaveLength(0)

    expect(getNameInput())
      .not.toHaveAttribute('aria-invalid', 'true')

    expect(getDescriptionInput())
      .not.toHaveAttribute('aria-invalid', 'true')
  })
})


// ==========================================================
// Edit mode
// ==========================================================

describe('ExperimentDetailsStep edit mode', () => {
  function renderEditStep(overrides = {}) {
    return renderStep({
      isEditMode: true,
      form: makeForm({
        dataset_id: DATASET_ID,
        name: 'Saved experiment',
        description: 'Saved description',
      }),
      dataset: FIRST_DATASET,
      ...overrides,
    })
  }

  it('renders the existing experiment identity', () => {
    renderEditStep()

    expect(getNameInput()).toHaveValue(
      'Saved experiment',
    )

    expect(getDescriptionInput()).toHaveValue(
      'Saved description',
    )
  })

  it('renders the associated dataset', () => {
    renderEditStep()

    expect(
      screen.getByText('Associated dataset'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()
  })

  it('locks the dataset association', () => {
    renderEditStep()

    expect(
      screen.getByText(
        /dataset association cannot be changed/i,
      ),
    ).toBeInTheDocument()
  })

  it('does not retrieve the dataset collection', () => {
    renderEditStep()

    expect(listDatasets)
      .not.toHaveBeenCalled()
  })

  it('does not render selectable datasets', () => {
    renderEditStep()

    expect(
      screen.queryAllByRole('radio'),
    ).toHaveLength(0)
  })

  it('allows editing the experiment name', () => {
    const { props } = renderEditStep()

    expect(getNameInput()).toBeEnabled()

    fireEvent.change(getNameInput(), {
      target: {
        value: 'Updated experiment',
      },
    })

    expect(props.onNameChange)
      .toHaveBeenCalledWith(
        'Updated experiment',
      )
  })

  it('allows editing the description', () => {
    const { props } = renderEditStep()

    expect(getDescriptionInput()).toBeEnabled()

    fireEvent.change(getDescriptionInput(), {
      target: {
        value: 'Updated description',
      },
    })

    expect(props.onDescriptionChange)
      .toHaveBeenCalledWith(
        'Updated description',
      )
  })

  it('renders the edit mode information', () => {
    renderEditStep()

    expect(
      screen.getByText(
        'Editing an existing experiment',
      ),
    ).toBeInTheDocument()
  })

  it('explains that previous training runs retain their configurations', () => {
    renderEditStep()

    expect(
      screen.getByText(
        /previously recorded training runs retain their original configurations/i,
      ),
    ).toBeInTheDocument()
  })

  it('does not render edit mode information in create mode', async () => {
    renderStep()

    await waitForDatasets()

    expect(
      screen.queryByText(
        'Editing an existing experiment',
      ),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Dataset metadata
// ==========================================================

describe('ExperimentDetailsStep dataset metadata', () => {
  function renderMetadataStep(overrides = {}) {
    return renderStep({
      isEditMode: true,
      form: makeForm({
        dataset_id: DATASET_ID,
      }),
      ...overrides,
    })
  }

  it('passes the metadata loading state to the picker', () => {
    renderMetadataStep({
      datasetLoading: true,
    })

    expect(
      screen.getByText(
        'Loading selected dataset metadata...',
      ),
    ).toBeInTheDocument()
  })

  it('passes metadata errors to the picker', () => {
    renderMetadataStep({
      datasetError: 'Unable to retrieve dataset.',
    })

    expect(
      screen.getByText(
        'Dataset metadata unavailable',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Unable to retrieve dataset.',
      ),
    ).toBeInTheDocument()
  })

  it('forwards the metadata retry callback', () => {
    const { props } = renderMetadataStep({
      datasetError: 'Unable to retrieve dataset.',
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    )

    expect(props.onRetryDataset)
      .toHaveBeenCalledTimes(1)
  })

  it('renders the dataset identifier without metadata', () => {
    renderMetadataStep()

    expect(
      screen.getByText(
        `Dataset ID: ${DATASET_ID}`,
      ),
    ).toBeInTheDocument()
  })

  it('does not render metadata belonging to another dataset', () => {
    renderMetadataStep({
      dataset: SECOND_DATASET,
    })

    expect(
      screen.queryByText('Employee attrition'),
    ).not.toBeInTheDocument()
  })

  it('updates the picker when metadata becomes available', () => {
    const { props, rerender } =
      renderMetadataStep({
        datasetLoading: true,
      })

    rerender(
      <ExperimentDetailsStep
        {...props}
        dataset={FIRST_DATASET}
        datasetLoading={false}
      />,
    )

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText(
        'Loading selected dataset metadata...',
      ),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Disabled state
// ==========================================================

describe('ExperimentDetailsStep disabled state', () => {
  it('disables the experiment name input', async () => {
    renderStep({
      disabled: true,
    })

    expect(getNameInput()).toBeDisabled()

    await waitForDatasets()
  })

  it('disables the description input', async () => {
    renderStep({
      disabled: true,
    })

    expect(
      getDescriptionInput(),
    ).toBeDisabled()

    await waitForDatasets()
  })

  it('disables dataset selection', async () => {
    renderStep({
      disabled: true,
    })

    await waitForDatasets()

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled()
    }
  })

  it('disables dataset collection refresh', async () => {
    renderStep({
      disabled: true,
    })

    await waitForDatasets()

    expect(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    ).toBeDisabled()
  })

  it('disables metadata retry', () => {
    renderStep({
      disabled: true,
      isEditMode: true,
      form: makeForm({
        dataset_id: DATASET_ID,
      }),
      datasetError: 'Metadata unavailable.',
    })

    expect(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    ).toBeDisabled()
  })

  it('restores editable controls when re-enabled', async () => {
    const { props, rerender } = renderStep({
      disabled: true,
    })

    await waitForDatasets()

    rerender(
      <ExperimentDetailsStep
        {...props}
        disabled={false}
      />,
    )

    expect(getNameInput()).toBeEnabled()

    expect(getDescriptionInput()).toBeEnabled()

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeEnabled()
    }
  })

  it('disables identity fields during edit submission', () => {
    renderStep({
      isEditMode: true,
      disabled: true,
      form: makeForm({
        dataset_id: DATASET_ID,
      }),
      dataset: FIRST_DATASET,
    })

    expect(getNameInput()).toBeDisabled()

    expect(getDescriptionInput()).toBeDisabled()
  })
})
