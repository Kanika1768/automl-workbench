
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from './Card'

describe('Card components', () => {
  it('renders a complete composed card', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Model performance</CardTitle>
          <CardDescription>
            Evaluation results
          </CardDescription>
        </CardHeader>

        <CardContent>Accuracy: 96%</CardContent>

        <CardFooter>View details</CardFooter>
      </Card>,
    )

    expect(
      screen.getByRole('heading', {
        name: 'Model performance',
        level: 2,
      }),
    ).toBeInTheDocument()

    expect(screen.getByText('Evaluation results'))
      .toBeInTheDocument()

    expect(screen.getByText('Accuracy: 96%'))
      .toBeInTheDocument()

    expect(screen.getByText('View details'))
      .toBeInTheDocument()
  })

  it('supports alternative heading levels', () => {
    render(
      <CardTitle as="h3">
        Dataset statistics
      </CardTitle>,
    )

    expect(
      screen.getByRole('heading', {
        name: 'Dataset statistics',
        level: 3,
      }),
    ).toBeInTheDocument()
  })

  it('supports native attributes', () => {
    render(
      <Card id="dataset-card" data-testid="card">
        Dataset
      </Card>,
    )

    expect(screen.getByTestId('card'))
      .toHaveAttribute('id', 'dataset-card')
  })

  it('applies the default card styling', () => {
    render(<Card data-testid="card">Content</Card>)

    expect(screen.getByTestId('card'))
      .toHaveClass(
        'rounded-xl',
        'border',
        'border-border',
        'bg-surface',
      )
  })

  it.each([
    ['Card', Card],
    ['CardHeader', CardHeader],
    ['CardTitle', CardTitle],
    ['CardDescription', CardDescription],
    ['CardContent', CardContent],
    ['CardFooter', CardFooter],
  ])('%s supports custom class names', (_, Component) => {
    render(
      <Component
        className="mt-4"
        data-testid="component"
      >
        Content
      </Component>,
    )

    expect(screen.getByTestId('component'))
      .toHaveClass('mt-4')
  })

  it('supports overriding default padding', () => {
    render(
      <CardContent
        className="p-8"
        data-testid="content"
      >
        Content
      </CardContent>,
    )

    const content = screen.getByTestId('content')

    expect(content).toHaveClass('p-8')
    expect(content).not.toHaveClass('p-6')
    expect(content).not.toHaveClass('pt-0')
  })
})
