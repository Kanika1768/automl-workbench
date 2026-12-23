
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

import {
  MemoryRouter,
  Route,
  Routes,
  useParams,
} from 'react-router-dom'

import {
  CreateExperimentPage,
} from './CreateExperimentPage'

import {
  EditExperimentPage,
} from './EditExperimentPage'

import {
  getDataset,
  listDatasets,
} from '../api/datasets'

import {
  createExperiment,
  getExperiment,
  updateExperiment,
} from '../api/experiments'

import {
  DATASET_ID,
  makeDataset,
  makeDatasetList,
  makeApiError,
  mockNativeDialogs,
} from '../test/datasetFixtures'

import {
  EXPERIMENT_ID,
  makeExperiment,
} from '../test/experimentFixtures'


vi.mock('../api/datasets', async (importOriginal) => ({
  ...await importOriginal(),

  getDataset: vi.fn(),
  listDatasets: vi.fn(),
}))


vi.mock('../api/experiments', async (importOriginal) => ({
  ...await importOriginal(),

  createExperiment: vi.fn(),
  getExperiment: vi.fn(),
  updateExperiment: vi.fn(),
}))


mockNativeDialogs()


const CREATE_PATH = '/experiments/new'

const EDIT_PATH =
  `/experiments/${EXPERIMENT_ID}/edit`

const EXPERIMENT_NAME =
  'Customer churn experiment'

const UPDATED_NAME =
  'Updated churn experiment'


beforeEach(() => {
  getDataset.mockReset()
  listDatasets.mockReset()
  createExperiment.mockReset()
  getExperiment.mockReset()
  updateExperiment.mockReset()

  getDataset.mockResolvedValue(
    makeDataset(),
  )

  listDatasets.mockResolvedValue(
    makeDatasetList(),
  )

  getExperiment.mockResolvedValue(
    makeExperiment(),
  )

  createExperiment.mockResolvedValue(
    makeExperiment({
      name: EXPERIMENT_NAME,
    }),
  )

  updateExperiment.mockResolvedValue(
    makeExperiment({
      name: UPDATED_NAME,
    }),
  )
})


// ============================================================
// Integration test helpers
// ============================================================

function SavedExperimentDestination() {
  const { experimentId } = useParams()

  return (
    <h1>
      Saved experiment: {experimentId}
    </h1>
  )
}


function renderPage(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/experiments"
          element={
            <h1>Saved experiments</h1>
          }
        />

        <Route
          path="/experiments/new"
          element={<CreateExperimentPage />}
        />

        <Route
          path="/experiments/:experimentId/edit"
          element={<EditExperimentPage />}
        />

        <Route
          path="/experiments/:experimentId"
          element={
            <SavedExperimentDestination />
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}


function clickButton(name) {
  fireEvent.click(
    screen.getByRole('button', {
      name,
      exact: true,
    }),
  )
}


async function openCreateReview() {
  renderPage(CREATE_PATH)

  fireEvent.change(
    await screen.findByRole('textbox', {
      name: 'Experiment name',
    }),
    {
      target: {
        value: EXPERIMENT_NAME,
      },
    },
  )

  fireEvent.click(
    await screen.findByRole('radio', {
      name: /customer_churn/i,
    }),
  )

  await waitFor(() => {
    expect(getDataset).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      screen.queryByText(
        'Loading selected dataset metadata...',
      ),
    ).not.toBeInTheDocument()
  })

  clickButton('Continue')

  fireEvent.change(
    await screen.findByRole('combobox', {
      name: 'Target column',
    }),
    {
      target: {
        value: 'churn',
      },
    },
  )

  for (let index = 0; index < 4; index += 1) {
    clickButton('Continue')
  }

  await screen.findByRole('button', {
    name: 'Create experiment',
    exact: true,
  })
}


async function openEditReview() {
  renderPage(EDIT_PATH)

  fireEvent.change(
    await screen.findByRole('textbox', {
      name: 'Experiment name',
    }),
    {
      target: {
        value: UPDATED_NAME,
      },
    },
  )

  await waitFor(() => {
    expect(getDataset).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      screen.queryByText(
        'Loading selected dataset metadata...',
      ),
    ).not.toBeInTheDocument()
  })

  clickButton('Step 6: Review and save')

  await screen.findByRole('button', {
    name: 'Save changes',
    exact: true,
  })
}


async function expectSavedDestination() {
  expect(
    await screen.findByRole('heading', {
      name: `Saved experiment: ${EXPERIMENT_ID}`,
    }),
  ).toBeInTheDocument()
}


// ============================================================
// Experiment creation
// ============================================================

describe('Experiment creation persistence', () => {
  it('submits the validated configuration and opens the saved experiment', async () => {
    await openCreateReview()

    clickButton('Create experiment')

    await expectSavedDestination()

    expect(
      createExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      createExperiment,
    ).toHaveBeenCalledWith(
      {
        dataset_id: DATASET_ID,
        name: EXPERIMENT_NAME,
        description: null,
        configuration:
          makeExperiment().configuration,
      },
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('preserves the configuration after a rejected creation and allows retry', async () => {
    createExperiment.mockRejectedValueOnce(
      makeApiError(
        400,
        'Invalid experiment configuration.',
      ),
    )

    await openCreateReview()

    clickButton('Create experiment')

    expect(
      await screen.findByText(
        'Invalid experiment configuration.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Create experiment',
      }),
    ).toBeEnabled()

    const originalPayload =
      createExperiment.mock.calls[0][0]

    clickButton('Create experiment')

    await expectSavedDestination()

    expect(
      createExperiment,
    ).toHaveBeenCalledTimes(2)

    expect(
      createExperiment.mock.calls[1][0],
    ).toEqual(originalPayload)
  })


  it('blocks further creation after an uncertain server failure', async () => {
    createExperiment.mockRejectedValueOnce(
      makeApiError(
        503,
        'Service unavailable.',
      ),
    )

    await openCreateReview()

    clickButton('Create experiment')

    expect(
      await screen.findByText(
        'Experiment creation unconfirmed',
      ),
    ).toBeInTheDocument()

    const submitButton =
      screen.getByRole('button', {
        name: 'Create experiment',
      })

    expect(submitButton).toBeDisabled()

    fireEvent.click(submitButton)

    expect(
      createExperiment,
    ).toHaveBeenCalledTimes(1)

    clickButton('Check saved experiments')

    expect(
      await screen.findByRole('heading', {
        name: 'Saved experiments',
      }),
    ).toBeInTheDocument()
  })


  it('blocks further creation after an invalid success response', async () => {
    createExperiment.mockResolvedValueOnce({
      id: 'invalid-id',
    })

    await openCreateReview()

    clickButton('Create experiment')

    expect(
      await screen.findByText(
        'Experiment creation unconfirmed',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Create experiment',
      }),
    ).toBeDisabled()

    expect(
      createExperiment,
    ).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment editing
// ============================================================

describe('Experiment update persistence', () => {
  it('submits an update without changing the associated dataset', async () => {
    await openEditReview()

    clickButton('Save changes')

    await expectSavedDestination()

    expect(
      updateExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      updateExperiment,
    ).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        name: UPDATED_NAME,
        description:
          makeExperiment().description,
        configuration:
          makeExperiment().configuration,
      },
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      updateExperiment.mock.calls[0][1],
    ).not.toHaveProperty('dataset_id')

    expect(
      createExperiment,
    ).not.toHaveBeenCalled()
  })


  it('preserves the edited configuration after a rejected update', async () => {
    updateExperiment.mockRejectedValueOnce(
      makeApiError(
        400,
        'Invalid experiment configuration.',
      ),
    )

    await openEditReview()

    clickButton('Save changes')

    expect(
      await screen.findByText(
        'Invalid experiment configuration.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Save changes',
      }),
    ).toBeEnabled()

    const originalPayload =
      updateExperiment.mock.calls[0][1]

    clickButton('Save changes')

    await expectSavedDestination()

    expect(
      updateExperiment,
    ).toHaveBeenCalledTimes(2)

    expect(
      updateExperiment.mock.calls[1][1],
    ).toEqual(originalPayload)
  })


  it('blocks further updates after an uncertain server failure', async () => {
    updateExperiment.mockRejectedValueOnce(
      makeApiError(
        503,
        'Service unavailable.',
      ),
    )

    await openEditReview()

    clickButton('Save changes')

    expect(
      await screen.findByText(
        'Experiment update unconfirmed',
      ),
    ).toBeInTheDocument()

    const submitButton =
      screen.getByRole('button', {
        name: 'Save changes',
      })

    expect(submitButton).toBeDisabled()

    fireEvent.click(submitButton)

    expect(
      updateExperiment,
    ).toHaveBeenCalledTimes(1)

    clickButton('Check saved experiment')

    await expectSavedDestination()
  })


  it('blocks further updates when the response contains an unexpected identifier', async () => {
    updateExperiment.mockResolvedValueOnce(
      makeExperiment({
        id: '123e4567-e89b-12d3-a456-426614174099',
      }),
    )

    await openEditReview()

    clickButton('Save changes')

    expect(
      await screen.findByText(
        'Experiment update unconfirmed',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Save changes',
      }),
    ).toBeDisabled()

    expect(
      updateExperiment,
    ).toHaveBeenCalledTimes(1)
  })
})
