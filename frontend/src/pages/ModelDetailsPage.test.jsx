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

import {
  ModelDetailsPage,
} from './ModelDetailsPage'

import {
  getRegisteredModel,
  downloadRegisteredModel,
} from '../api/registeredModels'

import {
  saveModelArtifact,
} from '../lib/modelDownload'

import {
  makeExperimentConfiguration,
  EXPERIMENT_ID,
} from '../test/experimentFixtures'

import {
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'


// ============================================================
// API and browser download mocking
// ============================================================

vi.mock('../api/registeredModels', () => ({
  getRegisteredModel: vi.fn(),

  downloadRegisteredModel: vi.fn(),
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


// ============================================================
// Registered model fixtures
// ============================================================

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const TRAINING_RUN_ID =
  '3c50cfe1-16a1-4763-af87-08e59d325161'

const DATASET_CHECKSUM =
  'a'.repeat(64)

const ARTIFACT_CHECKSUM =
  'b'.repeat(64)

const ARTIFACT_FILENAME =
  'svm_v1_11111111111141118111111111111111.joblib'


function makeEvaluation() {
  return {
    sample_count: 30,

    class_count: 3,

    metrics: {
      accuracy: 29 / 30,

      precision_macro:
        (1 + 1 + 10 / 11) / 3,

      recall_macro:
        (1 + 0.9 + 1) / 3,

      f1_macro:
        (1 + 18 / 19 + 20 / 21) / 3,

      f1_weighted:
        (1 + 18 / 19 + 20 / 21) / 3,

      balanced_accuracy:
        (1 + 0.9 + 1) / 3,
    },

    confusion_matrix: {
      labels: [
        'setosa',
        'versicolor',
        'virginica',
      ],

      matrix: [
        [10, 0, 0],
        [0, 9, 1],
        [0, 0, 10],
      ],
    },

    classification_report: [
      {
        label: 'setosa',
        precision: 1,
        recall: 1,
        f1_score: 1,
        support: 10,
      },
      {
        label: 'versicolor',
        precision: 1,
        recall: 0.9,
        f1_score: 18 / 19,
        support: 10,
      },
      {
        label: 'virginica',
        precision: 10 / 11,
        recall: 1,
        f1_score: 20 / 21,
        support: 10,
      },
    ],

    roc_auc: {
      available: false,

      score: null,

      method: null,

      reason:
        'The model does not provide suitable scores for the supported ROC-AUC calculation.',
    },

    prediction_duration_seconds: 0.0005,
  }
}


function makeTrainingMetadata() {
  return {
    best_model_hyperparameters: {
      C: 1,

      gamma: 'scale',

      degree: 3,

      kernel: 'rbf',

      class_weight: null,
    },

    feature_schema: {
      feature_columns: [
        'sepal length (cm)',
        'sepal width (cm)',
        'petal length (cm)',
        'petal width (cm)',
      ],

      numerical_columns: [
        'sepal length (cm)',
        'sepal width (cm)',
        'petal length (cm)',
        'petal width (cm)',
      ],

      categorical_columns: [],

      boolean_columns: [],
    },

    target_column: 'target',

    excluded_columns: [],

    train_size: 120,

    test_size: 30,

    total_size: 150,

    feature_count: 4,

    class_count: 3,

    durations: {
      data_preparation_seconds: 0.035,

      model_selection_seconds: 0.390,

      final_training_seconds: 0.001,

      evaluation_seconds: 0.005,

      total_seconds: 0.432,
    },
  }
}


function makeRegisteredModel(overrides = {}) {
  return {
    id: MODEL_ID,

    experiment_id: EXPERIMENT_ID,

    training_run_id: TRAINING_RUN_ID,

    model_name: 'svm',

    version: 1,

    best_cv_score: 0.9665,

    selection_metric: 'f1_macro',

    artifact_size_bytes: 4096,

    serialization_format: 'joblib',

    class_labels: [
      'setosa',
      'versicolor',
      'virginica',
    ],

    created_at: '2026-12-24T04:14:41Z',

    artifact_checksum: ARTIFACT_CHECKSUM,

    dataset_checksum: DATASET_CHECKSUM,

    configuration_snapshot:
      makeExperimentConfiguration('target'),

    environment_metadata: {
      python: '3.11.18',

      scikit_learn: '1.9.1',

      numpy: '2.4.6',

      pandas: '3.1.2',

      scipy: '1.17.1',

      joblib: '1.6.0',

      threadpoolctl: '3.8.0',

      platform: 'Darwin',

      architecture: 'arm64',
    },

    evaluation_result: makeEvaluation(),

    training_metadata: makeTrainingMetadata(),

    ...overrides,
  }
}


// ============================================================
// Rendering helpers
// ============================================================

function LocationProbe() {
  const location = useLocation()

  return (
    <div data-testid="current-location">
      {location.pathname}
    </div>
  )
}


function renderPage(modelId = MODEL_ID) {
  return render(
    <MemoryRouter
      initialEntries={[`/models/${modelId}`]}
    >
      <LocationProbe />

      <Routes>
        <Route
          path="/models/:modelId"
          element={<ModelDetailsPage />}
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
  model = makeRegisteredModel(),
) {
  getRegisteredModel.mockResolvedValueOnce(
    model,
  )

  const rendered = renderPage()

  await screen.findByRole('heading', {
    name: 'Support Vector Machine',
    level: 1,
  })

  return rendered
}


function getDownloadButton() {
  return screen.getByRole('button', {
    name: 'Download model',
  })
}


// ============================================================
// Registered model details
// ============================================================

describe('Model details rendering', () => {
  it('rejects invalid model identifiers without requesting the API', () => {
    renderPage('invalid-model-id')

    expect(
      screen.getByText(
        'Invalid model identifier',
      ),
    ).toBeInTheDocument()

    expect(
      getRegisteredModel,
    ).not.toHaveBeenCalled()
  })


  it('displays a loading state while retrieving model details', () => {
    getRegisteredModel.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByText(
        'Loading registered model...',
      ),
    ).toBeInTheDocument()
  })


  it('retrieves and displays the registered model metadata', async () => {
    await renderLoadedPage()

    expect(
      getRegisteredModel,
    ).toHaveBeenCalledExactlyOnceWith(
      MODEL_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      screen.getByRole('heading', {
        name: 'Registered model information',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Registered model · Version 1',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('96.65%'),
    ).toBeInTheDocument()

    expect(
      screen.getAllByText('4.00 KiB').length,
    ).toBeGreaterThan(0)

    expect(
      screen.getByText(MODEL_ID),
    ).toBeInTheDocument()

    expect(
      screen.getByText(EXPERIMENT_ID),
    ).toBeInTheDocument()

    expect(
      screen.getByText(TRAINING_RUN_ID),
    ).toBeInTheDocument()

    expect(
      screen.getByText(ARTIFACT_CHECKSUM),
    ).toBeInTheDocument()
  })


  it('renders saved held-out evaluation results using the real evaluation components', async () => {
    await renderLoadedPage()

    const evaluation = screen.getByRole(
      'region',
      {
        name: 'Model evaluation',
      },
    )

    expect(
      within(evaluation).getByText(
        'Held-out test set',
      ),
    ).toBeInTheDocument()

    expect(
      within(evaluation).getAllByText(
        '96.67%',
      ).length,
    ).toBeGreaterThan(0)

    expect(
      within(evaluation).getByRole('heading', {
        name: 'Classification report',
      }),
    ).toBeInTheDocument()

    expect(
      within(evaluation).getByRole('heading', {
        name: 'Confusion matrix',
      }),
    ).toBeInTheDocument()

    expect(
      within(evaluation).getByText(
        'ROC-AUC unavailable',
      ),
    ).toBeInTheDocument()
  })


  it('displays training metadata and saved reproducibility information', async () => {
    await renderLoadedPage()

    const metadata = screen.getByRole(
      'region',
      {
        name: 'Training metadata',
      },
    )

    expect(
      within(metadata).getAllByText(
        'sepal length (cm)',
      ).length,
    ).toBeGreaterThan(0)

    const reproducibility = screen.getByRole(
      'region',
      {
        name: 'Training reproducibility',
      },
    )

    expect(
      within(reproducibility).getByText(
        DATASET_CHECKSUM,
      ),
    ).toBeInTheDocument()

    expect(
      within(reproducibility).getByText(
        '3.11.18',
      ),
    ).toBeInTheDocument()

    expect(
      within(reproducibility).getAllByText(
        'target',
      ).length,
    ).toBeGreaterThan(0)
  })


  it('recovers from a failed model details request', async () => {
    const user = userEvent.setup()

    getRegisteredModel
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(
        makeRegisteredModel(),
      )

    renderPage()

    expect(
      await screen.findByText(
        'Unable to load registered model',
        {
          selector: 'h2, h3',
        },
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: /retry|try again/i,
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Support Vector Machine',
        level: 1,
      }),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Model details navigation
// ============================================================

describe('Model details navigation', () => {
  it('returns to the Model Registry', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Back to Model Registry',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(/^\/models$/)
  })


  it('navigates to the associated experiment', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'View experiment',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(
      `/experiments/${EXPERIMENT_ID}`,
    )
  })
})


// ============================================================
// Registered model downloads
// ============================================================

describe('Model details downloads', () => {
  it('downloads the selected registered model artifact', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const blob = new Blob(
      ['serialized-fitted-pipeline'],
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
        'Download started for Support Vector Machine v1.',
      ),
    ).toBeInTheDocument()
  })


  it('reports unavailable artifacts without initiating a download', async () => {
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

    expect(
      getDownloadButton(),
    ).toBeEnabled()
  })


  it('cancels an active download when the details page unmounts', async () => {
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