import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'

import { ModelsPage } from './ModelsPage'

import {
  listRegisteredModels,
  downloadRegisteredModel,
  deleteRegisteredModel,
} from '../api/registeredModels'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  saveModelArtifact,
} from '../lib/modelDownload'

import {
  createDeferred,
  makeApiError,
  mockNativeDialogs,
} from '../test/datasetFixtures'


// ============================================================
// API and browser download mocking
// ============================================================

vi.mock('../api/registeredModels', () => ({
  DEFAULT_REGISTERED_MODEL_PAGE_SIZE: 20,

  MAX_REGISTERED_MODEL_PAGE_SIZE: 100,

  MAX_REGISTERED_MODEL_OFFSET: 2_147_483_647,

  listRegisteredModels: vi.fn(),

  downloadRegisteredModel: vi.fn(),

  deleteRegisteredModel: vi.fn(),
}))


vi.mock(
  '../lib/modelDownload',
  async (importOriginal) => ({
    ...await importOriginal(),

    saveModelArtifact: vi.fn(),
  }),
)


beforeEach(() => {
  vi.resetAllMocks()
})


mockNativeDialogs()


// ============================================================
// Registered model fixtures
// ============================================================

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const SECOND_MODEL_ID =
  '22222222-2222-4222-8222-222222222222'

const EXPERIMENT_ID =
  '33333333-3333-4333-8333-333333333333'

const TRAINING_RUN_ID =
  '44444444-4444-4444-8444-444444444444'

const ARTIFACT_FILENAME =
  'random_forest_v1_11111111111141118111111111111111.joblib'


function makeModel(overrides = {}) {
  return {
    id: MODEL_ID,

    experiment_id: EXPERIMENT_ID,

    training_run_id: TRAINING_RUN_ID,

    model_name: 'random_forest',

    version: 1,

    best_cv_score: 0.942,

    selection_metric: 'f1_macro',

    artifact_size_bytes: 2048,

    serialization_format: 'joblib',

    class_labels: [0, 1],

    created_at: '2026-12-24T10:00:00Z',

    ...overrides,
  }
}


function makeModelList(
  models = [],
  overrides = {},
) {
  return {
    models,

    total: models.length,

    limit: 20,

    offset: 0,

    ...overrides,
  }
}


// ============================================================
// Rendering and interaction helpers
// ============================================================

function LocationProbe() {
  const location = useLocation()

  return (
    <div data-testid="current-location">
      {location.pathname}
    </div>
  )
}


function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/models']}>

      <LocationProbe />

      <Routes>
        <Route
          path="/models"
          element={<ModelsPage />}
        />

        <Route
          path="*"
          element={<div>Destination page</div>}
        />
      </Routes>

    </MemoryRouter>,
  )
}


async function renderLoadedPage(
  models = [makeModel()],
  overrides = {},
) {
  listRegisteredModels.mockResolvedValueOnce(
    makeModelList(models, overrides),
  )

  const rendered = renderPage()

  await screen.findByText(
    'Total registered models',
  )

  return rendered
}


function getDownloadButton() {
  return screen.getByRole('button', {
    name: 'Download Random Forest v1',
  })
}


async function openDeleteDialog(user) {
  await user.click(
    screen.getByRole('button', {
      name: 'Delete Random Forest v1',
    }),
  )

  return screen.getByRole('dialog', {
    name: 'Delete registered model?',
  })
}


function getConfirmButton() {
  return within(
    screen.getByRole('dialog', {
      name: 'Delete registered model?',
    }),
  ).getByRole('button', {
    name: 'Delete model',
  })
}


// ============================================================
// Registry rendering and navigation
// ============================================================

describe('Model Registry rendering', () => {
  it('displays a loading state while retrieving models', () => {
    listRegisteredModels.mockReturnValue(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByText(
        'Loading registered models...',
      ),
    ).toBeInTheDocument()
  })


  it('renders registered model metadata and selection metrics', async () => {
    await renderLoadedPage()

    const table = screen.getByRole('table', {
      name: 'Registered machine learning models',
    })

    const scope = within(table)

    expect(
      scope.getByText('Random Forest'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('v1'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('94.20%'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('Macro F1'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('2.00 KiB'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('joblib'),
    ).toBeInTheDocument()

    expect(
      scope.getByText('Experiment 33333333'),
    ).toBeInTheDocument()
  })


  it('provides an experiment navigation action for an empty registry', async () => {
    const user = userEvent.setup()

    await renderLoadedPage([])

    expect(
      screen.getByText(
        'No registered models yet',
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: 'Go to experiments',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent('/experiments')
  })


  it('navigates to the selected registered model', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'View Random Forest v1',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(`/models/${MODEL_ID}`)
  })


  it('refreshes the registry on request', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList([
        makeModel({
          version: 2,
        }),
      ]),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      await screen.findByRole('button', {
        name: 'View Random Forest v2',
      }),
    ).toBeInTheDocument()
  })


  it('recovers from a registry loading failure', async () => {
    const user = userEvent.setup()

    listRegisteredModels
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(
        makeModelList([makeModel()]),
      )

    renderPage()

    expect(
      await screen.findByText(
        'Unable to load registered models',
        {
          selector: 'h3, h2',
        },
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: /retry|try again/i,
      }),
    )

    expect(
      await screen.findByRole('button', {
        name: 'View Random Forest v1',
      }),
    ).toBeInTheDocument()
  })


  it('navigates between registry pages', async () => {
    const user = userEvent.setup()

    await renderLoadedPage(
      [makeModel()],
      {
        total: 21,
      },
    )

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList(
        [
          makeModel({
            id: SECOND_MODEL_ID,
            model_name: 'decision_tree',
            version: 2,
          }),
        ],
        {
          total: 21,
          offset: 20,
        },
      ),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Next model page',
      }),
    )

    expect(
      await screen.findByRole('button', {
        name: 'View Decision Tree v2',
      }),
    ).toBeInTheDocument()

    expect(
      listRegisteredModels,
    ).toHaveBeenLastCalledWith(
      expect.objectContaining({
        limit: 20,
        offset: 20,
        signal: expect.any(AbortSignal),
      }),
    )

    expect(
      screen.getByText('Page 2 of 2'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Next model page',
      }),
    ).toBeDisabled()
  })
})


// ============================================================
// Registered model artifact downloads
// ============================================================

describe('Registered model downloads', () => {
  it('downloads the selected artifact using its backend filename', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const blob = new Blob(
      ['trained-pipeline'],
      {
        type: 'application/octet-stream',
      },
    )

    downloadRegisteredModel.mockResolvedValueOnce({
      blob,

      contentDisposition:
        `attachment; filename="${ARTIFACT_FILENAME}"`,
    })

    await user.click(getDownloadButton())

    await waitFor(() => {
      expect(
        saveModelArtifact,
      ).toHaveBeenCalledExactlyOnceWith(
        blob,
        ARTIFACT_FILENAME,
      )
    })

    expect(
      downloadRegisteredModel,
    ).toHaveBeenCalledExactlyOnceWith(
      MODEL_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      await screen.findByText(
        'Download started for Random Forest v1.',
      ),
    ).toBeInTheDocument()
  })


  it('reports unavailable artifacts without saving a file', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    downloadRegisteredModel.mockRejectedValueOnce(
      makeApiError(503),
    )

    await user.click(getDownloadButton())

    expect(
      await screen.findByText(
        'The model artifact is currently unavailable or could not be verified.',
      ),
    ).toBeInTheDocument()

    expect(
      saveModelArtifact,
    ).not.toHaveBeenCalled()
  })


  it('disables conflicting operations during a download', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const deferred = createDeferred()

    downloadRegisteredModel.mockReturnValueOnce(
      deferred.promise,
    )

    await user.click(getDownloadButton())

    expect(
      getDownloadButton(),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Delete Random Forest v1',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'View Random Forest v1',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    ).toBeDisabled()

    await act(async () => {
      deferred.resolve({
        blob: new Blob(['artifact']),
        contentDisposition: null,
      })
    })

    expect(
      getDownloadButton(),
    ).toBeEnabled()
  })


  it('cancels an active download when the page unmounts', async () => {
    const user = userEvent.setup()

    const { unmount } =
      await renderLoadedPage()

    const deferred = createDeferred()

    downloadRegisteredModel.mockReturnValueOnce(
      deferred.promise,
    )

    await user.click(getDownloadButton())

    const signal =
      downloadRegisteredModel.mock.calls[0][1]
        .signal

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      deferred.resolve({
        blob: new Blob(['artifact']),
        contentDisposition: null,
      })
    })

    expect(
      saveModelArtifact,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Registered model deletion
// ============================================================

describe('Registered model deletion', () => {
  it('requires confirmation before deleting a model', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const dialog =
      await openDeleteDialog(user)

    expect(
      within(dialog).getByText(
        /associated training history will be preserved/i,
      ),
    ).toBeInTheDocument()

    expect(
      deleteRegisteredModel,
    ).not.toHaveBeenCalled()

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(
      deleteRegisteredModel,
    ).not.toHaveBeenCalled()

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()
  })


  it('deletes the selected model and refreshes the registry', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    deleteRegisteredModel.mockResolvedValueOnce(
      undefined,
    )

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList([]),
    )

    await openDeleteDialog(user)

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        'Random Forest v1 deleted successfully.',
      ),
    ).toBeInTheDocument()

    expect(
      deleteRegisteredModel,
    ).toHaveBeenCalledExactlyOnceWith(
      MODEL_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      await screen.findByText(
        'No registered models yet',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()
  })


  it('refreshes the registry when the model no longer exists', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    deleteRegisteredModel.mockRejectedValueOnce(
      makeApiError(404),
    )

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList([]),
    )

    await openDeleteDialog(user)

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        'This registered model is no longer available.',
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByText(
        'No registered models yet',
      ),
    ).toBeInTheDocument()
  })


  it('refreshes the registry after an uncertain deletion outcome', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    deleteRegisteredModel.mockRejectedValueOnce(
      makeApiError(503),
    )

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList([makeModel()]),
    )

    await openDeleteDialog(user)

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        /Deletion could not be confirmed/,
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('button', {
        name: 'View Random Forest v1',
      }),
    ).toBeInTheDocument()

    expect(
      deleteRegisteredModel,
    ).toHaveBeenCalledTimes(1)

    expect(
      listRegisteredModels,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()
  })


  it('requires explicit resubmission after session renewal', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    deleteRegisteredModel.mockRejectedValueOnce(
      new RequestRetryRequiredError(),
    )

    await openDeleteDialog(user)

    await user.click(getConfirmButton())

    const dialog = screen.getByRole('dialog', {
      name: 'Delete registered model?',
    })

    expect(
      await within(dialog).findByText(
        'Your session has been renewed. Please submit the request again.',
      ),
    ).toBeInTheDocument()

    expect(
      deleteRegisteredModel,
    ).toHaveBeenCalledTimes(1)

    expect(
      getConfirmButton(),
    ).toBeEnabled()

    expect(
      listRegisteredModels,
    ).toHaveBeenCalledTimes(1)
  })


  it('prevents repeated deletion submissions while pending', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const deferred = createDeferred()

    deleteRegisteredModel.mockReturnValueOnce(
      deferred.promise,
    )

    listRegisteredModels.mockResolvedValueOnce(
      makeModelList([]),
    )

    await openDeleteDialog(user)

    const confirmButton = getConfirmButton()

    await user.click(confirmButton)

    expect(confirmButton).toBeDisabled()

    await user.click(confirmButton)

    expect(
      deleteRegisteredModel,
    ).toHaveBeenCalledTimes(1)

    await act(async () => {
      deferred.resolve(undefined)
    })

    expect(
      await screen.findByText(
        'No registered models yet',
      ),
    ).toBeInTheDocument()
  })
})