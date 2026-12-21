
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Database } from 'lucide-react'

import { StatusBadge } from './StatusBadge'
import { LoadingState } from './LoadingState'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { Button } from '../ui/Button'

describe('StatusBadge', () => {
  it.each([
    ['pending', 'Pending', 'bg-gray-100'],
    ['running', 'Running', 'bg-info-soft'],
    ['succeeded', 'Succeeded', 'bg-success-soft'],
    ['failed', 'Failed', 'bg-danger-soft'],
    ['success', 'Success', 'bg-success-soft'],
    ['skipped', 'Skipped', 'bg-warning-soft'],
  ])(
    'maps backend status %s correctly',
    (status, label, expectedClass) => {
      render(<StatusBadge status={status} />)

      expect(screen.getByText(label))
        .toHaveClass(expectedClass)
    },
  )

  it.each([
    'unknown',
    '',
    null,
    undefined,
    'constructor',
    '__proto__',
  ])('handles unexpected status %s', (status) => {
    render(<StatusBadge status={status} />)

    expect(screen.getByText('Unknown'))
      .toHaveClass('bg-gray-100')
  })

  it('supports custom classes', () => {
    render(
      <StatusBadge
        status="running"
        className="font-mono"
      />,
    )

    expect(screen.getByText('Running'))
      .toHaveClass('font-mono')
  })

  it('renders a decorative status dot', () => {
    render(<StatusBadge status="succeeded" />)

    const dot = screen.getByText('Succeeded')
      .querySelector('span')

    expect(dot).toHaveAttribute('aria-hidden', 'true')
  })
})

describe('LoadingState', () => {
  it('renders a default loading message', () => {
    render(<LoadingState />)

    expect(screen.getByRole('status'))
      .toHaveTextContent('Loading...')
  })

  it('supports a custom title', () => {
    render(<LoadingState title="Training models" />)

    expect(screen.getByRole('status'))
      .toHaveTextContent('Training models')
  })

  it('supports a description', () => {
    render(
      <LoadingState
        description="Fetching experiment results."
      />,
    )

    expect(screen.getByRole('status'))
      .toHaveTextContent('Fetching experiment results.')
  })

  it('renders only one accessible loading status', () => {
    render(<LoadingState />)

    expect(screen.getAllByRole('status'))
      .toHaveLength(1)
  })

  it('renders an indeterminate spinner', () => {
    const { container } = render(<LoadingState />)

    expect(container.querySelector('svg'))
      .toHaveClass('motion-safe:animate-spin')

    expect(screen.queryByRole('progressbar'))
      .not.toBeInTheDocument()
  })

  it('supports custom classes', () => {
    render(<LoadingState className="min-h-96" />)

    expect(screen.getByRole('status'))
      .toHaveClass('min-h-96')
  })
})

describe('EmptyState', () => {
  it('renders a default title', () => {
    render(<EmptyState />)

    expect(
      screen.getByRole('heading', {
        name: 'Nothing here yet',
      }),
    ).toBeInTheDocument()
  })

  it('supports custom titles and descriptions', () => {
    render(
      <EmptyState
        title="No datasets yet"
        description="Upload your first dataset."
      />,
    )

    expect(
      screen.getByRole('heading', {
        name: 'No datasets yet',
      }),
    ).toBeInTheDocument()

    expect(screen.getByText('Upload your first dataset.'))
      .toBeInTheDocument()
  })

  it('supports a custom icon', () => {
    const { container } = render(
      <EmptyState icon={Database} />,
    )

    expect(container.querySelector('svg'))
      .toHaveClass('lucide-database')
  })

  it('hides decorative icons from assistive technology', () => {
    const { container } = render(<EmptyState />)

    expect(
      container.querySelector('svg')
        .closest('[aria-hidden="true"]'),
    ).not.toBeNull()
  })

  it('does not render an action by default', () => {
    render(<EmptyState />)

    expect(screen.queryByRole('button'))
      .not.toBeInTheDocument()
  })

  it('supports interactive actions', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <EmptyState
        action={
          <Button onClick={onClick}>
            Upload dataset
          </Button>
        }
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Upload dataset',
      }),
    )

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports custom classes', () => {
    const { container } = render(
      <EmptyState className="min-h-96" />,
    )

    expect(container.firstElementChild)
      .toHaveClass('min-h-96')
  })
})

describe('ErrorState', () => {
  it('renders a default error message', () => {
    render(<ErrorState />)

    expect(screen.getByRole('alert'))
      .toHaveTextContent('Something went wrong')

    expect(screen.getByRole('alert'))
      .toHaveTextContent('Please try again.')
  })

  it('supports custom error messages', () => {
    render(
      <ErrorState
        title="Unable to load datasets"
        description="Check your connection."
      />,
    )

    expect(screen.getByRole('alert'))
      .toHaveTextContent('Unable to load datasets')

    expect(screen.getByRole('alert'))
      .toHaveTextContent('Check your connection.')
  })

  it('does not render a retry button without a handler', () => {
    render(<ErrorState />)

    expect(screen.queryByRole('button'))
      .not.toBeInTheDocument()
  })

  it('ignores invalid retry handlers', () => {
    render(<ErrorState onRetry="invalid" />)

    expect(screen.queryByRole('button'))
      .not.toBeInTheDocument()
  })

  it('calls the retry handler when clicked', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()

    render(<ErrorState onRetry={onRetry} />)

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('supports custom retry labels', () => {
    render(
      <ErrorState
        onRetry={vi.fn()}
        retryLabel="Reload datasets"
      />,
    )

    expect(
      screen.getByRole('button', {
        name: 'Reload datasets',
      }),
    ).toBeInTheDocument()
  })

  it('disables retry actions while retrying', () => {
    render(
      <ErrorState
        onRetry={vi.fn()}
        retrying
      />,
    )

    const button = screen.getByRole('button', {
      name: 'Retrying...',
    })

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
  })

  it('restores retry actions after retrying completes', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()

    const { rerender } = render(
      <ErrorState onRetry={onRetry} retrying />,
    )

    expect(screen.getByRole('button')).toBeDisabled()

    rerender(
      <ErrorState
        onRetry={onRetry}
        retrying={false}
      />,
    )

    const button = screen.getByRole('button', {
      name: 'Try again',
    })

    expect(button).toBeEnabled()

    await user.click(button)

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('supports custom classes', () => {
    const { container } = render(
      <ErrorState className="min-h-96" />,
    )

    expect(container.firstElementChild)
      .toHaveClass('min-h-96')
  })
})
