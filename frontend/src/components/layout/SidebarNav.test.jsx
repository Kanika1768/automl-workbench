
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { SidebarNav } from './SidebarNav'

function renderNavigation({
  path = '/',
  collapsed = false,
  onNavigate,
} = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SidebarNav
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
    </MemoryRouter>,
  )
}

describe('SidebarNav', () => {
  it('renders an accessible navigation landmark', () => {
    renderNavigation()

    expect(
      screen.getByRole('navigation', {
        name: 'Workspace navigation',
      }),
    ).toBeInTheDocument()
  })

  it('renders all five navigation links', () => {
    renderNavigation()

    const navigation = screen.getByRole('navigation')

    expect(
      within(navigation).getAllByRole('link'),
    ).toHaveLength(5)
  })

  it.each([
    ['Overview', '/'],
    ['Datasets', '/datasets'],
    ['Experiments', '/experiments'],
    ['Model Registry', '/models'],
    ['Predictions', '/predictions'],
  ])('renders the correct destination for %s', (label, path) => {
    renderNavigation()

    expect(
      screen.getByRole('link', { name: label }),
    ).toHaveAttribute('href', path)
  })

  it.each([
    ['/', 'Overview'],
    ['/datasets', 'Datasets'],
    ['/experiments', 'Experiments'],
    ['/models', 'Model Registry'],
    ['/predictions', 'Predictions'],
  ])('marks the active destination for %s', (path, label) => {
    renderNavigation({ path })

    expect(
      screen.getByRole('link', { name: label }),
    ).toHaveAttribute('aria-current', 'page')
  })

  it('does not mark overview active on other pages', () => {
    renderNavigation({ path: '/datasets' })

    expect(
      screen.getByRole('link', { name: 'Overview' }),
    ).not.toHaveAttribute('aria-current')
  })

  it('highlights the parent destination on nested paths', () => {
    renderNavigation({ path: '/datasets/123' })

    expect(
      screen.getByRole('link', { name: 'Datasets' }),
    ).toHaveAttribute('aria-current', 'page')
  })

  it('does not mark unrelated paths active', () => {
    renderNavigation({ path: '/unknown' })

    screen.getAllByRole('link').forEach((link) => {
      expect(link).not.toHaveAttribute('aria-current')
    })
  })

  it('displays the workspace heading when expanded', () => {
    renderNavigation()

    expect(screen.getByText('Workspace')).toBeInTheDocument()
  })

  it('hides the workspace heading when collapsed', () => {
    renderNavigation({ collapsed: true })

    expect(screen.queryByText('Workspace')).not.toBeInTheDocument()
  })

  it('preserves accessible link names when collapsed', () => {
    renderNavigation({ collapsed: true })

    expect(
      screen.getByRole('link', { name: 'Datasets' }),
    ).toBeInTheDocument()
  })

  it('provides tooltips for collapsed navigation links', () => {
    renderNavigation({ collapsed: true })

    expect(
      screen.getByRole('link', { name: 'Datasets' }),
    ).toHaveAttribute('title', 'Datasets')
  })

  it('invokes the navigation callback when a link is clicked', async () => {
    const user = userEvent.setup()
    const onNavigate = vi.fn()

    renderNavigation({ onNavigate })

    await user.click(
      screen.getByRole('link', { name: 'Experiments' }),
    )

    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('updates the active destination after navigation', async () => {
    const user = userEvent.setup()

    renderNavigation()

    await user.click(
      screen.getByRole('link', { name: 'Predictions' }),
    )

    expect(
      screen.getByRole('link', { name: 'Predictions' }),
    ).toHaveAttribute('aria-current', 'page')

    expect(
      screen.getByRole('link', { name: 'Overview' }),
    ).not.toHaveAttribute('aria-current')
  })
})
