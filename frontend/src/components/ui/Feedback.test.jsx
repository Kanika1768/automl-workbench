
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import { Badge } from './Badge'
import { Alert } from './Alert'

describe('Badge', () => {
  it('renders its content', () => {
    render(<Badge>Version 1</Badge>)

    expect(screen.getByText('Version 1'))
      .toBeInTheDocument()
  })

  it('uses the neutral variant by default', () => {
    render(<Badge>Pending</Badge>)

    expect(screen.getByText('Pending'))
      .toHaveClass('bg-gray-100', 'text-gray-700')
  })

  it.each([
    ['neutral', 'bg-gray-100', 'text-gray-700'],
    ['primary', 'bg-primary/10', 'text-primary'],
    ['success', 'bg-success-soft', 'text-success'],
    ['warning', 'bg-warning-soft', 'text-warning'],
    ['danger', 'bg-danger-soft', 'text-danger'],
    ['info', 'bg-info-soft', 'text-info'],
    ['outline', 'bg-surface', 'text-text-secondary'],
  ])('supports the %s variant', (variant, bg, text) => {
    render(<Badge variant={variant}>Status</Badge>)

    expect(screen.getByText('Status'))
      .toHaveClass(bg, text)
  })

  it('renders an accessible decorative dot', () => {
    render(<Badge dot>Running</Badge>)

    const dot = screen.getByText('Running')
      .querySelector('span')

    expect(dot).toHaveAttribute('aria-hidden', 'true')
    expect(dot).toHaveClass('bg-current')
  })

  it('does not render a dot by default', () => {
    render(<Badge>Version 1</Badge>)

    expect(
      screen.getByText('Version 1').querySelector('span'),
    ).toBeNull()
  })

  it('supports custom classes', () => {
    render(<Badge className="font-mono">Version 1</Badge>)

    expect(screen.getByText('Version 1'))
      .toHaveClass('font-mono')
  })

  it('supports native attributes', () => {
    render(<Badge title="Model version">Version 1</Badge>)

    expect(screen.getByText('Version 1'))
      .toHaveAttribute('title', 'Model version')
  })

  it('falls back to neutral for an unknown variant', () => {
    render(<Badge variant="unknown">Status</Badge>)

    expect(screen.getByText('Status'))
      .toHaveClass('bg-gray-100')
  })
})

describe('Alert', () => {
  it('renders its title and message', () => {
    render(
      <Alert title="Dataset uploaded">
        Your dataset is ready.
      </Alert>,
    )

    expect(screen.getByText('Dataset uploaded'))
      .toBeInTheDocument()

    expect(screen.getByText('Your dataset is ready.'))
      .toBeInTheDocument()
  })

  it('supports content without a title', () => {
    render(<Alert>Information</Alert>)

    expect(screen.getByRole('status'))
      .toHaveTextContent('Information')
  })

  it('uses the information variant by default', () => {
    render(<Alert>Information</Alert>)

    expect(screen.getByRole('status'))
      .toHaveClass('bg-info-soft', 'text-info')
  })

  it.each([
    ['success', 'bg-success-soft', 'text-success', 'status'],
    ['warning', 'bg-warning-soft', 'text-warning', 'status'],
    ['danger', 'bg-danger-soft', 'text-danger', 'alert'],
    ['info', 'bg-info-soft', 'text-info', 'status'],
  ])(
    'supports the %s variant',
    (variant, bg, text, role) => {
      render(<Alert variant={variant}>Message</Alert>)

      expect(screen.getByRole(role))
        .toHaveClass(bg, text)
    },
  )

  it('hides decorative icons from assistive technology', () => {
    const { container } = render(<Alert>Message</Alert>)

    expect(container.querySelector('svg'))
      .toHaveAttribute('aria-hidden', 'true')
  })

  it('supports custom roles', () => {
    render(<Alert role="alert">Important message</Alert>)

    expect(screen.getByRole('alert'))
      .toHaveTextContent('Important message')
  })

  it('supports custom classes', () => {
    render(<Alert className="mt-4">Message</Alert>)

    expect(screen.getByRole('status'))
      .toHaveClass('mt-4')
  })

  it('supports native attributes', () => {
    render(<Alert id="dataset-warning">Message</Alert>)

    expect(screen.getByRole('status'))
      .toHaveAttribute('id', 'dataset-warning')
  })

  it('falls back to information for unknown variants', () => {
    render(<Alert variant="unknown">Message</Alert>)

    expect(screen.getByRole('status'))
      .toHaveClass('bg-info-soft', 'text-info')
  })
})
