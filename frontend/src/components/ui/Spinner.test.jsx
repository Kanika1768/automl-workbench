
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Spinner } from './Spinner'

describe('Spinner', () => {
  it('renders an accessible loading status', () => {
    render(<Spinner />)

    expect(
      screen.getByRole('status', { name: 'Loading' }),
    ).toBeInTheDocument()
  })

  it('supports a custom accessible label', () => {
    render(<Spinner label="Training model" />)

    expect(
      screen.getByRole('status', { name: 'Training model' }),
    ).toBeInTheDocument()
  })

  it('hides decorative spinners from assistive technology', () => {
    const { container } = render(<Spinner decorative />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    expect(container.firstElementChild)
      .toHaveAttribute('aria-hidden', 'true')
  })

  it.each([
    ['xs', 'h-3', 'w-3'],
    ['sm', 'h-4', 'w-4'],
    ['md', 'h-5', 'w-5'],
    ['lg', 'h-8', 'w-8'],
    ['xl', 'h-12', 'w-12'],
  ])('supports the %s size', (size, height, width) => {
    const { container } = render(<Spinner size={size} />)

    expect(container.querySelector('svg'))
      .toHaveClass(height, width)
  })

  it('supports custom class names', () => {
    render(<Spinner className="text-primary" />)

    expect(screen.getByRole('status'))
      .toHaveClass('text-primary')
  })

  it('respects reduced motion preferences through CSS', () => {
    const { container } = render(<Spinner />)

    expect(container.querySelector('svg'))
      .toHaveClass('motion-safe:animate-spin')
  })

  it('falls back to the default size for an unknown size', () => {
    const { container } = render(<Spinner size="unknown" />)

    expect(container.querySelector('svg'))
      .toHaveClass('h-5', 'w-5')
  })
})
