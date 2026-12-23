
import { useState } from 'react'

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { DatasetPicker } from './DatasetPicker'

import {
  listDatasets,
} from '../../../api/datasets'

import {
  DATASET_ID,
  makeDataset,
  makeDatasetList,
  makeApiError,
  createDeferred,
} from '../../../test/datasetFixtures'


// ==========================================================
// API boundary
// ==========================================================

vi.mock('../../../api/datasets', async (importOriginal) => {
  const actual = await importOriginal()

  return {
    ...actual,
    listDatasets: vi.fn(),
  }
})


// ==========================================================
// Fixtures
// ==========================================================

const SECOND_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174010'

const THIRD_DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174011'

const FIRST_DATASET = makeDataset({
  id: DATASET_ID,
  name: 'Customer churn',
  original_filename: 'customer_churn.csv',
  row_count: 1000,
  file_size_bytes: 2048,
})

const SECOND_DATASET = makeDataset({
  id: SECOND_DATASET_ID,
  name: 'Employee attrition',
  original_filename: 'employee_attrition.csv',
  row_count: 1470,
})

const THIRD_DATASET = makeDataset({
  id: THIRD_DATASET_ID,
  name: 'Loan approval',
  original_filename: 'loan_approval.csv',
  row_count: 614,
})

const DATASETS = [
  FIRST_DATASET,
  SECOND_DATASET,
  THIRD_DATASET,
]


// ==========================================================
// Helpers
// ==========================================================

function renderPicker(overrides = {}) {
  const props = {
    selectedDatasetId: '',
    selectedDataset: null,
    onSelect: vi.fn(),
    ...overrides,
  }

  return {
    ...render(<DatasetPicker {...props} />),
    props,
  }
}

async function waitForDatasets() {
  await screen.findByRole('radio', {
    name: /customer churn/i,
  })
}

function getDatasetRadio(name) {
  return screen.getByRole('radio', {
    name,
  })
}

function mockPaginatedDatasets() {
  const datasets = Array.from(
    { length: 41 },
    (_, index) => makeDataset({
      id:
        `123e4567-e89b-12d3-a456-${String(index + 100).padStart(12, '0')}`,
      name: `Dataset ${index + 1}`,
      original_filename: `dataset_${index + 1}.csv`,
    }),
  )

  listDatasets.mockImplementation(
    async ({ limit, offset }) =>
      makeDatasetList(
        datasets.slice(offset, offset + limit),
        {
          total: datasets.length,
          limit,
          offset,
        },
      ),
  )

  return datasets
}

function ControlledPicker({
  datasets = DATASETS,
  initialDatasetId = '',
  ...props
}) {
  const [
    selectedDatasetId,
    setSelectedDatasetId,
  ] = useState(initialDatasetId)

  const selectedDataset =
    datasets.find(
      (dataset) =>
        dataset.id === selectedDatasetId,
    ) ?? null

  return (
    <DatasetPicker
      selectedDatasetId={selectedDatasetId}
      selectedDataset={selectedDataset}
      onSelect={setSelectedDatasetId}
      {...props}
    />
  )
}

beforeEach(() => {
  vi.resetAllMocks()

  listDatasets.mockResolvedValue(
    makeDatasetList(DATASETS),
  )
})


// ==========================================================
// Rendering
// ==========================================================

describe('DatasetPicker rendering', () => {
  it('renders the dataset section', () => {
    renderPicker()

    expect(
      screen.getByRole('region', {
        name: 'Dataset',
      }),
    ).toBeInTheDocument()
  })

  it('renders the dataset selection instructions', () => {
    renderPicker()

    expect(
      screen.getByText(
        /choose the dataset that will be used/i,
      ),
    ).toBeInTheDocument()
  })

  it('loads all datasets on the first page', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.getAllByRole('radio'),
    ).toHaveLength(3)
  })

  it.each(DATASETS.map((dataset) => [dataset]))(
    'renders dataset $name',
    async (dataset) => {
      renderPicker()

      await waitForDatasets()

      expect(
        screen.getByText(dataset.name),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          dataset.original_filename,
        ),
      ).toBeInTheDocument()
    },
  )

  it('formats dataset row counts', async () => {
    renderPicker()

    expect(
      await screen.findByText('1,000 rows'),
    ).toBeInTheDocument()
  })

  it('renders dataset column counts', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.getAllByText('4 columns'),
    ).toHaveLength(3)
  })

  it('formats dataset file sizes', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.getAllByText('2.00 KiB').length,
    ).toBeGreaterThan(0)
  })

  it('renders the total available dataset count', async () => {
    renderPicker()

    expect(
      await screen.findByText(
        '3 datasets available',
      ),
    ).toBeInTheDocument()
  })

  it('does not render pagination for a single page', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.queryByRole('navigation', {
        name: 'Dataset picker pagination',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not render a selected dataset summary initially', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.queryByText('Selected dataset'),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// API integration
// ==========================================================

describe('DatasetPicker API integration', () => {
  it('requests the first page with the default page size', async () => {
    renderPicker()

    await waitForDatasets()

    expect(listDatasets).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })

  it('refreshes the available datasets', async () => {
    renderPicker()

    await waitForDatasets()

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    )

    await waitFor(() => {
      expect(listDatasets)
        .toHaveBeenCalledTimes(2)
    })

    await waitForDatasets()
  })

  it('displays updated datasets after refreshing', async () => {
    renderPicker()

    await waitForDatasets()

    listDatasets.mockResolvedValueOnce(
      makeDatasetList([SECOND_DATASET]),
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    )

    await screen.findByText(
        '1 dataset available',
    )

    expect(
      screen.queryByRole('radio', {
        name: /customer churn/i,
      }),
    ).not.toBeInTheDocument()

    expect(
      getDatasetRadio(/employee attrition/i),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Dataset selection
// ==========================================================

describe('DatasetPicker selection', () => {
  it('starts with no checked dataset', async () => {
    renderPicker()

    await waitForDatasets()

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
  })

  it.each(DATASETS.map((dataset) => [dataset]))(
    'reports selection of $name',
    async (dataset) => {
      const { props } = renderPicker()

      await waitForDatasets()

      fireEvent.click(
        getDatasetRadio(
          new RegExp(dataset.name, 'i'),
        ),
      )

      expect(props.onSelect)
        .toHaveBeenCalledTimes(1)

      expect(props.onSelect)
        .toHaveBeenCalledWith(dataset.id)
    },
  )

  it('reflects the selected dataset ID', async () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    await waitForDatasets()

    expect(
      getDatasetRadio(/customer churn/i),
    ).toBeChecked()

    expect(
      getDatasetRadio(/employee attrition/i),
    ).not.toBeChecked()
  })

  it('renders the selected badge', async () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    await waitForDatasets()

    expect(
      screen.getByText('Selected'),
    ).toBeInTheDocument()
  })

  it('updates selection in a controlled parent', async () => {
    render(<ControlledPicker />)

    await waitForDatasets()

    fireEvent.click(
      getDatasetRadio(/customer churn/i),
    )

    expect(
      getDatasetRadio(/customer churn/i),
    ).toBeChecked()

    expect(
      screen.getByText('Selected dataset'),
    ).toBeInTheDocument()
  })

  it('supports changing the selected dataset', async () => {
    render(<ControlledPicker />)

    await waitForDatasets()

    fireEvent.click(
      getDatasetRadio(/customer churn/i),
    )

    fireEvent.click(
      getDatasetRadio(/employee attrition/i),
    )

    expect(
      getDatasetRadio(/customer churn/i),
    ).not.toBeChecked()

    expect(
      getDatasetRadio(/employee attrition/i),
    ).toBeChecked()
  })

  it('uses the same radio group for all datasets', async () => {
    renderPicker()

    await waitForDatasets()

    const radios = screen.getAllByRole('radio')

    const groupNames = new Set(
      radios.map((radio) => radio.name),
    )

    expect(groupNames.size).toBe(1)

    expect(radios[0].name).not.toBe('')
  })

   it('uses the dataset identifier as the radio value', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      getDatasetRadio(/customer churn/i),
    ).toHaveAttribute('value', DATASET_ID)
  })
})


// ==========================================================
// Pagination
// ==========================================================

describe('DatasetPicker pagination', () => {
  it('renders pagination for multiple pages', async () => {
    mockPaginatedDatasets()

    renderPicker()

    expect(
      await screen.findByText('Page 1 of 3'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('navigation', {
        name: 'Dataset picker pagination',
      }),
    ).toBeInTheDocument()
  })

  it('disables previous navigation on the first page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    expect(
      screen.getByRole('button', {
        name: 'Previous dataset page',
      }),
    ).toBeDisabled()
  })

  it('enables next navigation on the first page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    expect(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    ).toBeEnabled()
  })

  it('requests the correct offset for the second page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    expect(listDatasets)
      .toHaveBeenLastCalledWith({
        limit: 20,
        offset: 20,
        signal: expect.any(AbortSignal),
      })
  })

  it('renders the datasets belonging to the new page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    expect(
      getDatasetRadio(/^Dataset 21\b/i),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('radio', {
        name: /^Dataset 1\b/i,
      }),
    ).not.toBeInTheDocument()
  })

  it('returns to the previous page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Previous dataset page',
      }),
    )

    await screen.findByText('Page 1 of 3')

    expect(listDatasets)
      .toHaveBeenLastCalledWith({
        limit: 20,
        offset: 0,
        signal: expect.any(AbortSignal),
      })
  })

  it('disables next navigation on the final page', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    for (const page of [2, 3]) {
      fireEvent.click(
        screen.getByRole('button', {
          name: 'Next dataset page',
        }),
      )

      await screen.findByText(
        `Page ${page} of 3`,
      )
    }

    expect(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    ).toBeDisabled()

    expect(
      screen.getAllByRole('radio'),
    ).toHaveLength(1)
  })

  it('preserves the selected dataset across pages', async () => {
    const datasets = mockPaginatedDatasets()

    render(
      <ControlledPicker datasets={datasets} />,
    )

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      getDatasetRadio(/^Dataset 1\b/i),
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    expect(
      screen.getByText('Selected dataset'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Dataset 1'),
    ).toBeInTheDocument()

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
  })

  it('restores the checked radio when returning to its page', async () => {
    const datasets = mockPaginatedDatasets()

    render(
      <ControlledPicker datasets={datasets} />,
    )

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      getDatasetRadio(/^Dataset 1\b/i),
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Previous dataset page',
      }),
    )

    await screen.findByText('Page 1 of 3')

    expect(
      getDatasetRadio(/^Dataset 1\b/i),
    ).toBeChecked()
  })

  it('refreshes the current page without returning to page one', async () => {
    mockPaginatedDatasets()

    renderPicker()

    await screen.findByText('Page 1 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    )

    await screen.findByText('Page 2 of 3')

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    )

    await waitFor(() => {
      expect(listDatasets)
        .toHaveBeenCalledTimes(3)
    })

    await screen.findByText('Page 2 of 3')

    expect(listDatasets)
      .toHaveBeenLastCalledWith({
        limit: 20,
        offset: 20,
        signal: expect.any(AbortSignal),
      })
  })
})


// ==========================================================
// Loading and empty states
// ==========================================================

describe('DatasetPicker loading and empty states', () => {
  it('renders the loading state while retrieving datasets', () => {
    listDatasets.mockReturnValue(
      new Promise(() => {}),
    )

    renderPicker()

    expect(
      screen.getByText('Loading datasets...'),
    ).toBeInTheDocument()
  })

  it('disables refresh while loading', () => {
    listDatasets.mockReturnValue(
      new Promise(() => {}),
    )

    renderPicker()

    expect(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    ).toBeDisabled()
  })

  it('does not display dataset options while loading', () => {
    listDatasets.mockReturnValue(
      new Promise(() => {}),
    )

    renderPicker()

    expect(
      screen.queryAllByRole('radio'),
    ).toHaveLength(0)
  })

  it('renders datasets after loading completes', async () => {
    const request = createDeferred()

    listDatasets.mockReturnValue(
      request.promise,
    )

    renderPicker()

    expect(
      screen.getByText('Loading datasets...'),
    ).toBeInTheDocument()

    await act(async () => {
      request.resolve(
        makeDatasetList(DATASETS),
      )
    })

    await waitForDatasets()

    expect(
      screen.queryByText('Loading datasets...'),
    ).not.toBeInTheDocument()
  })

  it('renders an empty state when no datasets exist', async () => {
    listDatasets.mockResolvedValue(
      makeDatasetList([]),
    )

    renderPicker()

    expect(
      await screen.findByText(
        'No datasets available',
      ),
    ).toBeInTheDocument()
  })

  it('explains how to resolve an empty dataset collection', async () => {
    listDatasets.mockResolvedValue(
      makeDatasetList([]),
    )

    renderPicker()

    expect(
      await screen.findByText(
        /upload a dataset in the datasets workspace/i,
      ),
    ).toBeInTheDocument()
  })

  it('does not display radio buttons for an empty collection', async () => {
    listDatasets.mockResolvedValue(
      makeDatasetList([]),
    )

    renderPicker()

    await screen.findByText(
      'No datasets available',
    )

    expect(
      screen.queryAllByRole('radio'),
    ).toHaveLength(0)
  })
})


// ==========================================================
// API errors
// ==========================================================

describe('DatasetPicker API errors', () => {
  it('renders an error state after a failed request', async () => {
    listDatasets.mockRejectedValue(
      makeApiError(500, 'Internal details'),
    )

    renderPicker()

    expect(
      await screen.findByText(
        'Unable to load datasets',
      ),
    ).toBeInTheDocument()
  })

  it('does not expose internal server error details', async () => {
    listDatasets.mockRejectedValue(
      makeApiError(500, 'Sensitive server details'),
    )

    renderPicker()

    expect(
      await screen.findByText(
        'An unexpected server error occurred.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByText(
        'Sensitive server details',
      ),
    ).not.toBeInTheDocument()
  })

  it('supports retrying a failed dataset request', async () => {
    listDatasets.mockRejectedValueOnce(
      makeApiError(503, 'Unavailable'),
    )

    renderPicker()

    await screen.findByText(
      'Unable to load datasets',
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    await waitForDatasets()

    expect(listDatasets)
      .toHaveBeenCalledTimes(2)
  })

  it('removes the error after a successful retry', async () => {
    listDatasets.mockRejectedValueOnce(
      makeApiError(500, 'Unavailable'),
    )

    renderPicker()

    await screen.findByText(
      'Unable to load datasets',
    )

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    await waitForDatasets()

    expect(
      screen.queryByText(
        'Unable to load datasets',
      ),
    ).not.toBeInTheDocument()
  })

  it('preserves the selected dataset when listing fails', async () => {
    listDatasets.mockRejectedValue(
      makeApiError(500, 'Unavailable'),
    )

    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    await screen.findByText(
      'Unable to load datasets',
    )

    expect(
      screen.getByText('Selected dataset'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()
  })
})


// ==========================================================
// Selected dataset metadata
// ==========================================================

describe('DatasetPicker selected metadata', () => {
  it('renders the selected dataset summary', async () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    await waitForDatasets()

    expect(
      screen.getByText('Selected dataset'),
    ).toBeInTheDocument()
  })

  it('renders the identifier when metadata is unavailable', () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: null,
      locked: true,
    })

    expect(
      screen.getByText(`Dataset ID: ${DATASET_ID}`),
    ).toBeInTheDocument()
  })

  it('does not display stale metadata for another dataset', () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: SECOND_DATASET,
      locked: true,
    })

    expect(
      screen.queryByText('Employee attrition'),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText(`Dataset ID: ${DATASET_ID}`),
    ).toBeInTheDocument()
  })

  it('renders the metadata loading status', () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      metadataLoading: true,
      locked: true,
    })

    expect(
      screen.getByRole('status'),
    ).toHaveTextContent(
      'Loading selected dataset metadata...',
    )
  })

  it('renders a metadata retrieval error', () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      metadataError: 'Dataset could not be loaded.',
      locked: true,
    })

    expect(
      screen.getByText(
        'Dataset metadata unavailable',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Dataset could not be loaded.',
      ),
    ).toBeInTheDocument()
  })

  it('calls the metadata retry handler', () => {
    const onRetryMetadata = vi.fn()

    renderPicker({
      selectedDatasetId: DATASET_ID,
      metadataError: 'Metadata unavailable.',
      onRetryMetadata,
      locked: true,
    })

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    )

    expect(onRetryMetadata)
      .toHaveBeenCalledTimes(1)
  })

  it('does not render a retry button without a retry handler', () => {
    renderPicker({
      selectedDatasetId: DATASET_ID,
      metadataError: 'Metadata unavailable.',
      locked: true,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Retry dataset metadata',
      }),
    ).not.toBeInTheDocument()
  })

  it('ignores metadata status when no dataset is selected', async () => {
    renderPicker({
      metadataLoading: true,
      metadataError: 'Metadata unavailable.',
    })

    await waitForDatasets()

    expect(
      screen.queryByText(
        'Loading selected dataset metadata...',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'Dataset metadata unavailable',
      ),
    ).not.toBeInTheDocument()
  })

  it('updates the summary when metadata becomes available', () => {
    const { rerender, props } = renderPicker({
      selectedDatasetId: DATASET_ID,
      selectedDataset: null,
      locked: true,
    })

    expect(
      screen.getByText(`Dataset ID: ${DATASET_ID}`),
    ).toBeInTheDocument()

    rerender(
      <DatasetPicker
        {...props}
        selectedDataset={FIRST_DATASET}
      />,
    )

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText(`Dataset ID: ${DATASET_ID}`),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Locked edit mode
// ==========================================================

describe('DatasetPicker locked mode', () => {
  it('renders the associated dataset', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    expect(
      screen.getByText('Associated dataset'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Customer churn'),
    ).toBeInTheDocument()
  })

  it('explains why the dataset cannot be changed', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
    })

    expect(
      screen.getByText(
        /dataset association cannot be changed/i,
      ),
    ).toBeInTheDocument()
  })

  it('does not request the dataset collection', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
      selectedDataset: FIRST_DATASET,
    })

    expect(listDatasets).not.toHaveBeenCalled()
  })

  it('does not render selectable dataset options', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
    })

    expect(
      screen.queryAllByRole('radio'),
    ).toHaveLength(0)
  })

  it('does not render the collection refresh button', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Refresh datasets',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not render collection pagination', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
    })

    expect(
      screen.queryByRole('navigation'),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Disabled state
// ==========================================================

describe('DatasetPicker disabled state', () => {
  it('disables all dataset radio buttons', async () => {
    renderPicker({
      disabled: true,
    })

    await waitForDatasets()

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled()
    }
  })

  it('disables the refresh button', async () => {
    renderPicker({
      disabled: true,
    })

    await waitForDatasets()

    expect(
      screen.getByRole('button', {
        name: 'Refresh datasets',
      }),
    ).toBeDisabled()
  })

  it('disables pagination controls', async () => {
    mockPaginatedDatasets()

    renderPicker({
      disabled: true,
    })

    await screen.findByText('Page 1 of 3')

    expect(
      screen.getByRole('button', {
        name: 'Previous dataset page',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    ).toBeDisabled()
  })

  it('disables metadata retry', () => {
    renderPicker({
      locked: true,
      disabled: true,
      selectedDatasetId: DATASET_ID,
      metadataError: 'Metadata unavailable.',
      onRetryMetadata: vi.fn(),
    })

    expect(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    ).toBeDisabled()
  })

  it('disables metadata retry during metadata loading', () => {
    renderPicker({
      locked: true,
      selectedDatasetId: DATASET_ID,
      metadataLoading: true,
      metadataError: 'Metadata unavailable.',
      onRetryMetadata: vi.fn(),
    })

    expect(
      screen.getByRole('button', {
        name: 'Retry dataset metadata',
      }),
    ).toBeDisabled()
  })

  it('does not offer collection retry while disabled', async () => {
    listDatasets.mockRejectedValue(
      makeApiError(500, 'Unavailable'),
    )

    renderPicker({
      disabled: true,
    })

    await screen.findByText(
      'Unable to load datasets',
    )

    expect(
      screen.queryByRole('button', {
        name: 'Try again',
      }),
    ).not.toBeInTheDocument()
  })
})


// ==========================================================
// Validation and accessibility
// ==========================================================

describe('DatasetPicker validation and accessibility', () => {
  it('renders the supplied validation error', async () => {
    renderPicker({
      error: 'Select a dataset.',
    })

    await waitForDatasets()

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent('Select a dataset.')
  })

  it('marks the dataset group as invalid', async () => {
    renderPicker({
      error: 'Select a dataset.',
    })

    await waitForDatasets()

    expect(
      screen.getByRole('group', {
        name: 'Available datasets',
      }),
    ).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('associates the validation error with the dataset group', async () => {
    renderPicker({
      error: 'Select a dataset.',
    })

    await waitForDatasets()

    expect(
      screen.getByRole('group', {
        name: 'Available datasets',
      }),
    ).toHaveAccessibleDescription(
      'Select a dataset.',
    )
  })

  it('does not mark the dataset group invalid without an error', async () => {
    renderPicker()

    await waitForDatasets()

    expect(
      screen.getByRole('group', {
        name: 'Available datasets',
      }),
    ).not.toHaveAttribute('aria-invalid')
  })

  it('removes validation feedback when the error is cleared', async () => {
    const { rerender, props } = renderPicker({
      error: 'Select a dataset.',
    })

    await waitForDatasets()

    rerender(
      <DatasetPicker
        {...props}
        error={undefined}
      />,
    )

    expect(
      screen.queryByText('Select a dataset.'),
    ).not.toBeInTheDocument()
  })

  it('groups all dataset options under an accessible legend', async () => {
    renderPicker()

    await waitForDatasets()

    const group = screen.getByRole('group', {
      name: 'Available datasets',
    })

    expect(
      within(group).getAllByRole('radio'),
    ).toHaveLength(3)
  })
})


// ==========================================================
// Request lifecycle
// ==========================================================

describe('DatasetPicker request lifecycle', () => {
  it('cancels the pending dataset request on unmount', async () => {
    listDatasets.mockReturnValue(
      new Promise(() => {}),
    )

    const { unmount } = renderPicker()

    await waitFor(() => {
      expect(listDatasets)
        .toHaveBeenCalledTimes(1)
    })

    const { signal } =
      listDatasets.mock.calls[0][0]

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it('cancels collection retrieval when entering locked mode', async () => {
    listDatasets.mockReturnValue(
      new Promise(() => {}),
    )

    const { rerender, props } = renderPicker()

    await waitFor(() => {
      expect(listDatasets)
        .toHaveBeenCalledTimes(1)
    })

    const { signal } =
      listDatasets.mock.calls[0][0]

    rerender(
      <DatasetPicker
        {...props}
        locked
        selectedDatasetId={DATASET_ID}
        selectedDataset={FIRST_DATASET}
      />,
    )

    expect(signal.aborted).toBe(true)

    expect(
      screen.getByText('Associated dataset'),
    ).toBeInTheDocument()
  })

  it('does not retrieve the collection again when selection changes', async () => {
    render(<ControlledPicker />)

    await waitForDatasets()

    fireEvent.click(
      getDatasetRadio(/customer churn/i),
    )

    fireEvent.click(
      getDatasetRadio(/employee attrition/i),
    )

    expect(listDatasets)
      .toHaveBeenCalledTimes(1)
  })
})
