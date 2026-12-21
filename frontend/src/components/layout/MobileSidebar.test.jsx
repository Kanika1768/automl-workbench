
import {
  afterEach,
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
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { MobileSidebar } from './MobileSidebar'
import { AuthContext } from '../../context/AuthContext'


const dialogPrototype = HTMLDialogElement.prototype

const originalShowModal = Object.getOwnPropertyDescriptor(
  dialogPrototype,
  'showModal',
)

const originalClose = Object.getOwnPropertyDescriptor(
  dialogPrototype,
  'close',
)


beforeEach(() => {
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

  vi.restoreAllMocks()
})


function renderSidebar({
  open = true,
  onClose = vi.fn(),
} = {}) {
  const auth = {
    user: {
      id: 'test-user-id',
      full_name: 'Test User',
      email: 'test@example.com',
      is_active: true,
    },
    status: 'authenticated',
    isAuthenticated: true,
    logout: vi.fn().mockResolvedValue(undefined),
  }

  function TestWrapper({ children }) {
    return (
      <AuthContext.Provider value={auth}>
        <MemoryRouter>
          {children}
        </MemoryRouter>
      </AuthContext.Provider>
    )
  }

  return render(
    <MobileSidebar
      open={open}
      onClose={onClose}
    />,
    {
      wrapper: TestWrapper,
    },
  )
}


describe('MobileSidebar', () => {
  it('remains closed when open is false', () => {
    renderSidebar({ open: false })

    expect(
      document.getElementById('mobile-sidebar'),
    ).not.toHaveAttribute('open')
  })

  it('opens the native dialog when requested', () => {
    renderSidebar()

    expect(
      screen.getByRole('dialog', {
        name: 'Mobile workspace navigation',
      }),
    ).toHaveAttribute('open')
  })

  it('closes the dialog when the open prop changes', () => {
    const onClose = vi.fn()

    const { rerender } = renderSidebar({ onClose })

    rerender(
      <MobileSidebar
        open={false}
        onClose={onClose}
      />,
    )

    expect(
      document.getElementById('mobile-sidebar'),
    ).not.toHaveAttribute('open')
  })

  it('renders all five navigation destinations', () => {
    renderSidebar()

    const navigation = within(
      screen.getByRole('dialog'),
    ).getByRole('navigation', {
      name: 'Workspace navigation',
    })

    expect(
      within(navigation).getAllByRole('link'),
    ).toHaveLength(5)
  })

  it('invokes onClose when the close button is clicked', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    renderSidebar({ onClose })

    await user.click(
      screen.getByRole('button', {
        name: 'Close navigation',
      }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('invokes onClose when a destination is selected', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    renderSidebar({ onClose })

    await user.click(
      screen.getByRole('link', {
        name: 'Datasets',
      }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('handles the native dialog cancel event', () => {
    const onClose = vi.fn()

    renderSidebar({ onClose })

    const event = new Event('cancel', {
      bubbles: true,
      cancelable: true,
    })

    fireEvent(screen.getByRole('dialog'), event)

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('requests dismissal when the dialog backdrop is clicked', () => {
    const onClose = vi.fn()

    renderSidebar({ onClose })

    fireEvent.click(screen.getByRole('dialog'))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not dismiss when ordinary content is clicked', () => {
    const onClose = vi.fn()

    renderSidebar({ onClose })

    fireEvent.click(
      screen.getByText('test@example.com'),
    )

    expect(onClose).not.toHaveBeenCalled()
  })
})
