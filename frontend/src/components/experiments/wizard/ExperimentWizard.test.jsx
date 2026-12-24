
import {
  beforeEach,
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
  waitFor,
} from '@testing-library/react'

import {
  MemoryRouter,
} from 'react-router-dom'

import {
  ExperimentWizard,
} from './ExperimentWizard'

import {
  getDataset,
  listDatasets,
} from '../../../api/datasets'

import {
  makeDataset,
  makeDatasetList,
  makeApiError,
  createDeferred,
  mockNativeDialogs,
} from '../../../test/datasetFixtures'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'


vi.mock('../../../api/datasets', async (importOriginal) => {
  const actual = await importOriginal()

  return {
    ...actual,
    getDataset: vi.fn(),
    listDatasets: vi.fn(),
  }
})


mockNativeDialogs()


const DATASET = makeDataset()

const SECOND_DATASET = makeDataset({
  id: '123e4567-e89b-12d3-a456-426614174099',
  name: 'loan_applications',
  original_filename: 'loan_applications.csv',
  column_count: 3,
  column_names: [
    'income',
    'loan_amount',
    'approved',
  ],
  column_types: {
    income: 'float64',
    loan_amount: 'float64',
    approved: 'object',
  },
})


beforeEach(() => {
  vi.resetAllMocks()

  listDatasets.mockResolvedValue(
    makeDatasetList([
      DATASET,
      SECOND_DATASET,
    ]),
  )

  getDataset.mockImplementation(
    async (datasetId) => {
      if (datasetId === DATASET.id) {
        return DATASET
      }

      if (datasetId === SECOND_DATASET.id) {
        return SECOND_DATASET
      }

      throw makeApiError(
        404,
        'Dataset not found.',
      )
    },
  )
})


function renderWizard(overrides = {}) {
  const props = {
    onSubmit: vi.fn().mockResolvedValue(undefined),
    onCancel: vi.fn(),
    ...overrides,
  }

  const result = render(
    <MemoryRouter>
      <ExperimentWizard {...props} />
    </MemoryRouter>,
  )

  return {
    ...result,
    props,
  }
}


function clickButton(name) {
  fireEvent.click(
    screen.getByRole('button', {
      name,
      exact: true,
    }),
  )
}


async function selectDataset(dataset = DATASET) {
  const radio = await screen.findByRole(
    'radio',
    {
      name: new RegExp(dataset.name, 'i'),
    },
  )

  fireEvent.click(radio)

  await waitFor(() => {
    expect(getDataset).toHaveBeenCalledWith(
      dataset.id,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )
  })

  await waitFor(() => {
    expect(
      screen.queryByText(
        'Loading selected dataset metadata...',
      ),
    ).not.toBeInTheDocument()
  })
}


async function completeDetails() {
  fireEvent.change(
    screen.getByRole('textbox', {
      name: 'Experiment name',
    }),
    {
      target: {
        value: 'Customer churn experiment',
      },
    },
  )

  await selectDataset()
}


async function openFeatures() {
  await completeDetails()

  clickButton('Continue')

  return screen.findByRole('combobox', {
    name: 'Target column',
  })
}


async function openReview() {
  const targetSelect = await openFeatures()

  fireEvent.change(targetSelect, {
    target: {
      value: 'churn',
    },
  })

  for (let index = 0; index < 4; index += 1) {
    clickButton('Continue')
  }

  await screen.findByRole('button', {
    name: 'Create experiment',
    exact: true,
  })
}


// ============================================================
// Complete experiment workflow
// ============================================================

describe('ExperimentWizard integration', () => {
  it('does not retrieve metadata before selecting a dataset', async () => {
    renderWizard()

    await screen.findByRole('radio', {
      name: new RegExp(DATASET.name, 'i'),
    })

    expect(getDataset).not.toHaveBeenCalled()
  })

  it('blocks navigation when required details are missing', () => {
    renderWizard()

    clickButton('Continue')

    expect(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Back',
        exact: true,
      }),
    ).toBeDisabled()
  })

  it('retrieves dataset metadata and exposes its target columns', async () => {
    renderWizard()

    const targetSelect = await openFeatures()

    expect(targetSelect).toBeInTheDocument()

    expect(
      screen.getByRole('option', {
        name: 'churn — object',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('option', {
        name: 'age — int64',
      }),
    ).toBeInTheDocument()
  })

  it('completes the six-step workflow and submits a valid creation payload', async () => {
    const { props } = renderWizard()

    await openReview()

    clickButton('Create experiment')

    await waitFor(() => {
      expect(
        props.onSubmit,
      ).toHaveBeenCalledTimes(1)
    })

    expect(
      props.onSubmit,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        dataset_id: DATASET.id,
        name: 'Customer churn experiment',
        description: null,

        configuration: expect.objectContaining({
          data_preparation: expect.objectContaining({
            feature_selection: {
              target_column: 'churn',
              excluded_columns: [],
            },
          }),

          training: expect.objectContaining({
            selection_metric: 'f1_macro',

            cross_validation: {
              n_splits: 5,
              random_state: 42,
            },
          }),
        }),
      }),
    )
  })

  it('preserves the selected target when navigating backward and forward', async () => {
    renderWizard()

    const targetSelect = await openFeatures()

    fireEvent.change(targetSelect, {
      target: {
        value: 'churn',
      },
    })

    clickButton('Continue')
    clickButton('Back')

    expect(
      screen.getByRole('combobox', {
        name: 'Target column',
      }),
    ).toHaveValue('churn')
  })

  it('blocks review navigation when the target is missing', async () => {
    const { props } = renderWizard()

    await openFeatures()

    clickButton('Step 6: Review and save')

    expect(
      screen.getByRole('combobox', {
        name: 'Target column',
      }),
    ).toBeInTheDocument()

    expect(
      props.onSubmit,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Dataset synchronization
// ============================================================

describe('ExperimentWizard dataset synchronization', () => {
  it('clears previous feature selection when changing datasets', async () => {
    renderWizard()

    const targetSelect = await openFeatures()

    fireEvent.change(targetSelect, {
      target: {
        value: 'churn',
      },
    })

    clickButton('Back')

    await selectDataset(SECOND_DATASET)

    clickButton('Continue')

    const nextTargetSelect =
      await screen.findByRole('combobox', {
        name: 'Target column',
      })

    expect(nextTargetSelect).toHaveValue('')

    expect(
      screen.getByRole('option', {
        name: 'approved — object',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('option', {
        name: 'churn — object',
      }),
    ).not.toBeInTheDocument()
  })

  it('cancels obsolete metadata requests when switching datasets', async () => {
    const pending = createDeferred()

    getDataset.mockImplementation(
      (datasetId) => {
        if (datasetId === DATASET.id) {
          return pending.promise
        }

        return Promise.resolve(
          SECOND_DATASET,
        )
      },
    )

    renderWizard()

    const firstRadio =
      await screen.findByRole('radio', {
        name: new RegExp(DATASET.name, 'i'),
      })

    fireEvent.click(firstRadio)

    await waitFor(() => {
      expect(getDataset).toHaveBeenCalled()
    })

    const firstSignal =
      getDataset.mock.calls[0][1].signal

    await selectDataset(SECOND_DATASET)

    expect(firstSignal.aborted).toBe(true)

    await act(async () => {
      pending.resolve(DATASET)

      await pending.promise
    })

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
      {
        target: {
          value: 'Loan approval experiment',
        },
      },
    )

    clickButton('Continue')

    expect(
      await screen.findByRole('option', {
        name: 'approved — object',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('option', {
        name: 'churn — object',
      }),
    ).not.toBeInTheDocument()
  })

  it('recovers from a metadata request failure through retry', async () => {
    getDataset.mockRejectedValueOnce(
      makeApiError(
        503,
        'Dataset service unavailable.',
      ),
    )

    renderWizard()

    await completeDetails()

    expect(
      await screen.findByText(
        'Dataset metadata unavailable',
      ),
    ).toBeInTheDocument()

    clickButton('Retry dataset metadata')

    await waitFor(() => {
      expect(getDataset).toHaveBeenCalledTimes(2)
    })

    await waitFor(() => {
      expect(
        screen.queryByText(
          'Loading selected dataset metadata...',
        ),
      ).not.toBeInTheDocument()

      expect(
        screen.queryByText(
          'Dataset metadata unavailable',
        ),
      ).not.toBeInTheDocument()
    })

    clickButton('Continue')

    expect(
      await screen.findByRole('combobox', {
        name: 'Target column',
      }),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Existing experiment editing
// ============================================================

describe('ExperimentWizard edit workflow', () => {
  it('loads an existing experiment and submits an update without dataset_id', async () => {
    const experiment = makeExperiment()

    const { props } = renderWizard({
      initialExperiment: experiment,
    })

    expect(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue(experiment.name)

    await waitFor(() => {
      expect(getDataset).toHaveBeenCalledWith(
        experiment.dataset_id,
        expect.any(Object),
      )
    })

    await waitFor(() => {
      expect(
        screen.queryByText(
          'Loading selected dataset metadata...',
        ),
      ).not.toBeInTheDocument()
    })

    expect(
      listDatasets,
    ).not.toHaveBeenCalled()

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
      {
        target: {
          value: 'Updated churn experiment',
        },
      },
    )

    clickButton('Step 6: Review and save')

    clickButton('Save changes')

    await waitFor(() => {
      expect(
        props.onSubmit,
      ).toHaveBeenCalledTimes(1)
    })

    const payload =
      props.onSubmit.mock.calls[0][0]

    expect(payload).toEqual({
      name: 'Updated churn experiment',
      description: experiment.description,
      configuration: experiment.configuration,
    })

    expect(payload).not.toHaveProperty(
      'dataset_id',
    )
  })
})


// ============================================================
// Submission protection and error recovery
// ============================================================

describe('ExperimentWizard submission', () => {
  it('prevents additional submissions while a request is pending', async () => {
    const pending = createDeferred()

    const onSubmit = vi.fn(
      () => pending.promise,
    )

    renderWizard({
      onSubmit,
    })

    await openReview()

    const submitButton = screen.getByRole(
      'button',
      {
        name: 'Create experiment',
        exact: true,
      },
    )

    act(() => {
      submitButton.click()
      submitButton.click()
    })

    expect(onSubmit).toHaveBeenCalledTimes(1)

    expect(
      screen.getByRole('button', {
        name: 'Creating experiment...',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Cancel',
        exact: true,
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Back',
        exact: true,
      }),
    ).toBeDisabled()

    await act(async () => {
      pending.resolve()

      await pending.promise
    })
  })

  it('preserves configuration after a rejected submission', async () => {
    const onSubmit = vi.fn()

    onSubmit.mockRejectedValueOnce(
      makeApiError(
        400,
        'Invalid experiment configuration.',
      ),
    )

    onSubmit.mockResolvedValueOnce(
      undefined,
    )

    renderWizard({
      onSubmit,
    })

    await openReview()

    clickButton('Create experiment')

    expect(
      await screen.findByText(
        'Invalid experiment configuration.',
      ),
    ).toBeInTheDocument()

    const originalPayload =
      structuredClone(
        onSubmit.mock.calls[0][0],
      )

    clickButton('Create experiment')

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(2)
    })

    expect(
      onSubmit.mock.calls[1][0],
    ).toEqual(originalPayload)

    expect(
      screen.queryByText(
        'Invalid experiment configuration.',
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Explicit cancellation
// ============================================================

describe('ExperimentWizard cancellation', () => {
  it('allows cancellation of an unchanged form', () => {
    const { props } = renderWizard()

    clickButton('Cancel')

    expect(
      props.onCancel,
    ).toHaveBeenCalledTimes(1)
  })

  it('preserves unsaved changes when the user chooses to keep editing', () => {
    const { props } = renderWizard()

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
      {
        target: {
          value: 'Unsaved experiment',
        },
      },
    )

    clickButton('Cancel')

    expect(
      screen.getByText(
        'Discard unsaved changes?',
      ),
    ).toBeInTheDocument()

    clickButton('Keep editing')

    expect(
      props.onCancel,
    ).not.toHaveBeenCalled()

    expect(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue('Unsaved experiment')
  })

  it('delegates cancellation after confirming discard', () => {
    const { props } = renderWizard()

    fireEvent.change(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
      {
        target: {
          value: 'Unsaved experiment',
        },
      },
    )

    clickButton('Cancel')

    expect(
      props.onCancel,
    ).not.toHaveBeenCalled()

    clickButton('Discard changes')

    expect(
      props.onCancel,
    ).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Optimization configuration workflow
// ============================================================

describe('ExperimentWizard optimization workflow', () => {
  it('preserves optimization settings across navigation and submission', async () => {
    const { props } = renderWizard()

    const targetSelect = await openFeatures()

    fireEvent.change(targetSelect, {
      target: {
        value: 'churn',
      },
    })

    // Feature selection -> Data preparation.
    clickButton('Continue')

    // Data preparation -> Model configuration.
    clickButton('Continue')

    const checkboxName =
      'Enable automatic hyperparameter optimization'

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: checkboxName,
      }),
    )

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Trials per algorithm',
      }),
      {
        target: { value: '12' },
      },
    )

    fireEvent.change(
      screen.getByRole('spinbutton', {
        name: 'Search timeout (seconds)',
      }),
      {
        target: { value: '90' },
      },
    )

    // Model configuration -> Evaluation.
    clickButton('Continue')

    // Return to model configuration.
    clickButton('Back')

    expect(
      screen.getByRole('checkbox', {
        name: checkboxName,
      }),
    ).toBeChecked()

    expect(
      screen.getByRole('spinbutton', {
        name: 'Trials per algorithm',
      }),
    ).toHaveValue(12)

    expect(
      screen.getByRole('spinbutton', {
        name: 'Search timeout (seconds)',
      }),
    ).toHaveValue(90)

    // Model configuration -> Evaluation -> Review.
    clickButton('Continue')
    clickButton('Continue')

    clickButton('Create experiment')

    await waitFor(() => {
      expect(props.onSubmit)
        .toHaveBeenCalledTimes(1)
    })

    const payload =
      props.onSubmit.mock.calls[0][0]

    expect(
      payload.configuration.training.optimization,
    ).toEqual({
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    })

    expect(
      payload.configuration.data_preparation
        .feature_selection.target_column,
    ).toBe('churn')
  })
})
