
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  render,
  screen,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  ExperimentPagination,
} from './ExperimentPagination'


// ============================================================
// Test helpers
// ============================================================

function renderPagination(overrides = {}) {
  const props = {
    page: 1,

    pageSize: 20,

    total: 47,

    totalPages: 3,

    onPageChange: vi.fn(),

    disabled: false,

    ...overrides,
  }

  const rendered = render(
    <ExperimentPagination {...props} />,
  )

  return {
    ...rendered,
    props,
  }
}


function getPreviousButton() {
  return screen.getByRole('button', {
    name: 'Previous experiment page',
  })
}


function getNextButton() {
  return screen.getByRole('button', {
    name: 'Next experiment page',
  })
}


// ============================================================
// Pagination information
// ============================================================

describe('Experiment pagination information', () => {
  it('renders an accessible navigation region', () => {
    renderPagination()

    expect(
      screen.getByRole('navigation', {
        name: 'Experiment pagination',
      }),
    ).toBeInTheDocument()
  })


  it.each([
    [
      1, 20, 47, 3,
      'Showing 1–20 of 47 experiments',
    ],
    [
      2, 20, 47, 3,
      'Showing 21–40 of 47 experiments',
    ],
    [
      3, 20, 47, 3,
      'Showing 41–47 of 47 experiments',
    ],
    [
      1, 20, 0, 1,
      'Showing 0–0 of 0 experiments',
    ],
    [
      1, 20, 1, 1,
      'Showing 1–1 of 1 experiment',
    ],
    [
      1, 20, 19, 1,
      'Showing 1–19 of 19 experiments',
    ],
    [
      1, 20, 20, 1,
      'Showing 1–20 of 20 experiments',
    ],
    [
      2, 20, 21, 2,
      'Showing 21–21 of 21 experiments',
    ],
    [
      2, 20, 40, 2,
      'Showing 21–40 of 40 experiments',
    ],
    [
      3, 20, 41, 3,
      'Showing 41–41 of 41 experiments',
    ],
    [
      2, 10, 25, 3,
      'Showing 11–20 of 25 experiments',
    ],
    [
      3, 10, 25, 3,
      'Showing 21–25 of 25 experiments',
    ],
    [
      2, 100, 150, 2,
      'Showing 101–150 of 150 experiments',
    ],
    [
      51, 20, 1500, 75,
      'Showing 1,001–1,020 of 1,500 experiments',
    ],
  ])(
    'renders the correct range for page %i, page size %i and total %i',
    (
      page,
      pageSize,
      total,
      totalPages,
      expected,
    ) => {
      renderPagination({
        page,
        pageSize,
        total,
        totalPages,
      })

      expect(
        screen.getByText(expected),
      ).toBeInTheDocument()
    },
  )


  it.each([
    [1, 3, 'Page 1 of 3'],
    [2, 3, 'Page 2 of 3'],
    [3, 3, 'Page 3 of 3'],
    [1, 1, 'Page 1 of 1'],
    [1000, 2000, 'Page 1,000 of 2,000'],
  ])(
    'renders page %i of %i',
    (page, totalPages, expected) => {
      renderPagination({
        page,
        totalPages,
        total: totalPages * 20,
      })

      expect(
        screen.getByText(expected),
      ).toBeInTheDocument()
    },
  )


  it('announces changes to the current page indicator', () => {
    renderPagination()

    expect(
      screen.getByText('Page 1 of 3'),
    ).toHaveAttribute(
      'aria-live',
      'polite',
    )
  })
})


// ============================================================
// Navigation boundaries
// ============================================================

describe('Experiment pagination boundaries', () => {
  it('disables previous navigation on the first page', () => {
    renderPagination()

    expect(
      getPreviousButton(),
    ).toBeDisabled()

    expect(
      getNextButton(),
    ).toBeEnabled()
  })


  it('enables both controls on an intermediate page', () => {
    renderPagination({
      page: 2,
    })

    expect(
      getPreviousButton(),
    ).toBeEnabled()

    expect(
      getNextButton(),
    ).toBeEnabled()
  })


  it('disables next navigation on the final page', () => {
    renderPagination({
      page: 3,
    })

    expect(
      getPreviousButton(),
    ).toBeEnabled()

    expect(
      getNextButton(),
    ).toBeDisabled()
  })


  it.each([
    0,
    1,
    19,
    20,
  ])(
    'disables both controls for a single page containing %i experiments',
    (total) => {
      renderPagination({
        total,
        totalPages: 1,
      })

      expect(
        getPreviousButton(),
      ).toBeDisabled()

      expect(
        getNextButton(),
      ).toBeDisabled()
    },
  )


  it('supports the maximum accessible backend page', () => {
    const maximumPage =
      Math.floor(2_147_483_647 / 20) + 1

    renderPagination({
      page: maximumPage,
      totalPages: maximumPage,
      total: 3_000_000_000,
    })

    expect(
      getPreviousButton(),
    ).toBeEnabled()

    expect(
      getNextButton(),
    ).toBeDisabled()

    expect(
      screen.getByText(
        'Page 107,374,183 of 107,374,183',
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Navigation callbacks
// ============================================================

describe('Experiment pagination callbacks', () => {
  it.each([
    [1, 2],
    [2, 3],
  ])(
    'requests page %i to advance to page %i',
    async (page, expectedPage) => {
      const user = userEvent.setup()

      const { props } = renderPagination({
        page,
      })

      await user.click(
        getNextButton(),
      )

      expect(
        props.onPageChange,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onPageChange,
      ).toHaveBeenCalledWith(expectedPage)
    },
  )


  it.each([
    [2, 1],
    [3, 2],
  ])(
    'requests page %i to return to page %i',
    async (page, expectedPage) => {
      const user = userEvent.setup()

      const { props } = renderPagination({
        page,
      })

      await user.click(
        getPreviousButton(),
      )

      expect(
        props.onPageChange,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onPageChange,
      ).toHaveBeenCalledWith(expectedPage)
    },
  )


  it('does not request a page before the first page', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { props } = renderPagination()

    await user.click(
      getPreviousButton(),
    )

    expect(
      props.onPageChange,
    ).not.toHaveBeenCalled()
  })


  it('does not request a page beyond the final page', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { props } = renderPagination({
      page: 3,
    })

    await user.click(
      getNextButton(),
    )

    expect(
      props.onPageChange,
    ).not.toHaveBeenCalled()
  })


  it('does not change its page independently of the parent', async () => {
    const user = userEvent.setup()

    const { props } = renderPagination()

    await user.click(
      getNextButton(),
    )

    expect(
      props.onPageChange,
    ).toHaveBeenCalledWith(2)

    expect(
      screen.getByText('Page 1 of 3'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Page 2 of 3'),
    ).not.toBeInTheDocument()
  })


  it('supports keyboard navigation and activation', async () => {
    const user = userEvent.setup()

    const { props } = renderPagination({
      page: 2,
    })

    await user.tab()

    expect(
      getPreviousButton(),
    ).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(
      props.onPageChange,
    ).toHaveBeenNthCalledWith(1, 1)

    await user.tab()

    expect(
      getNextButton(),
    ).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(
      props.onPageChange,
    ).toHaveBeenNthCalledWith(2, 3)
  })


  it('does not submit an enclosing form', async () => {
    const user = userEvent.setup()

    const onSubmit = vi.fn(
      (event) => event.preventDefault(),
    )

    const onPageChange = vi.fn()

    render(
      <form onSubmit={onSubmit}>
        <ExperimentPagination
          page={2}
          pageSize={20}
          total={47}
          totalPages={3}
          onPageChange={onPageChange}
        />
      </form>,
    )

    await user.click(
      getPreviousButton(),
    )

    await user.click(
      getNextButton(),
    )

    expect(
      onPageChange,
    ).toHaveBeenCalledTimes(2)

    expect(onSubmit).not.toHaveBeenCalled()
  })
})


// ============================================================
// Disabled navigation
// ============================================================

describe('Experiment pagination disabled state', () => {
  it.each([1, 2, 3])(
    'disables both controls on page %i when requested',
    (page) => {
      renderPagination({
        page,
        disabled: true,
      })

      expect(
        getPreviousButton(),
      ).toBeDisabled()

      expect(
        getNextButton(),
      ).toBeDisabled()
    },
  )


  it('prevents navigation callbacks while disabled', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { props } = renderPagination({
      page: 2,
      disabled: true,
    })

    await user.click(
      getPreviousButton(),
    )

    await user.click(
      getNextButton(),
    )

    expect(
      props.onPageChange,
    ).not.toHaveBeenCalled()
  })


  it('preserves pagination information while disabled', () => {
    renderPagination({
      page: 2,
      disabled: true,
    })

    expect(
      screen.getByText(
        'Showing 21–40 of 47 experiments',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Page 2 of 3'),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Pagination updates
// ============================================================

describe('Experiment pagination updates', () => {
  it('updates the displayed range when the page changes', () => {
    const {
      props,
      rerender,
    } = renderPagination()

    rerender(
      <ExperimentPagination
        {...props}
        page={2}
      />,
    )

    expect(
      screen.getByText(
        'Showing 21–40 of 47 experiments',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Page 2 of 3'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Page 1 of 3'),
    ).not.toBeInTheDocument()
  })


  it('updates navigation boundaries after reaching the final page', () => {
    const {
      props,
      rerender,
    } = renderPagination()

    rerender(
      <ExperimentPagination
        {...props}
        page={3}
      />,
    )

    expect(
      getPreviousButton(),
    ).toBeEnabled()

    expect(
      getNextButton(),
    ).toBeDisabled()
  })


  it('updates pagination after experiment deletion', () => {
    const {
      props,
      rerender,
    } = renderPagination({
      page: 3,
      total: 41,
      totalPages: 3,
    })

    rerender(
      <ExperimentPagination
        {...props}
        page={2}
        total={40}
        totalPages={2}
      />,
    )

    expect(
      screen.getByText(
        'Showing 21–40 of 40 experiments',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Page 2 of 2'),
    ).toBeInTheDocument()

    expect(
      getNextButton(),
    ).toBeDisabled()
  })


  it('supports an empty workspace after all experiments are deleted', () => {
    const {
      props,
      rerender,
    } = renderPagination()

    rerender(
      <ExperimentPagination
        {...props}
        page={1}
        total={0}
        totalPages={1}
      />,
    )

    expect(
      screen.getByText(
        'Showing 0–0 of 0 experiments',
      ),
    ).toBeInTheDocument()

    expect(
      getPreviousButton(),
    ).toBeDisabled()

    expect(
      getNextButton(),
    ).toBeDisabled()
  })


  it('restores navigation after the disabled state is removed', () => {
    const {
      props,
      rerender,
    } = renderPagination({
      page: 2,
      disabled: true,
    })

    rerender(
      <ExperimentPagination
        {...props}
        disabled={false}
      />,
    )

    expect(
      getPreviousButton(),
    ).toBeEnabled()

    expect(
      getNextButton(),
    ).toBeEnabled()
  })


  it('uses the latest page when invoking navigation callbacks', async () => {
    const user = userEvent.setup()

    const {
      props,
      rerender,
    } = renderPagination()

    rerender(
      <ExperimentPagination
        {...props}
        page={2}
      />,
    )

    await user.click(
      getNextButton(),
    )

    expect(
      props.onPageChange,
    ).toHaveBeenCalledTimes(1)

    expect(
      props.onPageChange,
    ).toHaveBeenCalledWith(3)
  })
})
