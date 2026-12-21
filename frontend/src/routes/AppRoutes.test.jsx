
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

function renderApplication(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>,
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
  ])('renders the correct page for %s', (path, title) => {
    renderApplication(path)

    expect(
      within(screen.getByRole('main')).getByRole(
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
        name: 'Explore datasets',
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
