
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { Sidebar } from './Sidebar'
import { AuthContext } from '../../context/AuthContext'


function renderSidebar(collapsed = false) {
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

  return render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter>
        <Sidebar collapsed={collapsed} />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}


describe('Sidebar', () => {
  it('renders an accessible sidebar landmark', () => {
    renderSidebar()

    expect(
      screen.getByRole('complementary', {
        name: 'Desktop workspace sidebar',
      }),
    ).toHaveAttribute('id', 'desktop-sidebar')
  })

  it('uses the expanded sidebar width by default', () => {
    renderSidebar()

    expect(
      screen.getByRole('complementary'),
    ).toHaveClass('w-64')
  })

  it('uses the compact width when collapsed', () => {
    renderSidebar(true)

    expect(
      screen.getByRole('complementary'),
    ).toHaveClass('w-20')
  })

  it('defines responsive desktop visibility classes', () => {
    renderSidebar()

    expect(
      screen.getByRole('complementary'),
    ).toHaveClass('hidden', 'lg:flex')
  })

  it('displays authenticated user information when expanded', () => {
    renderSidebar()

    expect(
      screen.getByText('Test User'),
    ).toBeVisible()

    expect(
      screen.getByText('test@example.com'),
    ).toBeVisible()

    expect(
      screen.getByText('TU'),
    ).toBeInTheDocument()
  })

  it('hides expanded profile details when collapsed', () => {
    renderSidebar(true)

    expect(
      screen.queryByText('test@example.com'),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText('Test User'),
    ).toHaveClass('sr-only')

    expect(
      screen.getByText('TU'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Sign out',
      }),
    ).toBeInTheDocument()
  })

  it('preserves all navigation links when collapsed', () => {
    renderSidebar(true)

    const navigation = screen.getByRole('navigation', {
      name: 'Workspace navigation',
    })

    expect(
      within(navigation).getAllByRole('link'),
    ).toHaveLength(5)
  })
})
