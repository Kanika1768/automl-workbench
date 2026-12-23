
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
  Link,
  useLocation,
} from 'react-router-dom'

import {
  ExperimentDetailsPage,
} from './ExperimentDetailsPage'

import {
  getExperiment,
} from '../api/experiments'

import {
  getDataset,
} from '../api/datasets'

import {
  EXPERIMENT_ID,
  SECOND_EXPERIMENT_ID,
  makeExperiment,
  makeExperimentConfiguration,
} from '../test/experimentFixtures'

import {
  DATASET_ID,
  makeDataset,
  makeApiError,
  createDeferred,
} from '../test/datasetFixtures'


// ============================================================
// API mocking
// ============================================================

vi.mock('../api/experiments', () => ({
  getExperiment: vi.fn(),
}))

vi.mock('../api/datasets', () => ({
  getDataset: vi.fn(),
}))


const SECOND_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174010'


beforeEach(() => {
  vi.resetAllMocks()
})


// ============================================================
// Test helpers
// ============================================================

function NavigationProbe() {
  const location = useLocation()

  return (
    <>
      <div data-testid="current-location">
        {location.pathname}
      </div>

      <Link to={`/experiments/${EXPERIMENT_ID}`}>
        Open first experiment
      </Link>

      <Link to={`/experiments/${SECOND_EXPERIMENT_ID}`}>
        Open second experiment
      </Link>

      <Link to="/experiments/invalid-id">
        Open invalid experiment
      </Link>
    </>
  )
}


function renderPage(
  experimentId = EXPERIMENT_ID,
) {
  return render(
    <MemoryRouter
      initialEntries={[
        `/experiments/${experimentId}`,
      ]}
    >
      <NavigationProbe />

      <Routes>
        <Route
          path="/experiments/:experimentId"
          element={<ExperimentDetailsPage />}
        />

        <Route
          path="/experiments"
          element={<div>Experiment collection</div>}
        />

        <Route
          path="/experiments/:experimentId/edit"
          element={<div>Experiment editor</div>}
        />
      </Routes>
    </MemoryRouter>,
  )
}


async function renderLoadedPage({
  experiment = makeExperiment(),
  dataset = makeDataset(),
} = {}) {
  getExperiment.mockResolvedValueOnce(
    experiment,
  )

  getDataset.mockResolvedValueOnce(
    dataset,
  )

  const rendered = renderPage(
    experiment.id,
  )

  await screen.findByRole('heading', {
    name: experiment.name,
    level: 1,
  })

  await waitFor(() => {
    expectField('Dataset', dataset.name)
  })

  return {
    ...rendered,
    experiment,
    dataset,
  }
}


function getSummary() {
  return screen.getByRole('region', {
    name: 'Experiment configuration',
  })
}


function getField(
  label,
  scope = within(getSummary()),
) {
  const term = scope.getByText(label, {
    selector: 'dt',
    exact: true,
  })

  const value = term.nextElementSibling

  expect(value?.tagName).toBe('DD')

  return value
}


function expectField(
  label,
  expectedValue,
  scope,
) {
  expect(
    getField(label, scope).textContent,
  ).toBe(String(expectedValue))
}


async function waitForRequest(
  mock,
  count = 1,
) {
  await waitFor(() => {
    expect(mock).toHaveBeenCalledTimes(
      count,
    )
  })
}


async function resolveRequest(
  deferred,
  value,
) {
  await act(async () => {
    deferred.resolve(value)
  })
}


async function rejectRequest(
  deferred,
  error,
) {
  await act(async () => {
    deferred.reject(error)
  })
}


// ============================================================
// Route validation
// ============================================================

describe('Experiment details route validation', () => {
  it.each([
    'invalid-id',
    '123',
    'not-a-uuid',
    '123e4567-e89b-12d3-a456',
    '123e4567-e89b-12d3-a456-42661417400z',
    '123e4567-e89b-12d3-a456-4266141740000',
    'undefined',
    'null',
  ])(
    'rejects malformed experiment identifier %s',
    (experimentId) => {
      renderPage(experimentId)

      expect(
        screen.getByRole('heading', {
          name: 'Invalid experiment identifier',
        }),
      ).toBeInTheDocument()

      expect(
        getExperiment,
      ).not.toHaveBeenCalled()

      expect(
        getDataset,
      ).not.toHaveBeenCalled()
    },
  )


  it('does not expose refresh or edit actions for an invalid identifier', () => {
    renderPage('invalid-id')

    expect(
      screen.queryByRole('button', {
        name: 'Refresh',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('button', {
        name: 'Edit configuration',
      }),
    ).not.toBeInTheDocument()
  })


  it('allows returning to the experiment collection from an invalid route', async () => {
    const user = userEvent.setup()

    renderPage('invalid-id')

    await user.click(
      screen.getByRole('button', {
        name: 'Back to experiments',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(/^\/experiments$/)

    expect(
      screen.getByText('Experiment collection'),
    ).toBeInTheDocument()
  })


  it('accepts an uppercase UUID', async () => {
    const uppercaseId =
      EXPERIMENT_ID.toUpperCase()

    getExperiment.mockReturnValueOnce(
      createDeferred().promise,
    )

    renderPage(uppercaseId)

    await waitForRequest(getExperiment)

    expect(
      getExperiment,
    ).toHaveBeenCalledWith(
      uppercaseId,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })
})


// ============================================================
// Initial loading
// ============================================================

describe('Experiment details initial loading', () => {
  beforeEach(() => {
    getExperiment.mockReturnValueOnce(
      createDeferred().promise,
    )
  })


  it('renders the initial page heading', () => {
    renderPage()

    expect(
      screen.getByRole('heading', {
        name: 'Experiment details',
        level: 1,
      }),
    ).toBeInTheDocument()
  })


  it('displays the experiment loading state', () => {
    renderPage()

    expect(
      screen.getByText('Loading experiment...'),
    ).toBeInTheDocument()
  })


  it('requests the experiment with the correct identifier', async () => {
    renderPage()

    await waitForRequest(getExperiment)

    expect(
      getExperiment,
    ).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('does not request dataset metadata prematurely', async () => {
    renderPage()

    await waitForRequest(getExperiment)

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('disables refresh during experiment retrieval', () => {
    renderPage()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    ).toBeDisabled()
  })


  it('does not display configuration or editing actions before retrieval succeeds', () => {
    renderPage()

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('button', {
        name: 'Edit configuration',
      }),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Successful experiment retrieval
// ============================================================

describe('Experiment details successful rendering', () => {
  it('displays the persisted experiment name', async () => {
    await renderLoadedPage({
      experiment: makeExperiment({
        name: 'Loan approval classification',
      }),
    })

    expect(
      screen.getByRole('heading', {
        name: 'Loan approval classification',
        level: 1,
      }),
    ).toBeInTheDocument()
  })


  it('displays the persisted description', async () => {
    await renderLoadedPage({
      experiment: makeExperiment({
        description:
          'Compare models for loan approval.',
      }),
    })

    expect(
      screen.getByText(
        'Compare models for loan approval.',
      ),
    ).toBeInTheDocument()
  })


  it.each([
    null,
    '',
    '   ',
  ])(
    'handles an unavailable description: %j',
    async (description) => {
      await renderLoadedPage({
        experiment: makeExperiment({
          description,
        }),
      })

      expect(
        screen.getByText(
          'No description provided.',
        ),
      ).toBeInTheDocument()
    },
  )


  it('displays experiment metadata', async () => {
    await renderLoadedPage()

    expect(
      screen.getByRole('heading', {
        name: 'Experiment information',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Classification'),
    ).toBeInTheDocument()

    expectField(
      'Dataset ID',
      DATASET_ID,
      screen,
    )
  })


  it('displays creation and modification dates independently', async () => {
    await renderLoadedPage({
      experiment: makeExperiment({
        created_at:
          '2026-12-21T12:00:00Z',

        updated_at:
          '2026-12-23T12:00:00Z',
      }),
    })

    expectField(
      'Created',
      '21 Dec 2026',
      screen,
    )

    expectField(
      'Last updated',
      '23 Dec 2026',
      screen,
    )
  })


  it('renders all configuration sections', async () => {
    await renderLoadedPage()

    const summary = within(getSummary())

    for (const title of [
      'Feature selection',
      'Preprocessing',
      'Data splitting',
      'Model configuration',
      'Evaluation strategy',
    ]) {
      expect(
        summary.getByRole('heading', {
          name: title,
          level: 3,
        }),
      ).toBeInTheDocument()
    }
  })


  it('displays actual dataset metadata and input feature count', async () => {
    await renderLoadedPage({
      dataset: makeDataset({
        name: 'Customer retention dataset',
      }),
    })

    expectField(
      'Dataset',
      'Customer retention dataset',
    )

    expectField('Target column', 'churn')

    expectField('Input features', '3')
  })


  it('renders persisted non-default configuration instead of factory defaults', async () => {
    const configuration =
      makeExperimentConfiguration('active')

    const preparation =
      configuration.data_preparation

    preparation.feature_selection
      .excluded_columns = ['income']

    preparation.preprocessing
      .numerical_imputation = 'mean'

    preparation.preprocessing
      .categorical_imputation = 'constant'

    preparation.preprocessing
      .categorical_fill_value = 'UNKNOWN'

    preparation.preprocessing
      .numerical_scaling = 'robust'

    preparation.split.test_size = 0.3

    preparation.split.random_state = 17

    configuration.training.selected_models = [
      'random_forest',
    ]

    configuration.training.selection_metric =
      'balanced_accuracy'

    configuration.training.random_state = 25

    configuration.training.cross_validation
      .n_splits = 7

    configuration.training.cross_validation
      .random_state = 91

    configuration.training.hyperparameters
      .random_forest.n_estimators = 250

    await renderLoadedPage({
      experiment: makeExperiment({
        configuration,
      }),
    })

    expectField('Target column', 'active')

    expectField('Input features', '2')

    expectField(
      'Numerical imputation',
      'Mean',
    )

    expectField(
      'Categorical imputation',
      'Constant value',
    )

    expectField(
      'Categorical fill value',
      'UNKNOWN',
    )

    expectField(
      'Numerical scaling',
      'Robust scaling',
    )

    expectField('Split random state', '17')

    expectField(
      'Selection metric',
      'Balanced Accuracy',
    )

    expectField(
      'Cross-validation folds',
      '7',
    )

    expectField(
      'Training random state',
      '25',
    )

    expectField(
      'Cross-validation random state',
      '91',
    )

    expectField(
      'Number of estimators',
      '250',
    )

    expect(
      screen.getByText('70.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('30.00%'),
    ).toBeInTheDocument()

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


  it('does not fabricate training results', async () => {
    await renderLoadedPage()

    expect(
      screen.queryByText(
        /training completed/i,
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        /best performing model/i,
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Dependent dataset retrieval
// ============================================================

describe('Experiment details dependent dataset requests', () => {
  it('requests dataset metadata only after experiment retrieval succeeds', async () => {
    const deferred = createDeferred()

    getExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    renderPage()

    await waitForRequest(getExperiment)

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    await resolveRequest(
      deferred,
      makeExperiment(),
    )

    await waitForRequest(getDataset)

    expect(
      getDataset,
    ).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('uses the dataset identifier returned by the experiment API', async () => {
    getExperiment.mockResolvedValueOnce(
      makeExperiment({
        dataset_id: SECOND_DATASET_ID,
      }),
    )

    getDataset.mockResolvedValueOnce(
      makeDataset({
        id: SECOND_DATASET_ID,
      }),
    )

    renderPage()

    await waitForRequest(getDataset)

    expect(
      getDataset,
    ).toHaveBeenCalledWith(
      SECOND_DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('keeps saved configuration visible while dataset metadata is loading', async () => {
    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockReturnValueOnce(
      createDeferred().promise,
    )

    renderPage()

    expect(
      await screen.findByText(
        'Loading dataset metadata',
      ),
    ).toBeInTheDocument()

    expect(getSummary()).toBeInTheDocument()

    expectField('Target column', 'churn')

    expectField('Dataset', '—')

    expectField('Input features', '—')
  })


  it('updates dataset-dependent fields when metadata arrives', async () => {
    const deferred = createDeferred()

    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockReturnValueOnce(
      deferred.promise,
    )

    renderPage()

    await screen.findByText(
      'Loading dataset metadata',
    )

    expectField('Input features', '—')

    await resolveRequest(
      deferred,
      makeDataset({
        name: 'Retrieved dataset',
      }),
    )

    expectField(
      'Dataset',
      'Retrieved dataset',
    )

    expectField('Input features', '3')

    expect(
      screen.queryByText(
        'Loading dataset metadata',
      ),
    ).not.toBeInTheDocument()
  })


  it('does not issue duplicate dataset requests after successful retrieval', async () => {
    await renderLoadedPage()

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Experiment API failures
// ============================================================

describe('Experiment details error recovery', () => {
  it.each([
    [400, 'The request could not be processed.'],
    [401, 'Authentication is required.'],
    [403, 'You do not have permission to perform this action.'],
    [404, 'The requested resource was not found.'],
    [422, 'Please check the information you entered.'],
    [429, 'Too many requests. Please try again later.'],
    [500, 'An unexpected server error occurred.'],
    [502, 'The server is temporarily unavailable.'],
    [503, 'The service is temporarily unavailable.'],
    [504, 'The server took too long to respond.'],
  ])(
    'handles experiment HTTP %s failure',
    async (status, message) => {
      getExperiment.mockRejectedValueOnce(
        makeApiError(status),
      )

      renderPage()

      const alert =
        await screen.findByRole('alert')

      expect(alert).toHaveTextContent(
        'Unable to load experiment',
      )

      expect(alert).toHaveTextContent(
        message,
      )

      expect(
        getDataset,
      ).not.toHaveBeenCalled()

      expect(
        screen.queryByRole('region', {
          name: 'Experiment configuration',
        }),
      ).not.toBeInTheDocument()
    },
  )


  it('handles an experiment network failure', async () => {
    getExperiment.mockRejectedValueOnce({
      isAxiosError: true,
    })

    renderPage()

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Unable to connect to the server. Please check your connection.',
    )
  })


  it('preserves safe experiment error details', async () => {
    getExperiment.mockRejectedValueOnce(
      makeApiError(
        404,
        'Experiment not found.',
      ),
    )

    renderPage()

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Experiment not found.',
    )
  })


  it('does not expose internal server details', async () => {
    getExperiment.mockRejectedValueOnce(
      makeApiError(
        500,
        'Internal database credentials',
      ),
    )

    renderPage()

    await screen.findByRole('alert')

    expect(
      screen.queryByText(
        'Internal database credentials',
      ),
    ).not.toBeInTheDocument()
  })


  it('does not expose editing actions after an experiment failure', async () => {
    getExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    renderPage()

    await screen.findByRole('alert')

    expect(
      screen.queryByRole('button', {
        name: 'Edit configuration',
      }),
    ).not.toBeInTheDocument()
  })


  it('recovers from an experiment failure through retry', async () => {
    const user = userEvent.setup()

    getExperiment
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(
        makeExperiment(),
      )

    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    renderPage()

    await screen.findByRole('alert')

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    await waitFor(() => {
      expectField(
        'Dataset',
        'customer_churn',
      )
    })

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(2)

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Independent dataset API failures
// ============================================================

describe('Experiment details partial failure handling', () => {
  it.each([
    [403, 'You do not have permission to perform this action.'],
    [404, 'The requested resource was not found.'],
    [500, 'An unexpected server error occurred.'],
    [503, 'The service is temporarily unavailable.'],
  ])(
    'preserves saved configuration after dataset HTTP %s failure',
    async (status, message) => {
      getExperiment.mockResolvedValueOnce(
        makeExperiment(),
      )

      getDataset.mockRejectedValueOnce(
        makeApiError(status),
      )

      renderPage()

      expect(
        await screen.findByText(
          'Dataset metadata unavailable',
        ),
      ).toBeInTheDocument()

      expect(
        screen.getByText(message),
      ).toBeInTheDocument()

      expect(getSummary()).toBeInTheDocument()

      expectField('Target column', 'churn')

      expectField(
        'Selection metric',
        'Macro F1',
      )

      expectField('Dataset', '—')

      expectField('Input features', '—')

      expect(
        screen.queryByRole('heading', {
          name: 'Unable to load experiment',
        }),
      ).not.toBeInTheDocument()
    },
  )


  it('handles a dataset network failure independently', async () => {
    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockRejectedValueOnce({
      isAxiosError: true,
    })

    renderPage()

    await screen.findByText(
      'Dataset metadata unavailable',
    )

    expect(
      screen.getByText(
        'Unable to connect to the server. Please check your connection.',
      ),
    ).toBeInTheDocument()

    expect(getSummary()).toBeInTheDocument()
  })


  it('keeps editing available after a dataset metadata failure', async () => {
    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockRejectedValueOnce(
      makeApiError(404),
    )

    renderPage()

    await screen.findByText(
      'Dataset metadata unavailable',
    )

    expect(
      screen.getByRole('button', {
        name: 'Edit configuration',
      }),
    ).toBeEnabled()
  })


  it('retries only the failed dataset request', async () => {
    const user = userEvent.setup()

    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(
        makeDataset({
          name: 'Recovered dataset',
        }),
      )

    renderPage()

    await screen.findByText(
      'Dataset metadata unavailable',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    )

    await waitFor(() => {
      expectField(
        'Dataset',
        'Recovered dataset',
      )
    })

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByText(
        'Dataset metadata unavailable',
      ),
    ).not.toBeInTheDocument()
  })


  it('preserves configuration during a pending dataset retry', async () => {
    const user = userEvent.setup()

    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset
      .mockRejectedValueOnce(
        makeApiError(404),
      )
      .mockReturnValueOnce(
        createDeferred().promise,
      )

    renderPage()

    await screen.findByText(
      'Dataset metadata unavailable',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    )

    expect(
      await screen.findByText(
        'Loading dataset metadata',
      ),
    ).toBeInTheDocument()

    expect(getSummary()).toBeInTheDocument()

    expectField('Target column', 'churn')

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Refresh behavior
// ============================================================

describe('Experiment details refresh behavior', () => {
  it('refreshes both experiment and dataset metadata', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    getExperiment.mockResolvedValueOnce(
      makeExperiment({
        name: 'Updated experiment',
      }),
    )

    getDataset.mockResolvedValueOnce(
      makeDataset({
        name: 'Updated dataset',
      }),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Updated experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    await waitFor(() => {
      expectField(
        'Dataset',
        'Updated dataset',
      )
    })

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(2)

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(2)
  })


  it('clears previous configuration while refreshing', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    getExperiment.mockReturnValueOnce(
      createDeferred().promise,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      screen.getByText(
        'Loading experiment...',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    ).toBeDisabled()

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })


  it('removes stale configuration when refresh fails', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    getExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Unable to load experiment',
    )

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })


  it('aborts pending dataset metadata when refreshing the experiment', async () => {
    const user = userEvent.setup()

    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockReturnValueOnce(
      createDeferred().promise,
    )

    renderPage()

    await waitForRequest(getDataset)

    const signal =
      getDataset.mock.calls[0][1].signal

    getExperiment.mockReturnValueOnce(
      createDeferred().promise,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    await waitFor(() => {
      expect(signal.aborted).toBe(true)
    })

    await waitForRequest(getExperiment, 2)
  })
})


// ============================================================
// Navigation
// ============================================================

describe('Experiment details navigation', () => {
  it('returns to the experiment collection', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Back to experiments',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(/^\/experiments$/)

    expect(
      screen.getByText('Experiment collection'),
    ).toBeInTheDocument()
  })


  it.each([
    EXPERIMENT_ID,
    SECOND_EXPERIMENT_ID,
  ])(
    'navigates to the correct editing route for %s',
    async (experimentId) => {
      const user = userEvent.setup()

      await renderLoadedPage({
        experiment: makeExperiment({
          id: experimentId,
        }),
      })

      await user.click(
        screen.getByRole('button', {
          name: 'Edit configuration',
        }),
      )

      expect(
        screen.getByTestId(
          'current-location',
        ).textContent,
      ).toBe(
        `/experiments/${experimentId}/edit`,
      )

      expect(
        screen.getByText(
          'Experiment editor',
        ),
      ).toBeInTheDocument()
    },
  )
})


// ============================================================
// Request lifecycle
// ============================================================

describe('Experiment details request lifecycle', () => {
  it('aborts pending experiment retrieval on unmount', async () => {
    getExperiment.mockReturnValueOnce(
      createDeferred().promise,
    )

    const { unmount } = renderPage()

    await waitForRequest(getExperiment)

    const signal =
      getExperiment.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })


  it('aborts pending dataset retrieval on unmount', async () => {
    getExperiment.mockResolvedValueOnce(
      makeExperiment(),
    )

    getDataset.mockReturnValueOnce(
      createDeferred().promise,
    )

    const { unmount } = renderPage()

    await waitForRequest(getDataset)

    const signal =
      getDataset.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })


  it('does not start dataset retrieval after an obsolete experiment response', async () => {
    const deferred = createDeferred()

    getExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    const { unmount } = renderPage()

    await waitForRequest(getExperiment)

    unmount()

    await resolveRequest(
      deferred,
      makeExperiment(),
    )

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('ignores late experiment responses after switching routes', async () => {
    const user = userEvent.setup()

    const firstRequest = createDeferred()

    const secondExperiment =
      makeExperiment({
        id: SECOND_EXPERIMENT_ID,

        dataset_id: SECOND_DATASET_ID,

        name: 'Second experiment',
      })

    getExperiment
      .mockReturnValueOnce(
        firstRequest.promise,
      )
      .mockResolvedValueOnce(
        secondExperiment,
      )

    getDataset.mockResolvedValueOnce(
      makeDataset({
        id: SECOND_DATASET_ID,
        name: 'Second dataset',
      }),
    )

    renderPage()

    await waitForRequest(getExperiment)

    const firstSignal =
      getExperiment.mock.calls[0][1].signal

    await user.click(
      screen.getByRole('link', {
        name: 'Open second experiment',
      }),
    )

    await waitFor(() => {
      expectField(
        'Dataset',
        'Second dataset',
      )
    })

    await resolveRequest(
      firstRequest,
      makeExperiment({
        name: 'Obsolete experiment',
      }),
    )

    expect(firstSignal.aborted).toBe(true)

    expect(
      screen.getByRole('heading', {
        name: 'Second experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Obsolete experiment',
      }),
    ).not.toBeInTheDocument()

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })


  it('ignores late dataset responses after switching experiments', async () => {
    const user = userEvent.setup()

    const firstDataset = createDeferred()

    getExperiment
      .mockResolvedValueOnce(
        makeExperiment(),
      )
      .mockResolvedValueOnce(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,

          dataset_id: SECOND_DATASET_ID,

          name: 'Second experiment',

          configuration:
            makeExperimentConfiguration(
              'active',
            ),
        }),
      )

    getDataset
      .mockReturnValueOnce(
        firstDataset.promise,
      )
      .mockResolvedValueOnce(
        makeDataset({
          id: SECOND_DATASET_ID,
          name: 'Second dataset',
        }),
      )

    renderPage()

    await waitForRequest(getDataset)

    const firstSignal =
      getDataset.mock.calls[0][1].signal

    await user.click(
      screen.getByRole('link', {
        name: 'Open second experiment',
      }),
    )

    await waitFor(() => {
      expectField(
        'Dataset',
        'Second dataset',
      )
    })

    await resolveRequest(
      firstDataset,
      makeDataset({
        name: 'Obsolete dataset',
      }),
    )

    expect(firstSignal.aborted).toBe(true)

    expectField(
      'Dataset',
      'Second dataset',
    )

    expectField(
      'Target column',
      'active',
    )

    expect(
      screen.queryByText(
        'Obsolete dataset',
      ),
    ).not.toBeInTheDocument()
  })


  it('ignores late dataset failures after switching experiments', async () => {
    const user = userEvent.setup()

    const firstDataset = createDeferred()

    getExperiment
      .mockResolvedValueOnce(
        makeExperiment(),
      )
      .mockResolvedValueOnce(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
          dataset_id: SECOND_DATASET_ID,
          name: 'Second experiment',
        }),
      )

    getDataset
      .mockReturnValueOnce(
        firstDataset.promise,
      )
      .mockResolvedValueOnce(
        makeDataset({
          id: SECOND_DATASET_ID,
          name: 'Second dataset',
        }),
      )

    renderPage()

    await waitForRequest(getDataset)

    await user.click(
      screen.getByRole('link', {
        name: 'Open second experiment',
      }),
    )

    await waitFor(() => {
      expectField(
        'Dataset',
        'Second dataset',
      )
    })

    await rejectRequest(
      firstDataset,
      makeApiError(500),
    )

    expect(
      screen.queryByText(
        'Dataset metadata unavailable',
      ),
    ).not.toBeInTheDocument()

    expectField(
      'Dataset',
      'Second dataset',
    )
  })


  it('clears previous experiment information when navigating to an invalid identifier', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('link', {
        name: 'Open invalid experiment',
      }),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Invalid experiment identifier',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()

    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      getDataset,
    ).toHaveBeenCalledTimes(1)
  })
})
