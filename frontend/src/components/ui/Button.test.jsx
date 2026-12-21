
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Plus, ArrowRight } from 'lucide-react'
import { Button } from './Button'

describe('Button', () => {
  it('renders its children', () => {
    render(<Button>Train model</Button>)

    expect(
      screen.getByRole('button', { name: 'Train model' }),
    ).toBeInTheDocument()
  })

  it('uses button as the default type', () => {
    render(<Button>Action</Button>)

    expect(screen.getByRole('button'))
      .toHaveAttribute('type', 'button')
  })

  it('supports submit buttons', () => {
    render(<Button type="submit">Login</Button>)

    expect(screen.getByRole('button'))
      .toHaveAttribute('type', 'submit')
  })

  it('calls its click handler', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(<Button onClick={onClick}>Action</Button>)

    await user.click(screen.getByRole('button'))

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports keyboard activation', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(<Button onClick={onClick}>Action</Button>)

    await user.tab()

    expect(screen.getByRole('button')).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('prevents disabled button activation', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <Button disabled onClick={onClick}>
        Action
      </Button>,
    )

    const button = screen.getByRole('button')

    expect(button).toBeDisabled()

    await user.tab()
    expect(button).not.toHaveFocus()

    expect(onClick).not.toHaveBeenCalled()
  })

  it('disables the button while loading', () => {
    render(<Button loading>Train model</Button>)

    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('exposes its busy state', () => {
    render(<Button loading>Train model</Button>)

    expect(screen.getByRole('button'))
      .toHaveAttribute('aria-busy', 'true')
  })

  it('displays custom loading text', () => {
    render(
      <Button loading loadingText="Training...">
        Train model
      </Button>,
    )

    expect(
      screen.getByRole('button', { name: 'Training...' }),
    ).toBeInTheDocument()
  })

  it('preserves children when loading text is omitted', () => {
    render(<Button loading>Train model</Button>)

    expect(
      screen.getByRole('button', { name: 'Train model' }),
    ).toBeInTheDocument()
  })

  it('restores normal behavior after loading completes', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    const { rerender } = render(
      <Button loading onClick={onClick}>
        Train model
      </Button>,
    )

    expect(screen.getByRole('button')).toBeDisabled()

    rerender(
      <Button loading={false} onClick={onClick}>
        Train model
      </Button>,
    )

    const button = screen.getByRole('button')

    expect(button).toBeEnabled()
    expect(button).not.toHaveAttribute('aria-busy')

    await user.click(button)

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['primary', 'bg-primary'],
    ['secondary', 'bg-surface'],
    ['ghost', 'bg-transparent'],
    ['danger', 'bg-danger'],
  ])('supports the %s variant', (variant, expectedClass) => {
    render(<Button variant={variant}>Action</Button>)

    expect(screen.getByRole('button'))
      .toHaveClass(expectedClass)
  })

  it.each([
    ['sm', 'min-h-9'],
    ['md', 'min-h-10'],
    ['lg', 'min-h-12'],
  ])('supports the %s size', (size, expectedClass) => {
    render(<Button size={size}>Action</Button>)

    expect(screen.getByRole('button'))
      .toHaveClass(expectedClass)
  })

  it('supports custom class overrides', () => {
    render(<Button className="px-8">Action</Button>)

    const button = screen.getByRole('button')

    expect(button).toHaveClass('px-8')
    expect(button).not.toHaveClass('px-4')
  })

  it('supports native HTML attributes', () => {
    render(
      <Button id="train-button" title="Start training">
        Train
      </Button>,
    )

    const button = screen.getByRole('button')

    expect(button).toHaveAttribute('id', 'train-button')
    expect(button).toHaveAttribute('title', 'Start training')
  })

  it('renders left and right icons', () => {
    render(
      <Button
        leftIcon={<Plus data-testid="left-icon" />}
        rightIcon={<ArrowRight data-testid="right-icon" />}
      >
        Action
      </Button>,
    )

    expect(screen.getByTestId('left-icon'))
      .toBeInTheDocument()

    expect(screen.getByTestId('right-icon'))
      .toBeInTheDocument()
  })

  it('replaces action icons with a spinner while loading', () => {
    const { container } = render(
      <Button
        loading
        leftIcon={<Plus data-testid="left-icon" />}
        rightIcon={<ArrowRight data-testid="right-icon" />}
      >
        Action
      </Button>,
    )

    expect(screen.queryByTestId('left-icon'))
      .not.toBeInTheDocument()

    expect(screen.queryByTestId('right-icon'))
      .not.toBeInTheDocument()

    expect(container.querySelector('svg'))
      .toHaveClass('motion-safe:animate-spin')
  })

  it('falls back to the primary variant for unknown variants', () => {
    render(<Button variant="unknown">Action</Button>)

    expect(screen.getByRole('button'))
      .toHaveClass('bg-primary')
  })

  it('does not accidentally submit a form', async () => {
    const user = userEvent.setup()

    const onSubmit = vi.fn((event) => {
      event.preventDefault()
    })

    render(
      <form onSubmit={onSubmit}>
        <Button>Cancel</Button>
      </form>,
    )

    await user.click(
      screen.getByRole('button', { name: 'Cancel' }),
    )

    expect(onSubmit).not.toHaveBeenCalled()
  })
})
