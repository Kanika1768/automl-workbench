
import { useState } from 'react'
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
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { Modal } from '../ui/Modal'
import { ConfirmDialog } from './ConfirmDialog'

// Simulate native dialog methods for component tests.
// Actual browser focus behavior is verified separately.

let originalShowModal
let originalClose

beforeEach(() => {
  const prototype = HTMLDialogElement.prototype

  originalShowModal = Object.getOwnPropertyDescriptor(
    prototype,
    'showModal',
  )

  originalClose = Object.getOwnPropertyDescriptor(
    prototype,
    'close',
  )

  Object.defineProperty(prototype, 'showModal', {
    configurable: true,
    writable: true,
    value: vi.fn(function () {
      this.setAttribute('open', '')
    }),
  })

  Object.defineProperty(prototype, 'close', {
    configurable: true,
    writable: true,
    value: vi.fn(function () {
      this.removeAttribute('open')
    }),
  })
})

afterEach(() => {
  const prototype = HTMLDialogElement.prototype

  if (originalShowModal) {
    Object.defineProperty(
      prototype,
      'showModal',
      originalShowModal,
    )
  } else {
    delete prototype.showModal
  }

  if (originalClose) {
    Object.defineProperty(
      prototype,
      'close',
      originalClose,
    )
  } else {
    delete prototype.close
  }
})

describe('Modal', () => {
  it('opens when the open prop is true', () => {
    render(
      <Modal open title="Model details" />,
    )

    expect(screen.getByRole('dialog'))
      .toHaveAttribute('open')
  })

  it('remains closed when the open prop is false', () => {
    const { container } = render(
      <Modal open={false} title="Model details" />,
    )

    expect(container.querySelector('dialog'))
      .not.toHaveAttribute('open')
  })

  it('provides an accessible dialog name', () => {
    render(
      <Modal open title="Model details" />,
    )

    expect(
      screen.getByRole('dialog', {
        name: 'Model details',
      }),
    ).toBeInTheDocument()
  })

  it('associates the dialog description', () => {
    render(
      <Modal
        open
        title="Model details"
        description="View trained model information."
      />,
    )

    expect(screen.getByRole('dialog'))
      .toHaveAccessibleDescription(
        'View trained model information.',
      )
  })

  it('renders children and footer content', () => {
    render(
      <Modal
        open
        title="Model details"
        footer={<button>Done</button>}
      >
        Model information
      </Modal>,
    )

    expect(screen.getByText('Model information'))
      .toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Done' }))
      .toBeInTheDocument()
  })

  it('calls the close handler from the close button', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    render(
      <Modal
        open
        title="Model details"
        onClose={onClose}
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Close dialog',
      }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('handles native cancel events', () => {
    const onClose = vi.fn()

    render(
      <Modal
        open
        title="Model details"
        onClose={onClose}
      />,
    )

    const event = new Event('cancel', {
      bubbles: false,
      cancelable: true,
    })

    fireEvent(screen.getByRole('dialog'), event)

    expect(event.defaultPrevented).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('prevents dismissal when closing is disabled', () => {
    const onClose = vi.fn()

    render(
      <Modal
        open
        title="Processing"
        closeDisabled
        onClose={onClose}
      />,
    )

    expect(
      screen.getByRole('button', {
        name: 'Close dialog',
      }),
    ).toBeDisabled()

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', {
        cancelable: true,
      }),
    )

    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes when the open prop changes', () => {
    const { rerender, container } = render(
      <Modal open title="Model details" />,
    )

    rerender(
      <Modal open={false} title="Model details" />,
    )

    expect(container.querySelector('dialog'))
      .not.toHaveAttribute('open')
  })

  it('opens again after being closed', () => {
    const { rerender } = render(
      <Modal open={false} title="Model details" />,
    )

    rerender(
      <Modal open title="Model details" />,
    )

    expect(screen.getByRole('dialog'))
      .toHaveAttribute('open')
  })
})

describe('ConfirmDialog', () => {
  it('renders the default confirmation interface', () => {
    render(<ConfirmDialog open />)

    expect(
      screen.getByRole('dialog', {
        name: 'Confirm action',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Confirm' }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Cancel' }),
    ).toBeInTheDocument()
  })

  it('supports custom labels and descriptions', () => {
    render(
      <ConfirmDialog
        open
        title="Delete dataset?"
        description="This action cannot be undone."
        confirmLabel="Delete dataset"
        cancelLabel="Keep dataset"
      />,
    )

    expect(screen.getByRole('dialog'))
      .toHaveAccessibleDescription(
        'This action cannot be undone.',
      )

    expect(
      screen.getByRole('button', {
        name: 'Delete dataset',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Keep dataset',
      }),
    ).toBeInTheDocument()
  })

  it('calls confirmation only when confirmed', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()

    render(
      <ConfirmDialog
        open
        onConfirm={onConfirm}
      />,
    )

    expect(onConfirm).not.toHaveBeenCalled()

    await user.click(
      screen.getByRole('button', { name: 'Confirm' }),
    )

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('cancels without calling confirmation', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const onConfirm = vi.fn()

    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    )

    await user.click(
      screen.getByRole('button', { name: 'Cancel' }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('disables all dialog actions while pending', () => {
    render(
      <ConfirmDialog open pending />,
    )

    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled()
    }

    expect(
      screen.getByRole('button', {
        name: 'Processing...',
      }),
    ).toHaveAttribute('aria-busy', 'true')
  })

  it('prevents duplicate confirmation while pending', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()

    render(
      <ConfirmDialog
        open
        pending
        onConfirm={onConfirm}
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Processing...',
      }),
    )

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('prevents cancellation while pending', () => {
    const onClose = vi.fn()

    render(
      <ConfirmDialog
        open
        pending
        onClose={onClose}
      />,
    )

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', {
        cancelable: true,
      }),
    )

    expect(onClose).not.toHaveBeenCalled()
  })

  it('displays operation errors', () => {
    render(
      <ConfirmDialog
        open
        error="Dataset is used by an experiment."
      />,
    )

    expect(screen.getByRole('alert'))
      .toHaveTextContent(
        'Dataset is used by an experiment.',
      )
  })

  it('restores actions after an operation fails', () => {
    const { rerender } = render(
      <ConfirmDialog open pending />,
    )

    rerender(
      <ConfirmDialog
        open
        pending={false}
        error="Unable to delete dataset."
      />,
    )

    expect(
      screen.getByRole('button', { name: 'Confirm' }),
    ).toBeEnabled()

    expect(
      screen.getByRole('button', { name: 'Cancel' }),
    ).toBeEnabled()
  })

  it('supports a controlled open and close workflow', async () => {
    const user = userEvent.setup()

    function Example() {
      const [open, setOpen] = useState(false)

      return (
        <>
          <button onClick={() => setOpen(true)}>
            Delete dataset
          </button>

          <ConfirmDialog
            open={open}
            onClose={() => setOpen(false)}
          />
        </>
      )
    }

    const { container } = render(<Example />)

    await user.click(
      screen.getByRole('button', {
        name: 'Delete dataset',
      }),
    )

    expect(screen.getByRole('dialog'))
      .toHaveAttribute('open')

    await user.click(
      screen.getByRole('button', { name: 'Cancel' }),
    )

    expect(container.querySelector('dialog'))
      .not.toHaveAttribute('open')
  })
})
