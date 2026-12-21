
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { MemoryRouter } from 'react-router-dom'

import { OverviewPage } from './OverviewPage'
import { AuthContext } from '../context/AuthContext'
import { getDashboardSummary } from '../api/dashboard'

import {
  makeEmptyDashboard,
  makePopulatedDashboard,
  createDeferred,
} from '../test/dashboardFixtures'


vi.mock('../api/dashboard', () => ({
  getDashboardSummary: vi.fn(),
}))


function renderOverview(user = {
  id: 'test-user',
  full_name: 'Test User',
  email: 'test@example.com',
  is_active: true,
}) {
  return render(
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: true,
      }}
    >
      <MemoryRouter>
        <OverviewPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}


async function getStatistics() {
  return screen.findByRole('region', {
    name: 'Workspace statistics',
  })
}


describe('OverviewPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()

    getDashboardSummary.mockResolvedValue(
      makePopulatedDashboard(),
    )
  })

  it('renders the page heading', async () => {
    renderOverview()

    expect(
      screen.getByRole('heading', {
        name: 'Overview',
        level: 1,
      }),
    ).toBeInTheDocument()

    await getStatistics()
  })

  it('displays a personalized welcome message', async () => {
    renderOverview({
      full_name: '  Kanika Gadiya  ',
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome, Kanika',
      }),
    ).toBeInTheDocument()

    await getStatistics()
  })

  it('supports a fallback welcome message', async () => {
    renderOverview(null)

    expect(
      screen.getByRole('heading', {
        name: 'Welcome to AutoML Workbench',
      }),
    ).toBeInTheDocument()

    await getStatistics()
  })

  it('renders the loading state', () => {
    const request = createDeferred()

    getDashboardSummary.mockReturnValue(
      request.promise,
    )

    renderOverview()

    expect(
      screen.getByText('Loading dashboard...'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Refresh dashboard',
      }),
    ).toBeDisabled()

    expect(
      screen.queryByRole('region', {
        name: 'Workspace statistics',
      }),
    ).not.toBeInTheDocument()
  })

  it('renders all four statistics cards', async () => {
    renderOverview()

    const statistics = await getStatistics()

    for (const name of [
      'Datasets',
      'Experiments',
      'Training runs',
      'Registered models',
    ]) {
      expect(
        within(statistics).getByRole('heading', {
          name,
        }),
      ).toBeInTheDocument()
    }

    expect(
      within(statistics).getAllByText('1', {
        exact: true,
      }),
    ).toHaveLength(4)
  })

  it('renders zero counts for an empty workspace', async () => {
    getDashboardSummary.mockResolvedValue(
      makeEmptyDashboard(),
    )

    renderOverview()

    const statistics = await getStatistics()

    expect(
      within(statistics).getAllByText('0', {
        exact: true,
      }),
    ).toHaveLength(4)
  })

  it('renders all empty resource states', async () => {
    getDashboardSummary.mockResolvedValue(
      makeEmptyDashboard(),
    )

    renderOverview()

    await getStatistics()

    expect(
      screen.getByText('No datasets yet'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('No experiments yet'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('No registered models yet'),
    ).toBeInTheDocument()

    expect(
      screen.getByText(/No training runs yet/),
    ).toBeInTheDocument()
  })

  it('renders recent dataset metadata', async () => {
    renderOverview()

    await getStatistics()

    expect(
      screen.getAllByText('iris_prediction_test'),
    ).toHaveLength(2)

    expect(
      screen.getByText('150 rows · 5 columns'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('3.79 KiB'),
    ).toBeInTheDocument()
  })

  it('renders recent experiment information', async () => {
    renderOverview()

    await getStatistics()

    expect(
      screen.getAllByText('Iris Classification'),
    ).toHaveLength(2)

    expect(
      screen.getAllByText('Succeeded'),
    ).toHaveLength(2)
  })

  it('renders the not-started experiment status', async () => {
    const summary = makePopulatedDashboard()

    summary.recent_experiments[0].status =
      'not_started'

    summary.recent_experiments[0].latest_run_id =
      null

    getDashboardSummary.mockResolvedValue(summary)

    renderOverview()

    expect(
      await screen.findByText('Not started'),
    ).toBeInTheDocument()
  })

  it('renders the registered model metadata', async () => {
    renderOverview()

    expect(
      await screen.findByText(
        'Support Vector Machine',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Version 1 · Macro F1'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('96.65%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('CV score'),
    ).toBeInTheDocument()
  })

  it('renders the single-status training distribution', async () => {
    renderOverview()

    await getStatistics()

    expect(
      screen.getByText('Total training runs: 1'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('100.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getAllByText('0.00%'),
    ).toHaveLength(3)
  })

  it('renders a mixed training distribution', async () => {
    const summary = makePopulatedDashboard()

    summary.statistics.total_training_runs = 8

    summary.training_run_counts = {
      succeeded: 4,
      running: 2,
      pending: 1,
      failed: 1,
    }

    getDashboardSummary.mockResolvedValue(summary)

    renderOverview()

    await getStatistics()

    expect(
      screen.getByText('Total training runs: 8'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('50.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('25.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getAllByText('12.50%'),
    ).toHaveLength(2)
  })

  it('renders zero-run percentages safely', async () => {
    getDashboardSummary.mockResolvedValue(
      makeEmptyDashboard(),
    )

    renderOverview()

    await getStatistics()

    expect(
      screen.getAllByText('0.00%'),
    ).toHaveLength(4)

    expect(
      screen.queryByText(/NaN|Infinity/),
    ).not.toBeInTheDocument()
  })

  it('renders the error state', async () => {
    getDashboardSummary.mockRejectedValue(
      new Error('Private failure'),
    )

    renderOverview()

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Unable to load dashboard',
    )

    expect(
      screen.getByText(
        'Something went wrong. Please try again.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Private failure'),
    ).not.toBeInTheDocument()
  })

  it('retries after a failed dashboard request', async () => {
    const user = userEvent.setup()

    getDashboardSummary
      .mockRejectedValueOnce(new Error('Failure'))
      .mockResolvedValueOnce(
        makePopulatedDashboard(),
      )

    renderOverview()

    const retryButton = await screen.findByRole(
      'button',
      {
        name: 'Try again',
      },
    )

    await user.click(retryButton)

    await getStatistics()

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()

    expect(getDashboardSummary).toHaveBeenCalledTimes(2)
  })

  it('refreshes dashboard data', async () => {
    const user = userEvent.setup()

    getDashboardSummary
      .mockResolvedValueOnce(
        makePopulatedDashboard(),
      )
      .mockResolvedValueOnce(
        makeEmptyDashboard(),
      )

    renderOverview()

    await getStatistics()

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh dashboard',
      }),
    )

    await waitFor(() => {
      expect(
        screen.getByText('No datasets yet'),
      ).toBeInTheDocument()
    })

    expect(getDashboardSummary).toHaveBeenCalledTimes(2)
  })

  it('provides correct workspace action destinations', async () => {
    renderOverview()

    expect(
      screen.getByRole('link', {
        name: 'Manage datasets',
      }),
    ).toHaveAttribute('href', '/datasets')

    expect(
      screen.getByRole('link', {
        name: 'Explore experiments',
      }),
    ).toHaveAttribute('href', '/experiments')

    const statistics = await getStatistics()

    expect(
      within(statistics).getByRole('link', {
        name: 'View models',
      }),
    ).toHaveAttribute('href', '/models')
  })
})
