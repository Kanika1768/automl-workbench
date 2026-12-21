
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { Sidebar } from './Sidebar'

function renderSidebar(collapsed = false) {
  return render(
    <MemoryRouter>
      <Sidebar collapsed={collapsed} />
    </MemoryRouter>,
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

  it('displays workspace information when expanded', () => {
    renderSidebar()

    expect(screen.getByText('My workspace')).toBeInTheDocument()
    expect(screen.getByText('Personal workspace')).toBeInTheDocument()
  })

  it('hides workspace text when collapsed', () => {
    renderSidebar(true)

    expect(
      screen.queryByText('My workspace'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText('Personal workspace'),
    ).not.toBeInTheDocument()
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
