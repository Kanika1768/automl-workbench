
import {
  afterEach,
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
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { AppRoutes } from './AppRoutes'
import { AuthContext } from '../context/AuthContext'
import {
  getDataset,
  listDatasets,
} from '../api/datasets'
import {
  getDatasetAnalysis,
} from '../api/analysis'

import {
  DATASET_ID,
  makeDataset,
  makeDatasetList,
} from '../test/datasetFixtures'

import {
  makeAnalysis,
} from '../test/analysisFixtures'

import {
  getExperiment,
  listExperiments,
} from '../api/experiments'

import {
  getRegisteredModel,
  listRegisteredModels,
} from '../api/registeredModels'

import {
  EXPERIMENT_ID,
  makeExperiment,
  makeExperimentList,
} from '../test/experimentFixtures'

vi.mock('../api/datasets', async (importOriginal) => ({
  ...await importOriginal(),
  getDataset: vi.fn(),
  listDatasets: vi.fn(async () => ({
    datasets: [],
    total: 0,
    limit: 20,
    offset: 0,
  })),
}))


vi.mock('../api/analysis', async (importOriginal) => ({
  ...await importOriginal(),
  getDatasetAnalysis: vi.fn(),
}))
vi.mock('../api/experiments', async (importOriginal) => ({
  ...await importOriginal(),

  getExperiment: vi.fn(),

  listExperiments: vi.fn(async () => ({
    experiments: [],
    total: 0,
    limit: 20,
    offset: 0,
  })),
}))
vi.mock('../api/registeredModels', async (importOriginal) => ({
  ...await importOriginal(),

  getRegisteredModel: vi.fn(),

  listRegisteredModels: vi.fn(async () => ({
    models: [],
    total: 0,
    limit: 20,
    offset: 0,
  })),
}))

vi.mock('../hooks/useDashboard', () => ({
  useDashboard: () => ({
    data: null,
    status: 'loading',
    error: null,
    reload: vi.fn(),
    isLoading: true,
    isSuccess: false,
    isError: false,
  }),
}))

const dialogPrototype = HTMLDialogElement.prototype

const originalShowModal = Object.getOwnPropertyDescriptor(
  dialogPrototype,
  'showModal',
)

const originalClose = Object.getOwnPropertyDescriptor(
  dialogPrototype,
  'close',
)

let mediaQuery

beforeEach(() => {
  mediaQuery = {
    matches: false,
    media: '(min-width: 1024px)',
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }

  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => mediaQuery),
  )

  Object.defineProperty(dialogPrototype, 'showModal', {
    configurable: true,
    writable: true,
    value: vi.fn(function () {
      this.setAttribute('open', '')
    }),
  })

  Object.defineProperty(dialogPrototype, 'close', {
    configurable: true,
    writable: true,
    value: vi.fn(function () {
      this.removeAttribute('open')
    }),
  })
})

afterEach(() => {
  if (originalShowModal) {
    Object.defineProperty(
      dialogPrototype,
      'showModal',
      originalShowModal,
    )
  } else {
    delete dialogPrototype.showModal
  }

  if (originalClose) {
    Object.defineProperty(
      dialogPrototype,
      'close',
      originalClose,
    )
  } else {
    delete dialogPrototype.close
  }

  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})


function renderApplication(
  path = '/',
  authOverrides = {},
) {
  const auth = {
    user: {
      id: 'test-user-id',
      full_name: 'Test User',
      email: 'test@example.com',
      is_active: true,
    },

    status: 'authenticated',
    error: null,
    isAuthenticated: true,
    isInitializing: false,

    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    clearError: vi.fn(),

    ...authOverrides,
  }

  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}


function getDesktopSidebar() {
  return screen.getByRole('complementary', {
    name: 'Desktop workspace sidebar',
  })
}

function getDesktopNavigation() {
  return within(getDesktopSidebar()).getByRole(
    'navigation',
    {
      name: 'Workspace navigation',
    },
  )
}

function getBreadcrumb() {
  return screen.getByRole('navigation', {
    name: 'Breadcrumb',
  })
}

describe('Application routing', () => {
  it.each([
    ['/', 'Overview'],
    ['/datasets', 'Datasets'],
    ['/experiments', 'Experiments'],
    ['/models', 'Model Registry'],
    ['/predictions', 'Predictions'],
  ])('renders the correct page for %s', async (path, title) => {
    renderApplication(path)

    expect(
      await within(screen.getByRole('main')).findByRole(
        'heading',
        {
          name: title,
          level: 1,
        },
      ),
    ).toBeInTheDocument()
  })


it('renders the shared workspace layout', () => {
  renderApplication()

  expect(getDesktopSidebar()).toBeInTheDocument()

  const topbar = getBreadcrumb().closest('header')

  expect(topbar).toBeInTheDocument()

  expect(
    within(topbar).getByRole('button', {
      name: 'Collapse sidebar',
    }),
  ).toBeInTheDocument()

  expect(
    within(topbar).getByRole('button', {
      name: 'Open navigation',
    }),
  ).toBeInTheDocument()

  expect(screen.getByRole('main')).toBeInTheDocument()
})


  it('provides a skip link to the main content', () => {
    renderApplication()

    expect(
      screen.getByRole('link', {
        name: 'Skip to main content',
      }),
    ).toHaveAttribute('href', '#main-content')

    expect(screen.getByRole('main')).toHaveAttribute(
      'id',
      'main-content',
    )

    expect(screen.getByRole('main')).toHaveAttribute(
      'tabindex',
      '-1',
    )
  })

  it('navigates between workspace pages', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Datasets' },
      ),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Datasets',
        level: 1,
      }),
    ).toBeInTheDocument()

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Experiments' },
      ),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Experiments',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('updates the breadcrumb after navigation', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Model Registry' },
      ),
    )

    expect(
      within(getBreadcrumb()).getByText('Model Registry'),
    ).toHaveAttribute('aria-current', 'page')
  })

  it('updates the active sidebar destination', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Predictions' },
      ),
    )

    expect(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Predictions' },
      ),
    ).toHaveAttribute('aria-current', 'page')

    expect(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Overview' },
      ),
    ).not.toHaveAttribute('aria-current')
  })

  it('navigates through the overview primary action', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('link', {
        name: 'Manage datasets',
      }),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Datasets',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('renders the not found page for unknown routes', () => {
    renderApplication('/invalid-page')

    expect(
      screen.getByRole('heading', {
        name: 'Page not found',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('returns to overview from the not found page', async () => {
    const user = userEvent.setup()

    renderApplication('/invalid-page')

    await user.click(
      screen.getByRole('link', {
        name: 'Back to overview',
      }),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Overview',
        level: 1,
      }),
    ).toBeInTheDocument()
  })
})

describe('Workspace layout interactions', () => {
  it('collapses and expands the desktop sidebar', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Collapse sidebar',
      }),
    )

    expect(getDesktopSidebar()).toHaveClass('w-20')

    await user.click(
      screen.getByRole('button', {
        name: 'Expand sidebar',
      }),
    )

    expect(getDesktopSidebar()).toHaveClass('w-64')
  })

  it('preserves collapsed state during navigation', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Collapse sidebar',
      }),
    )

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        { name: 'Experiments' },
      ),
    )

    expect(getDesktopSidebar()).toHaveClass('w-20')

    expect(
      screen.getByRole('heading', {
        name: 'Experiments',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('opens the mobile navigation drawer', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    expect(
      screen.getByRole('dialog', {
        name: 'Mobile workspace navigation',
      }),
    ).toHaveAttribute('open')
  })

  it('closes the mobile drawer using its close button', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    await user.click(
      within(screen.getByRole('dialog')).getByRole(
        'button',
        { name: 'Close navigation' },
      ),
    )

    expect(
      document.getElementById('mobile-sidebar'),
    ).not.toHaveAttribute('open')
  })

  it('closes the drawer after mobile navigation', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    await user.click(
      within(screen.getByRole('dialog')).getByRole(
        'link',
        { name: 'Datasets' },
      ),
    )

    expect(
      document.getElementById('mobile-sidebar'),
    ).not.toHaveAttribute('open')

    expect(
      screen.getByRole('heading', {
        name: 'Datasets',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('closes the mobile drawer at the desktop breakpoint', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    const listener =
      mediaQuery.addEventListener.mock.calls.find(
        ([event]) => event === 'change',
      )[1]

    act(() => {
      mediaQuery.matches = true
      listener({ matches: true })
    })

    expect(
      document.getElementById('mobile-sidebar'),
    ).not.toHaveAttribute('open')
  })

  it('registers the responsive breakpoint listener', () => {
    renderApplication()

    expect(window.matchMedia).toHaveBeenCalledWith(
      '(min-width: 1024px)',
    )

    expect(
      mediaQuery.addEventListener,
    ).toHaveBeenCalledWith(
      'change',
      expect.any(Function),
    )
  })

  it('removes the breakpoint listener on unmount', () => {
    const { unmount } = renderApplication()

    const listener =
      mediaQuery.addEventListener.mock.calls.find(
        ([event]) => event === 'change',
      )[1]

    unmount()

    expect(
      mediaQuery.removeEventListener,
    ).toHaveBeenCalledWith('change', listener)
  })
})


describe('Authentication routing', () => {
  it.each([
    '/',
    '/datasets',
    '/experiments',
    '/models',
    '/predictions',
  ])('protects the workspace route %s', (path) => {
    renderApplication(path, {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()
  })


  it.each([
    '/login',
    '/register',
  ])('redirects authenticated users from %s', (path) => {
    renderApplication(path)

    expect(
      screen.getByRole('heading', {
        name: 'Overview',
        level: 1,
      }),
    ).toBeInTheDocument()
  })


  it('renders the registration page for unauthenticated users', () => {
    renderApplication('/register', {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Create your account',
      }),
    ).toBeInTheDocument()
  })
})


describe('Authenticated workspace profile', () => {
  it('displays the authenticated user details', () => {
    renderApplication()

    const sidebar = within(getDesktopSidebar())

    expect(
      sidebar.getByText('Test User'),
    ).toBeInTheDocument()

    expect(
      sidebar.getByText('test@example.com'),
    ).toBeInTheDocument()

    expect(
      sidebar.getByText('TU'),
    ).toBeInTheDocument()
  })


  it('calls logout from the desktop sidebar', async () => {
    const user = userEvent.setup()

    const logout = vi.fn().mockResolvedValue(undefined)

    renderApplication('/', { logout })

    await user.click(
      within(getDesktopSidebar()).getByRole(
        'button',
        { name: 'Sign out' },
      ),
    )

    expect(logout).toHaveBeenCalledTimes(1)
  })


  it('retains accessible logout in collapsed mode', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Collapse sidebar',
      }),
    )

    const sidebar = within(getDesktopSidebar())

    expect(
      sidebar.getByRole('button', {
        name: 'Sign out',
      }),
    ).toBeInTheDocument()

    expect(
      sidebar.queryByText('test@example.com'),
    ).not.toBeInTheDocument()
  })


  it('displays the authenticated profile in mobile navigation', async () => {
    const user = userEvent.setup()

    renderApplication()

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    const drawer = within(screen.getByRole('dialog'))

    expect(
      drawer.getByText('Test User'),
    ).toBeInTheDocument()

    expect(
      drawer.getByText('test@example.com'),
    ).toBeInTheDocument()

    expect(
      drawer.getByRole('button', {
        name: 'Sign out',
      }),
    ).toBeInTheDocument()
  })


  it('calls logout from mobile navigation', async () => {
    const user = userEvent.setup()

    const logout = vi.fn().mockResolvedValue(undefined)

    renderApplication('/', { logout })

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    await user.click(
      within(screen.getByRole('dialog')).getByRole(
        'button',
        { name: 'Sign out' },
      ),
    )

    expect(logout).toHaveBeenCalledTimes(1)
  })
})

describe('Authentication return-path safety', () => {
  it.each([
    '/LOGIN',
    '/Register',
    '/login/',
    '/REGISTER/',
    '//external.example.com',
    'https://external.example.com',
  ])('rejects unsafe return path %s', (from) => {
    renderApplication({
      pathname: '/login',
      state: { from },
    })

    expect(
      screen.getByRole('heading', {
        name: 'Overview',
        level: 1,
      }),
    ).toBeInTheDocument()
  })


  it('preserves a valid workspace return path', () => {
    renderApplication({
      pathname: '/login',
      state: {
        from: '/datasets',
      },
    })

    expect(
      screen.getByRole('heading', {
        name: 'Datasets',
        level: 1,
      }),
    ).toBeInTheDocument()
  })
})

describe('Authentication form submission', () => {
  const unauthenticated = {
    user: null,
    status: 'unauthenticated',
    isAuthenticated: false,
  }


  it('submits valid login credentials', async () => {
    const user = userEvent.setup()

    const login = vi.fn().mockResolvedValue(undefined)

    renderApplication('/login', {
      ...unauthenticated,
      login,
    })

    await user.type(
      screen.getByLabelText(/email address/i),
      'test@example.com',
    )

    await user.type(
      screen.getByLabelText(/^password/i, {
        selector: 'input',
      }),
      'ExamplePassword123!',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Sign in',
      }),
    )

    expect(login).toHaveBeenCalledTimes(1)

    expect(login).toHaveBeenCalledWith({
      email: 'test@example.com',
      password: 'ExamplePassword123!',
    })
  })


  async function fillRegistrationForm(
    user,
    password,
    confirmPassword,
  ) {
    await user.type(
      screen.getByLabelText(/full name/i),
      'Test User',
    )

    await user.type(
      screen.getByLabelText(/email address/i),
      'test@example.com',
    )

    await user.type(
      screen.getByLabelText(/^password/i, {
        selector: 'input',
      }),
      password,
    )

    await user.type(
      screen.getByLabelText(/confirm password/i, {
        selector: 'input',
      }),
      confirmPassword,
    )
  }


  it('rejects mismatched registration passwords', async () => {
    const user = userEvent.setup()

    const register = vi.fn()

    renderApplication('/register', {
      ...unauthenticated,
      register,
    })

    await fillRegistrationForm(
      user,
      'ExamplePassword123!',
      'DifferentPassword123!',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Create account',
      }),
    )

    expect(
      screen.getByText('Passwords do not match.')
    ).toBeInTheDocument()

    expect(register).not.toHaveBeenCalled()
  })


  it('rejects short registration passwords', async () => {
    const user = userEvent.setup()

    const register = vi.fn()

    renderApplication('/register', {
      ...unauthenticated,
      register,
    })

    await fillRegistrationForm(
      user,
      'Short123!',
      'Short123!',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Create account',
      }),
    )

    expect(register).not.toHaveBeenCalled()
  })


  it('submits valid registration details', async () => {
    const user = userEvent.setup()

    const register = vi.fn()
      .mockResolvedValue(undefined)

    renderApplication('/register', {
      ...unauthenticated,
      register,
    })

    await fillRegistrationForm(
      user,
      'ExamplePassword123!',
      'ExamplePassword123!',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Create account',
      }),
    )

    expect(register).toHaveBeenCalledTimes(1)

    expect(register).toHaveBeenCalledWith({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'ExamplePassword123!',
    })

    expect(
      await screen.findByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()
  })
})
describe('Dataset analysis routing', () => {
  const analysisPath =
    `/datasets/${DATASET_ID}/analysis`

  beforeEach(() => {
    getDataset.mockReset()
    getDatasetAnalysis.mockReset()

    getDataset.mockResolvedValue(
      makeDataset(),
    )

    getDatasetAnalysis.mockResolvedValue(
      makeAnalysis(),
    )
  })

  it('renders the analysis workspace for authenticated users', async () => {
    renderApplication(analysisPath)

    expect(
      await screen.findByRole('navigation', {
        name: 'Analysis sections',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('heading', {
        name: 'customer_churn',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      getDataset,
    ).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('renders analysis inside the protected workspace layout', async () => {
    renderApplication(analysisPath)

    const main = screen.getByRole('main')

    expect(
      await within(main).findByRole(
        'navigation',
        {
          name: 'Analysis sections',
        },
      ),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getBreadcrumb(),
    ).toBeInTheDocument()
  })

  it('redirects unauthenticated users to login', () => {
    renderApplication(analysisPath, {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('does not request dataset data during authentication initialization', () => {
    renderApplication(analysisPath, {
      user: null,
      status: 'initializing',
      isAuthenticated: false,
      isInitializing: true,
    })

    expect(
      screen.queryByRole('navigation', {
        name: 'Analysis sections',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('handles invalid dataset identifiers inside the workspace', async () => {
    renderApplication(
      '/datasets/invalid-id/analysis',
    )

    expect(
      await screen.findByText(
        'Invalid dataset ID',
      ),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('provides navigation back to the dataset workspace', async () => {
    const user = userEvent.setup()

    renderApplication(analysisPath)

    await screen.findByRole('navigation', {
      name: 'Analysis sections',
    })

    await user.click(
      screen.getByRole('link', {
        name: 'Back to datasets',
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Datasets',
        level: 1,
      }),
    ).toBeInTheDocument()
  })
})

describe('Experiment details routing', () => {
  const experimentPath =
    `/experiments/${EXPERIMENT_ID}`


  beforeEach(() => {
    getExperiment.mockReset()
    getDataset.mockReset()
    listExperiments.mockReset()

    getExperiment.mockResolvedValue(
      makeExperiment(),
    )

    getDataset.mockResolvedValue(
      makeDataset(),
    )

    listExperiments.mockResolvedValue(
      makeExperimentList(),
    )
  })


  it('renders the experiment details workspace for authenticated users', async () => {
    renderApplication(experimentPath)

    expect(
      await screen.findByRole('heading', {
        name: 'Customer churn classification',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('region', {
        name: 'Experiment configuration',
      }),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('renders experiment details inside the protected workspace layout', async () => {
    renderApplication(experimentPath)

    const main = screen.getByRole('main')

    expect(
      await within(main).findByRole(
        'region',
        {
          name: 'Experiment configuration',
        },
      ),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getBreadcrumb(),
    ).toBeInTheDocument()
  })


  it('redirects unauthenticated users to login without retrieving experiment data', () => {
    renderApplication(experimentPath, {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('does not retrieve experiment data during authentication initialization', () => {
    renderApplication(experimentPath, {
      user: null,
      status: 'initializing',
      isAuthenticated: false,
      isInitializing: true,
    })

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('handles invalid experiment identifiers inside the workspace', async () => {
    renderApplication(
      '/experiments/invalid-id',
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Invalid experiment identifier',
      }),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })


  it('provides navigation back to the experiment collection', async () => {
    const user = userEvent.setup()

    renderApplication(experimentPath)

    await screen.findByRole('region', {
      name: 'Experiment configuration',
    })

    await user.click(
      screen.getByRole('button', {
        name: 'Back to experiments',
      }),
    )

    expect(
      await within(
        screen.getByRole('main'),
      ).findByRole('heading', {
        name: 'Experiments',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('article', {
        name: 'Customer churn classification',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()
  })


  it('opens experiment details from the saved experiment collection', async () => {
    const user = userEvent.setup()

    renderApplication('/experiments')

    const experimentCard =
      await screen.findByRole('article', {
        name: 'Customer churn classification',
      })

    await user.click(
      within(experimentCard).getByRole(
        'button',
        {
          name: 'View experiment Customer churn classification',
        },
      ),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Customer churn classification',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('region', {
        name: 'Experiment configuration',
      }),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })


  it('preserves workspace sidebar navigation from experiment details', async () => {
    const user = userEvent.setup()

    renderApplication(experimentPath)

    await screen.findByRole('region', {
      name: 'Experiment configuration',
    })

    await user.click(
      within(getDesktopNavigation()).getByRole(
        'link',
        {
          name: 'Overview',
        },
      ),
    )

    expect(
      await within(
        screen.getByRole('main'),
      ).findByRole('heading', {
        name: 'Overview',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Experiment configuration',
      }),
    ).not.toBeInTheDocument()
  })
})

describe('Experiment configuration routing', () => {
  const createPath = '/experiments/new'

  const editPath =
    `/experiments/${EXPERIMENT_ID}/edit`


  beforeEach(() => {
    getExperiment.mockReset()
    getDataset.mockReset()
    listDatasets.mockReset()
    listExperiments.mockReset()

    getExperiment.mockResolvedValue(
      makeExperiment(),
    )

    getDataset.mockResolvedValue(
      makeDataset(),
    )

    listDatasets.mockResolvedValue(
      makeDatasetList(),
    )

    listExperiments.mockResolvedValue(
      makeExperimentList(),
    )
  })


  it('renders the creation wizard inside the protected workspace', async () => {
    renderApplication(createPath)

    expect(
      await screen.findByRole('heading', {
        name: 'Create experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue('')

    expect(
      await screen.findByRole('radio', {
        name: /customer_churn/i,
      }),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()
  })


  it('renders the saved configuration in the experiment editor', async () => {
    renderApplication(editPath)

    expect(
      await screen.findByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue(
      'Customer churn classification',
    )

    expect(
      screen.getByRole('heading', {
        name: 'Edit experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      listDatasets,
    ).not.toHaveBeenCalled()
  })


  it.each([
    createPath,
    editPath,
  ])('protects the configuration route %s', (path) => {
    renderApplication(path, {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    expect(
      listDatasets,
    ).not.toHaveBeenCalled()
  })


  it.each([
    createPath,
    editPath,
  ])('does not load configuration data during authentication initialization for %s', (path) => {
    renderApplication(path, {
      user: null,
      status: 'initializing',
      isAuthenticated: false,
      isInitializing: true,
    })

    expect(
      screen.queryByRole('textbox', {
        name: 'Experiment name',
      }),
    ).not.toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()

    expect(
      listDatasets,
    ).not.toHaveBeenCalled()
  })


  it('opens the creation wizard from the experiment collection', async () => {
    const user = userEvent.setup()

    renderApplication('/experiments')

    await user.click(
      screen.getByRole('button', {
        name: 'New experiment',
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Create experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue('')
  })


  it('opens the editor from a saved experiment card', async () => {
    const user = userEvent.setup()

    renderApplication('/experiments')

    const experimentCard =
      await screen.findByRole('article', {
        name: 'Customer churn classification',
      })

    await user.click(
      within(experimentCard).getByRole(
        'button',
        {
          name: 'Edit experiment Customer churn classification',
        },
      ),
    )

    expect(
      await screen.findByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue(
      'Customer churn classification',
    )
  })


  it('opens the editor from the experiment details page', async () => {
    const user = userEvent.setup()

    renderApplication(
      `/experiments/${EXPERIMENT_ID}`,
    )

    await screen.findByRole('region', {
      name: 'Experiment configuration',
    })

    await user.click(
      screen.getByRole('button', {
        name: 'Edit configuration',
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Edit experiment',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('textbox', {
        name: 'Experiment name',
      }),
    ).toHaveValue(
      'Customer churn classification',
    )
  })


  it('rejects an invalid experiment identifier without retrieving data', async () => {
    renderApplication(
      '/experiments/invalid-id/edit',
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Invalid experiment identifier',
      }),
    ).toBeInTheDocument()

    expect(
      getExperiment,
    ).not.toHaveBeenCalled()

    expect(
      getDataset,
    ).not.toHaveBeenCalled()
  })
})
// ============================================================
// Registered model details routing
// ============================================================

describe('Registered model details routing', () => {
  const modelId =
    '11111111-1111-4111-8111-111111111111'

  const modelPath =
    `/models/${modelId}`


  it('renders the model details workspace for authenticated users', async () => {
    getRegisteredModel.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderApplication(modelPath)

    expect(
      await screen.findByText(
        'Loading registered model...',
      ),
    ).toBeInTheDocument()

    expect(
      getRegisteredModel,
    ).toHaveBeenCalledExactlyOnceWith(
      modelId,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('main'),
    ).toBeInTheDocument()

    expect(
      within(getBreadcrumb()).getByText(
        'Model Registry',
      ),
    ).toBeInTheDocument()
  })


  it('redirects unauthenticated users to login without retrieving model data', () => {
    renderApplication(modelPath, {
      user: null,
      status: 'unauthenticated',
      isAuthenticated: false,
    })

    expect(
      screen.getByRole('heading', {
        name: 'Welcome back',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()

    expect(
      getRegisteredModel,
    ).not.toHaveBeenCalled()
  })


  it('does not retrieve model data during authentication initialization', () => {
    renderApplication(modelPath, {
      user: null,
      status: 'initializing',
      isAuthenticated: false,
      isInitializing: true,
    })

    expect(
      getRegisteredModel,
    ).not.toHaveBeenCalled()

    expect(
      screen.queryByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).not.toBeInTheDocument()
  })


  it('handles invalid model identifiers inside the protected workspace', async () => {
    renderApplication('/models/invalid-id')

    expect(
      await screen.findByText(
        'Invalid model identifier',
      ),
    ).toBeInTheDocument()

    expect(
      getDesktopSidebar(),
    ).toBeInTheDocument()

    expect(
      getRegisteredModel,
    ).not.toHaveBeenCalled()
  })


  it('provides navigation back to the Model Registry', async () => {
    const user = userEvent.setup()

    renderApplication('/models/invalid-id')

    await user.click(
      await screen.findByRole('button', {
        name: 'Back to Model Registry',
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Model Registry',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      await screen.findByText(
        'No registered models yet',
      ),
    ).toBeInTheDocument()

    expect(
      listRegisteredModels,
    ).toHaveBeenCalled()
  })
})