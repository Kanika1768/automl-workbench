
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { PageHeader } from './PageHeader'
import { Button } from '../ui/Button'

describe('PageHeader', () => {
  it('renders a level-one page heading', () => {
    render(<PageHeader title="Experiments" />)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Experiments',
      }),
    ).toBeInTheDocument()
  })

  it('renders a description', () => {
    render(
      <PageHeader
        title="Datasets"
        description="Manage your datasets."
      />,
    )

    expect(screen.getByText('Manage your datasets.'))
      .toBeInTheDocument()
  })

  it('renders breadcrumb content', () => {
    render(
      <PageHeader
        title="Datasets"
        breadcrumb="Workspace / Datasets"
      />,
    )

    expect(screen.getByText('Workspace / Datasets'))
      .toBeInTheDocument()
  })

  it('supports interactive actions', async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(
      <PageHeader
        title="Experiments"
        actions={
          <Button onClick={onClick}>
            New experiment
          </Button>
        }
      />,
    )

    await user.click(
      screen.getByRole('button', {
        name: 'New experiment',
      }),
    )

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('supports multiple actions', () => {
    render(
      <PageHeader
        title="Models"
        actions={
          <>
            <Button>Refresh</Button>
            <Button>Export</Button>
          </>
        }
      />,
    )

    expect(screen.getAllByRole('button'))
      .toHaveLength(2)
  })

  it('does not require optional content', () => {
    render(<PageHeader title="Overview" />)

    expect(screen.getByRole('heading'))
      .toHaveTextContent('Overview')

    expect(screen.queryByRole('button'))
      .not.toBeInTheDocument()
  })

  it('supports custom classes', () => {
    const { container } = render(
      <PageHeader
        title="Overview"
        className="mb-8"
      />,
    )

    expect(container.firstElementChild)
      .toHaveClass('mb-8')
  })

  it('includes responsive layout utilities', () => {
    const { container } = render(
      <PageHeader title="Overview" />,
    )

    expect(container.firstElementChild)
      .toHaveClass('flex-col', 'sm:flex-row')
  })
})
