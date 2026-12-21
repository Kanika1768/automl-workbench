
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

function Counter() {
  const [count, setCount] = useState(0)

  return (
    <button
      type="button"
      onClick={() => setCount((previous) => previous + 1)}
    >
      Count: {count}
    </button>
  )
}

describe('Frontend testing environment', () => {
  it('renders React components', () => {
    render(<Counter />)

    expect(
      screen.getByRole('button', { name: 'Count: 0' }),
    ).toBeInTheDocument()
  })

  it('supports user interactions and state updates', async () => {
    const user = userEvent.setup()

    render(<Counter />)

    const button = screen.getByRole('button', {
      name: 'Count: 0',
    })

    await user.click(button)

    expect(button).toHaveTextContent('Count: 1')

    await user.click(button)

    expect(button).toHaveTextContent('Count: 2')
  })

  it('supports keyboard interactions', async () => {
    const user = userEvent.setup()

    render(<Counter />)

    const button = screen.getByRole('button')

    await user.tab()

    expect(button).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(button).toHaveTextContent('Count: 1')
  })
})
