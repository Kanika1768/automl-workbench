
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { Topbar } from './Topbar'

function renderTopbar({
  path = '/',
  sidebarCollapsed = false,
  mobileOpen = false,
  onToggleSidebar = vi.fn(),
  onOpenMobile = vi.fn(),
} = {}) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Topbar
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={onToggleSidebar}
        mobileOpen={mobileOpen}
        onOpenMobile={onOpenMobile}
      />
    </MemoryRouter>,
  )
}

describe('Topbar', () => {
  it('renders the application header', () => {
    renderTopbar()

    expect(screen.getByRole('banner')).toBeInTheDocument()
  })

  it.each([
    ['/', 'Overview'],
    ['/datasets', 'Datasets'],
    ['/experiments', 'Experiments'],
    ['/models', 'Model Registry'],
    ['/predictions', 'Predictions'],
    ['/unknown', 'Page not found'],
  ])('displays the correct breadcrumb for %s', (path, title) => {
    renderTopbar({ path })

    const breadcrumb = screen.getByRole('navigation', {
      name: 'Breadcrumb',
    })

    expect(
      within(breadcrumb).getByText(title),
    ).toHaveAttribute('aria-current', 'page')
  })

  it('provides the collapse control when expanded', () => {
    renderTopbar()

    const button = screen.getByRole('button', {
      name: 'Collapse sidebar',
    })

    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(button).toHaveAttribute(
      'aria-controls',
      'desktop-sidebar',
    )
  })

  it('provides the expand control when collapsed', () => {
    renderTopbar({ sidebarCollapsed: true })

    expect(
      screen.getByRole('button', {
        name: 'Expand sidebar',
      }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('invokes the sidebar toggle callback', async () => {
    const user = userEvent.setup()
    const onToggleSidebar = vi.fn()

    renderTopbar({ onToggleSidebar })

    await user.click(
      screen.getByRole('button', {
        name: 'Collapse sidebar',
      }),
    )

    expect(onToggleSidebar).toHaveBeenCalledTimes(1)
  })

  it('provides an accessible mobile navigation control', () => {
    renderTopbar()

    const button = screen.getByRole('button', {
      name: 'Open navigation',
    })

    expect(button).toHaveAttribute(
      'aria-controls',
      'mobile-sidebar',
    )

    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('reflects the open mobile navigation state', () => {
    renderTopbar({ mobileOpen: true })

    expect(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    ).toHaveAttribute('aria-expanded', 'true')
  })

  it('invokes the mobile navigation callback', async () => {
    const user = userEvent.setup()
    const onOpenMobile = vi.fn()

    renderTopbar({ onOpenMobile })

    await user.click(
      screen.getByRole('button', {
        name: 'Open navigation',
      }),
    )

    expect(onOpenMobile).toHaveBeenCalledTimes(1)
  })
})
