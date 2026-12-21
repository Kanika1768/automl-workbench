
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  render,
  screen,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { DatasetPreviewDialog } from './DatasetPreviewDialog'

import {
  useDatasetPreview,
} from '../../hooks/useDatasetPreview'

import {
  DATASET_ID,
  makeDataset,
  makePreview,
  mockNativeDialogs,
} from '../../test/datasetFixtures'


vi.mock('../../hooks/useDatasetPreview', () => ({
  useDatasetPreview: vi.fn(),
}))


mockNativeDialogs()


function mockPreviewState(overrides = {}) {
  const state = {
    metadata: makeDataset(),
    preview: makePreview(),
    error: null,
    reload: vi.fn(),
    isLoading: false,
    isSuccess: true,
    isError: false,
    ...overrides,
  }

  useDatasetPreview.mockReturnValue(state)

  return state
}


function renderPreview(overrides = {}) {
  const props = {
    open: true,
    datasetId: DATASET_ID,
    onClose: vi.fn(),
    ...overrides,
  }

  return {
    ...render(
      <DatasetPreviewDialog {...props} />,
    ),
    ...props,
    user: userEvent.setup(),
  }
}


describe('Dataset preview dialog', () => {
  it('renders an accessible preview dialog', () => {
    mockPreviewState()

    renderPreview()

    expect(
      screen.getByRole('dialog', {
        name: 'Dataset preview',
      }),
    ).toBeInTheDocument()
  })

  it('requests the selected dataset', () => {
    mockPreviewState()

    renderPreview()

    expect(useDatasetPreview)
      .toHaveBeenCalledWith(DATASET_ID)
  })

  it('does not fetch data while closed', () => {
    renderPreview({ open: false })

    expect(useDatasetPreview)
      .not.toHaveBeenCalled()
  })

  it('does not fetch without a dataset ID', () => {
    renderPreview({ datasetId: null })

    expect(useDatasetPreview)
      .not.toHaveBeenCalled()
  })

  it('supports closing the preview', async () => {
    mockPreviewState()

    const { user, onClose } = renderPreview()

    await user.click(
      screen.getByRole('button', {
        name: 'Close preview',
      }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})


describe('Dataset metadata rendering', () => {
  it('displays the dataset name and filename', () => {
    mockPreviewState()

    renderPreview()

    const metadata = screen.getByRole('region', {
      name: 'Dataset metadata',
    })

    expect(
      within(metadata).getByText('customer_churn'),
    ).toBeInTheDocument()

    expect(
      within(metadata).getByText(
        'customer_churn.csv',
      ),
    ).toBeInTheDocument()
  })

  it('displays dataset dimensions and file size', () => {
    mockPreviewState()

    renderPreview()

    const metadata = screen.getByRole('region', {
      name: 'Dataset metadata',
    })

    expect(
      within(metadata).getByText('100'),
    ).toBeInTheDocument()

    expect(
      within(metadata).getByText('4'),
    ).toBeInTheDocument()

    expect(
      within(metadata).getByText('2.00 KiB'),
    ).toBeInTheDocument()
  })
})


describe('Dataset sample records', () => {
  it('renders the preview table', () => {
    mockPreviewState()

    renderPreview()

    expect(
      screen.getByRole('table', {
        name: 'Dataset preview records',
      }),
    ).toBeInTheDocument()
  })

  it('displays column names and inferred types', () => {
    mockPreviewState()

    renderPreview()

    const table = screen.getByRole('table')

    for (const column of [
      'age',
      'churn',
      'income',
      'active',
    ]) {
      expect(
        within(table).getByText(column),
      ).toBeInTheDocument()
    }

    for (const type of [
      'int64',
      'object',
      'float64',
      'bool',
    ]) {
      expect(
        within(table).getByText(type),
      ).toBeInTheDocument()
    }
  })

  it('displays the correct preview row count', () => {
    mockPreviewState()

    renderPreview()

    expect(
      screen.getByText('Showing 3 of 100 rows'),
    ).toBeInTheDocument()

    expect(
      within(screen.getByRole('table'))
        .getAllByRole('row'),
    ).toHaveLength(4)
  })

  it('highlights missing values', () => {
    mockPreviewState()

    renderPreview()

    expect(
      screen.getByText('Missing', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('distinguishes empty strings from missing values', () => {
    mockPreviewState()

    renderPreview()

    expect(
      screen.getByText('Empty string'),
    ).toBeInTheDocument()
  })

  it('preserves zero and false values', () => {
    mockPreviewState()

    renderPreview()

    const table = screen.getByRole('table')

    expect(
      within(table).getByText('0', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      within(table).getByText('false', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('handles unavailable column types', () => {
    mockPreviewState({
      metadata: makeDataset({
        column_types: {},
      }),
    })

    renderPreview()

    expect(
      screen.getAllByText('Unknown'),
    ).toHaveLength(4)
  })

  it('handles an empty preview', () => {
    mockPreviewState({
      preview: makePreview({
        rows: [],
        preview_rows: 0,
      }),
    })

    renderPreview()

    expect(
      screen.getByText(
        'No sample records are available.',
      ),
    ).toBeInTheDocument()
  })
})


describe('Dataset preview application states', () => {
  it('displays the loading state', () => {
    mockPreviewState({
      metadata: null,
      preview: null,
      isLoading: true,
      isSuccess: false,
    })

    renderPreview()

    expect(
      screen.getByText(
        'Loading dataset preview...',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('table'),
    ).not.toBeInTheDocument()
  })

  it('displays preview errors', () => {
    mockPreviewState({
      metadata: null,
      preview: null,
      isSuccess: false,
      isError: true,
      error: 'Dataset is unavailable.',
    })

    renderPreview()

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Dataset is unavailable.',
    )
  })

  it('supports retrying a failed preview', async () => {
    const { reload } = mockPreviewState({
      metadata: null,
      preview: null,
      isSuccess: false,
      isError: true,
      error: 'Dataset is unavailable.',
    })

    const { user } = renderPreview()

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(reload).toHaveBeenCalledTimes(1)
  })
})
