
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
  ExperimentsPage,
} from './ExperimentsPage'

import {
  listExperiments,
  deleteExperiment,
} from '../api/experiments'
import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  makeExperiment,
  makeExperimentList,
  EXPERIMENT_ID,
  SECOND_EXPERIMENT_ID,
} from '../test/experimentFixtures'

import {
  createDeferred,
  makeApiError,
  mockNativeDialogs,
} from '../test/datasetFixtures'

// ============================================================
// API mocking
// ============================================================

vi.mock('../api/experiments', () => ({
  DEFAULT_EXPERIMENT_PAGE_SIZE: 20,

  MAX_EXPERIMENT_OFFSET: 2_147_483_647,

  listExperiments: vi.fn(),

  deleteExperiment: vi.fn(),
}))


beforeEach(() => {
  vi.resetAllMocks()
})

mockNativeDialogs()

// ============================================================
// Test helpers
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
    <MemoryRouter
      initialEntries={['/experiments']}
    >
      <LocationProbe />

      <Routes>
        <Route
          path="/experiments"
          element={<ExperimentsPage />}
        />

        <Route
          path="*"
          element={<div>Destination page</div>}
        />
      </Routes>
    </MemoryRouter>,
  )
}


function makeExperiments() {
  return [
    makeExperiment({
      id: EXPERIMENT_ID,
      name: 'Customer churn classification',
    }),

    makeExperiment({
      id: SECOND_EXPERIMENT_ID,
      name: 'Loan approval prediction',
    }),
  ]
}


async function renderLoadedPage(
  experiments = makeExperiments(),
  overrides = {},
) {
  listExperiments.mockResolvedValueOnce(
    makeExperimentList(
      experiments,
      overrides,
    ),
  )

  const rendered = renderPage()

  await screen.findByText(
    'Total experiments',
  )

  return {
    ...rendered,
    experiments,
  }
}


function getExperimentCard(experiment) {
  return screen.getByRole('article', {
    name: experiment.name,
  })
}


async function openDeleteDialog(
  user,
  experiment,
) {
  await user.click(
    within(
      getExperimentCard(experiment),
    ).getByRole('button', {
      name:
        `Delete experiment ${experiment.name}`,
    }),
  )

  return screen.getByRole('dialog', {
    name: 'Delete experiment?',
  })
}


function getConfirmButton() {
  return within(
    screen.getByRole('dialog', {
      name: 'Delete experiment?',
    }),
  ).getByRole('button', {
    name: 'Delete experiment',
  })
}


async function waitForListRequest(count) {
  await waitFor(() => {
    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(count)
  })
}


// ============================================================
// Page loading and rendering
// ============================================================

describe('Experiment management rendering', () => {
  it('renders the experiment workspace heading', () => {
    listExperiments.mockReturnValue(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByRole('heading', {
        name: 'Experiments',
        level: 1,
      }),
    ).toBeInTheDocument()
  })


  it('requests the first page on mount', async () => {
    await renderLoadedPage()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(1)

    expect(
      listExperiments,
    ).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })


  it('displays a loading state while retrieving experiments', () => {
    listExperiments.mockReturnValue(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByText(
        'Loading experiments...',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Total experiments'),
    ).not.toBeInTheDocument()
  })


  it('disables refresh during initial loading', () => {
    listExperiments.mockReturnValue(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    ).toBeDisabled()
  })


  it('renders experiments returned by the API', async () => {
    const { experiments } =
      await renderLoadedPage()

    for (const experiment of experiments) {
      expect(
        getExperimentCard(experiment),
      ).toBeInTheDocument()
    }

    expect(
      screen.queryByText(
        'Loading experiments...',
      ),
    ).not.toBeInTheDocument()
  })


  it('renders the total experiment count', async () => {
    await renderLoadedPage()

    expect(
      screen.getByText('Total experiments'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('2', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })


  it('renders the backend total rather than the current page length', async () => {
    await renderLoadedPage(
      makeExperiments(),
      { total: 47 },
    )

    expect(
      screen.getByText('47', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Page 1 of 3'),
    ).toBeInTheDocument()
  })


  it('displays pagination for a populated workspace', async () => {
    await renderLoadedPage()

    expect(
      screen.getByRole('navigation', {
        name: 'Experiment pagination',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Showing 1–2 of 2 experiments',
      ),
    ).toBeInTheDocument()
  })


  it('displays an empty state when no experiments exist', async () => {
    await renderLoadedPage([])

    expect(
      screen.getByRole('heading', {
        name: 'No experiments yet',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Create your first experiment',
      }),
    ).toBeEnabled()

    expect(
      screen.queryByRole('article'),
    ).not.toBeInTheDocument()
  })


  it('does not display pagination for an empty workspace', async () => {
    await renderLoadedPage([])

    expect(
      screen.queryByRole('navigation', {
        name: 'Experiment pagination',
      }),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Error recovery and refresh
// ============================================================

describe('Experiment management error recovery', () => {
  it.each([
    400,
    401,
    403,
    404,
    422,
    429,
    500,
    502,
    503,
    504,
  ])(
    'displays an error state for HTTP %i',
    async (status) => {
      listExperiments.mockRejectedValueOnce(
        makeApiError(
          status,
          'Unable to retrieve experiments.',
        ),
      )

      renderPage()

      expect(
        await screen.findByRole('heading', {
          name: 'Unable to load experiments',
        }),
      ).toBeInTheDocument()

      expect(
        screen.getByRole('button', {
          name: 'Try again',
        }),
      ).toBeEnabled()

      expect(
        screen.queryByRole('article'),
      ).not.toBeInTheDocument()
    },
  )


  it('displays a connection error when the API is unavailable', async () => {
    listExperiments.mockRejectedValueOnce({
      isAxiosError: true,
      code: 'ERR_NETWORK',
    })

    renderPage()

    expect(
      await screen.findByText(
        'Unable to connect to the server. Please check your connection.',
      ),
    ).toBeInTheDocument()
  })


  it('recovers from a failed request using the retry action', async () => {
    const user = userEvent.setup()

    listExperiments
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(
        makeExperimentList(),
      )

    renderPage()

    await screen.findByRole('heading', {
      name: 'Unable to load experiments',
    })

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(
      await screen.findByRole('article', {
        name: 'Customer churn classification',
      }),
    ).toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByRole('heading', {
        name: 'Unable to load experiments',
      }),
    ).not.toBeInTheDocument()
  })


  it('refreshes the experiment collection', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const updated = makeExperiment({
      name: 'Updated experiment',
    })

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([updated]),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      await screen.findByRole('article', {
        name: updated.name,
      }),
    ).toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByRole('article', {
        name: 'Loan approval prediction',
      }),
    ).not.toBeInTheDocument()
  })


  it('displays loading while refreshing the collection', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    const deferred = createDeferred()

    listExperiments.mockReturnValueOnce(
      deferred.promise,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      screen.getByText(
        'Loading experiments...',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    ).toBeDisabled()

    await act(async () => {
      deferred.resolve(
        makeExperimentList(),
      )
    })

    expect(
      await screen.findByText(
        'Total experiments',
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Navigation
// ============================================================

describe('Experiment management navigation', () => {
  it('navigates to the create experiment route', async () => {
    const user = userEvent.setup()

    await renderLoadedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'New experiment',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(
      '/experiments/new',
    )
  })


  it('navigates to creation from the empty state', async () => {
    const user = userEvent.setup()

    await renderLoadedPage([])

    await user.click(
      screen.getByRole('button', {
        name: 'Create your first experiment',
      }),
    )

    expect(
      screen.getByTestId('current-location'),
    ).toHaveTextContent(
      '/experiments/new',
    )
  })


  it.each([0, 1])(
    'navigates to the details of experiment %i',
    async (index) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      const experiment = experiments[index]

      await user.click(
        within(
          getExperimentCard(experiment),
        ).getByRole('button', {
          name:
            `View experiment ${experiment.name}`,
        }),
      )

      expect(
        screen.getByTestId('current-location'),
      ).toHaveTextContent(
        `/experiments/${experiment.id}`,
      )
    },
  )


  it.each([0, 1])(
    'navigates to the editor for experiment %i',
    async (index) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      const experiment = experiments[index]

      await user.click(
        within(
          getExperimentCard(experiment),
        ).getByRole('button', {
          name:
            `Edit experiment ${experiment.name}`,
        }),
      )

      expect(
        screen.getByTestId('current-location'),
      ).toHaveTextContent(
        `/experiments/${experiment.id}/edit`,
      )
    },
  )
})


// ============================================================
// Pagination integration
// ============================================================

describe('Experiment management pagination', () => {
  it('loads the next page using the correct offset', async () => {
    const user = userEvent.setup()

    await renderLoadedPage(
      makeExperiments(),
      { total: 21 },
    )

    const nextExperiment = makeExperiment({
      name: 'Experiment on page two',
    })

    listExperiments.mockResolvedValueOnce(
      makeExperimentList(
        [nextExperiment],
        {
          total: 21,
          offset: 20,
        },
      ),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Next experiment page',
      }),
    )

    expect(
      await screen.findByRole('article', {
        name: nextExperiment.name,
      }),
    ).toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })

    expect(
      screen.getByText('Page 2 of 2'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Next experiment page',
      }),
    ).toBeDisabled()
  })


  it('returns to the previous page', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage(
        makeExperiments(),
        { total: 21 },
      )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList(
        [
          makeExperiment({
            name: 'Second page experiment',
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
        name: 'Next experiment page',
      }),
    )

    await screen.findByText('Page 2 of 2')

    listExperiments.mockResolvedValueOnce(
      makeExperimentList(
        experiments,
        { total: 21 },
      ),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Previous experiment page',
      }),
    )

    await screen.findByText('Page 1 of 2')

    expect(
      listExperiments,
    ).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })
})


// ============================================================
// Deletion confirmation
// ============================================================

describe('Experiment deletion confirmation', () => {
  it('opens a confirmation dialog for the selected experiment', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    const dialog = await openDeleteDialog(
      user,
      experiments[1],
    )

    expect(dialog).toBeInTheDocument()

    expect(dialog).toHaveTextContent(
      experiments[1].name,
    )

    expect(dialog).toHaveTextContent(
      'This action cannot be undone.',
    )

    expect(
      deleteExperiment,
    ).not.toHaveBeenCalled()
  })


  it('warns about associated training history', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    const dialog = await openDeleteDialog(
      user,
      experiments[0],
    )

    expect(dialog).toHaveTextContent(
      'Associated training history may also be removed.',
    )
  })


  it('cancels deletion without calling the API', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    const dialog = await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()

    expect(
      deleteExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getExperimentCard(experiments[0]),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Successful deletion
// ============================================================

describe('Successful experiment deletion', () => {
  it.each([0, 1])(
    'deletes the correct experiment at index %i',
    async (index) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      const selected = experiments[index]

      const remaining = experiments.filter(
        (experiment) =>
          experiment.id !== selected.id,
      )

      deleteExperiment.mockResolvedValueOnce(
        undefined,
      )

      listExperiments.mockResolvedValueOnce(
        makeExperimentList(remaining),
      )

      await openDeleteDialog(
        user,
        selected,
      )

      await user.click(getConfirmButton())

      expect(
        await screen.findByText(
          `Experiment "${selected.name}" deleted successfully.`,
        ),
      ).toBeInTheDocument()

      expect(
        deleteExperiment,
      ).toHaveBeenCalledTimes(1)

      expect(
        deleteExperiment,
      ).toHaveBeenCalledWith(
        selected.id,
        {
          signal: expect.any(AbortSignal),
        },
      )

      expect(
        await screen.findByRole('article', {
          name: remaining[0].name,
        }),
      ).toBeInTheDocument()

      expect(
        screen.queryByRole('article', {
          name: selected.name,
        }),
      ).not.toBeInTheDocument()

      expect(
        screen.queryByRole('dialog'),
      ).not.toBeInTheDocument()

      expect(
        listExperiments,
      ).toHaveBeenCalledTimes(2)
    },
  )


  it('renders the empty workspace after deleting the final experiment', async () => {
    const user = userEvent.setup()

    const experiment = makeExperiment()

    await renderLoadedPage([experiment])

    deleteExperiment.mockResolvedValueOnce(
      undefined,
    )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([]),
    )

    await openDeleteDialog(
      user,
      experiment,
    )

    await user.click(getConfirmButton())

    expect(
      await screen.findByRole('heading', {
        name: 'No experiments yet',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('article'),
    ).not.toBeInTheDocument()
  })


  it('corrects pagination after deleting the final experiment on a page', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage(
        makeExperiments(),
        { total: 21 },
      )

    const finalExperiment = makeExperiment({
      name: 'Final experiment on page two',
    })

    listExperiments.mockResolvedValueOnce(
      makeExperimentList(
        [finalExperiment],
        {
          total: 21,
          offset: 20,
        },
      ),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Next experiment page',
      }),
    )

    await screen.findByRole('article', {
      name: finalExperiment.name,
    })

    deleteExperiment.mockResolvedValueOnce(
      undefined,
    )

    listExperiments
      .mockResolvedValueOnce(
        makeExperimentList([], {
          total: 20,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeExperimentList(experiments, {
          total: 20,
          offset: 0,
        }),
      )

    await openDeleteDialog(
      user,
      finalExperiment,
    )

    await user.click(getConfirmButton())

    expect(
      await screen.findByText('Page 1 of 1'),
    ).toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(4)

    expect(
      listExperiments,
    ).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })
})


// ============================================================
// Pending deletion protection
// ============================================================

describe('Pending experiment deletion', () => {
  it('disables confirmation and cancellation while deleting', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    const deferred = createDeferred()

    deleteExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    const dialog = await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    expect(
      within(dialog).getByRole('button', {
        name: 'Processing...',
      }),
    ).toBeDisabled()

    expect(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    ).toBeDisabled()

    expect(
      getExperimentCard(experiments[0]),
    ).toBeInTheDocument()

    await act(async () => {
      deferred.resolve()
    })

    await screen.findByText(
      `Experiment "${experiments[0].name}" deleted successfully.`,
    )
  })


  it('prevents duplicate deletion requests', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { experiments } =
      await renderLoadedPage()

    const deferred = createDeferred()

    deleteExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    await user.click(
      screen.getByRole('button', {
        name: 'Processing...',
      }),
    )

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(1)

    await act(async () => {
      deferred.resolve()
    })
  })


  it('disables conflicting workspace actions during deletion', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage(
        makeExperiments(),
        { total: 21 },
      )

    const deferred = createDeferred()

    deleteExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    expect(
      screen.getByRole('button', {
        name: 'New experiment',
        hidden: true,
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Refresh',
        hidden: true,
      }),
    ).toBeDisabled()

    for (const experiment of experiments) {
      const card = screen.getByRole(
        'article',
        {
          name: experiment.name,
          hidden: true,
        },
      )

      for (const button of within(card)
        .getAllByRole('button', {
          hidden: true,
        })) {
        expect(button).toBeDisabled()
      }
    }

    expect(
      screen.getByRole('button', {
        name: 'Next experiment page',
        hidden: true,
      }),
    ).toBeDisabled()

    await act(async () => {
      deferred.resolve()
    })
  })
})


// ============================================================
// Deletion error handling
// ============================================================

describe('Experiment deletion error handling', () => {
  it.each([
    'Experiment has active training runs.',
    'Experiment has registered models.',
  ])(
    'preserves the experiment when deletion conflicts: %s',
    async (detail) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      deleteExperiment.mockRejectedValueOnce(
        makeApiError(409, detail),
      )

      const dialog = await openDeleteDialog(
        user,
        experiments[0],
      )

      await user.click(getConfirmButton())

      expect(
        await within(dialog).findByText(detail),
      ).toBeInTheDocument()

      expect(dialog).toBeInTheDocument()

      expect(
        getConfirmButton(),
      ).toBeEnabled()

      expect(
        listExperiments,
      ).toHaveBeenCalledTimes(1)
    },
  )


  it.each([
    400,
    401,
    403,
    422,
    429,
  ])(
    'displays a recoverable deletion error for HTTP %i',
    async (status) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      const detail =
        'Deletion request was rejected.'

      deleteExperiment.mockRejectedValueOnce(
        makeApiError(status, detail),
      )

      const dialog = await openDeleteDialog(
        user,
        experiments[0],
      )

      await user.click(getConfirmButton())

      expect(
        await within(dialog).findByText(detail),
      ).toBeInTheDocument()

      expect(
        getConfirmButton(),
      ).toBeEnabled()

      expect(
        listExperiments,
      ).toHaveBeenCalledTimes(1)
    },
  )


  it('refreshes the collection when the experiment no longer exists', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    deleteExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        'The experiment is no longer available.',
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('article', {
        name: experiments[1].name,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(2)
  })


  it.each([
    500,
    502,
    503,
    504,
  ])(
    'refreshes after an uncertain deletion outcome: HTTP %i',
    async (status) => {
      const user = userEvent.setup()

      const { experiments } =
        await renderLoadedPage()

      deleteExperiment.mockRejectedValueOnce(
        makeApiError(
          status,
          'Internal backend details',
        ),
      )

      listExperiments.mockResolvedValueOnce(
        makeExperimentList(experiments),
      )

      await openDeleteDialog(
        user,
        experiments[0],
      )

      await user.click(getConfirmButton())

      expect(
        await screen.findByText(
          /Deletion could not be confirmed/,
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByText(
          /Internal backend details/,
        ),
      ).not.toBeInTheDocument()

      expect(
        screen.queryByRole('dialog'),
      ).not.toBeInTheDocument()

      expect(
        listExperiments,
      ).toHaveBeenCalledTimes(2)
    },
  )


  it('refreshes after a network failure during deletion', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    deleteExperiment.mockRejectedValueOnce({
      isAxiosError: true,
      code: 'ERR_NETWORK',
    })

    listExperiments.mockResolvedValueOnce(
      makeExperimentList(experiments),
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        /Deletion could not be confirmed/,
      ),
    ).toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(2)
  })


  it('allows deletion to be retried after a recoverable failure', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    deleteExperiment
      .mockRejectedValueOnce(
        makeApiError(
          429,
          'Please retry later.',
        ),
      )
      .mockResolvedValueOnce(undefined)

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    await screen.findByText(
      'Please retry later.',
    )

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        `Experiment "${experiments[0].name}" deleted successfully.`,
      ),
    ).toBeInTheDocument()

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(2)
  })
})


// ============================================================
// Request lifecycle
// ============================================================

describe('Experiment management request lifecycle', () => {
  it('cancels a pending list request on unmount', async () => {
    const deferred = createDeferred()

    listExperiments.mockReturnValueOnce(
      deferred.promise,
    )

    const { unmount } = renderPage()

    await waitForListRequest(1)

    const signal =
      listExperiments.mock.calls[0][0].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      deferred.resolve(
        makeExperimentList(),
      )
    })
  })


  it('cancels a pending deletion request on unmount', async () => {
    const user = userEvent.setup()

    const {
      experiments,
      unmount,
    } = await renderLoadedPage()

    const deferred = createDeferred()

    deleteExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    await waitFor(() => {
      expect(
        deleteExperiment,
      ).toHaveBeenCalledTimes(1)
    })

    const [, options] =
      deleteExperiment.mock.calls[0]

    expect(
      options.signal.aborted,
    ).toBe(false)

    unmount()

    expect(
      options.signal.aborted,
    ).toBe(true)

    await act(async () => {
      deferred.resolve()
    })

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(1)
  })


  it('ignores a deletion failure received after unmount', async () => {
    const user = userEvent.setup()

    const {
      experiments,
      unmount,
    } = await renderLoadedPage()

    const deferred = createDeferred()

    deleteExperiment.mockReturnValueOnce(
      deferred.promise,
    )

    await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    unmount()

    await act(async () => {
      deferred.reject(
        makeApiError(500),
      )
    })

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(1)
  })
})

describe('Experiment deletion after session renewal', () => {
  it('requires explicit confirmation after session renewal', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    deleteExperiment.mockRejectedValueOnce(
      new RequestRetryRequiredError(),
    )

    const dialog = await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(
      'Your session has been renewed. Please submit the request again.',
    )

    expect(dialog).toBeInTheDocument()

    expect(
      getConfirmButton(),
    ).toBeEnabled()

    expect(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    ).toBeEnabled()

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(1)
  })


  it('deletes the experiment after explicit reconfirmation', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    const selected = experiments[0]

    deleteExperiment
      .mockRejectedValueOnce(
        new RequestRetryRequiredError(),
      )
      .mockResolvedValueOnce(undefined)

    listExperiments.mockResolvedValueOnce(
      makeExperimentList([experiments[1]]),
    )

    const dialog = await openDeleteDialog(
      user,
      selected,
    )

    await user.click(getConfirmButton())

    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(
      'Your session has been renewed.',
    )

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(1)

    await user.click(getConfirmButton())

    expect(
      await screen.findByText(
        `Experiment "${selected.name}" deleted successfully.`,
      ),
    ).toBeInTheDocument()

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(2)

    expect(
      deleteExperiment,
    ).toHaveBeenNthCalledWith(
      1,
      selected.id,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      deleteExperiment,
    ).toHaveBeenNthCalledWith(
      2,
      selected.id,
      {
        signal: expect.any(AbortSignal),
      },
    )

    const firstSignal =
      deleteExperiment.mock.calls[0][1].signal

    const secondSignal =
      deleteExperiment.mock.calls[1][1].signal

    expect(secondSignal).not.toBe(firstSignal)

    expect(
      await screen.findByRole('article', {
        name: experiments[1].name,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('article', {
        name: selected.name,
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(2)
  })


  it('allows deletion to be cancelled after session renewal', async () => {
    const user = userEvent.setup()

    const { experiments } =
      await renderLoadedPage()

    deleteExperiment.mockRejectedValueOnce(
      new RequestRetryRequiredError(),
    )

    const dialog = await openDeleteDialog(
      user,
      experiments[0],
    )

    await user.click(getConfirmButton())

    await within(dialog).findByRole('alert')

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()

    expect(
      getExperimentCard(experiments[0]),
    ).toBeInTheDocument()

    expect(
      deleteExperiment,
    ).toHaveBeenCalledTimes(1)

    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(1)

    const reopenedDialog =
      await openDeleteDialog(
        user,
        experiments[0],
      )

    expect(
      within(reopenedDialog).queryByRole('alert'),
    ).not.toBeInTheDocument()

    expect(
      getConfirmButton(),
    ).toBeEnabled()
  })
})
