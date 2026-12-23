import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom'

import { DatasetAnalysisPage } from './DatasetAnalysisPage'

import { getDataset } from '../api/datasets'

import {
  getDatasetAnalysis,
  getTargetAnalysis,
  DEFAULT_HISTOGRAM_BINS,
  DEFAULT_TOP_CATEGORIES,
} from '../api/analysis'

import {
  DATASET_ID,
  makeDataset,
  createDeferred,
} from '../test/datasetFixtures'

import {
  makeAnalysis,
  makeTargetAnalysis,
} from '../test/analysisFixtures'


vi.mock('../api/datasets', async (importOriginal) => ({
  ...await importOriginal(),
  getDataset: vi.fn(),
}))


vi.mock('../api/analysis', async (importOriginal) => ({
  ...await importOriginal(),
  getDatasetAnalysis: vi.fn(),
  getTargetAnalysis: vi.fn(),
}))


beforeEach(() => {
  vi.resetAllMocks()

  getDataset.mockResolvedValue(
    makeDataset(),
  )

  getDatasetAnalysis.mockResolvedValue(
    makeAnalysis(),
  )

  getTargetAnalysis.mockResolvedValue(
    makeTargetAnalysis(),
  )
})


function renderPage(datasetId = DATASET_ID) {
  const user = userEvent.setup()

  return {
    user,
    ...render(
      <MemoryRouter
        initialEntries={[
          `/datasets/${datasetId}/analysis`,
        ]}
      >
        <Routes>
          <Route
            path="/datasets/:datasetId/analysis"
            element={<DatasetAnalysisPage />}
          />
        </Routes>
      </MemoryRouter>,
    ),
  }
}


async function waitForAnalysis() {
  return screen.findByRole('navigation', {
    name: 'Analysis sections',
  })
}


async function renderPopulatedPage() {
  const view = renderPage()

  await waitForAnalysis()

  return view
}


async function selectSection(user, name) {
  const navigation = await waitForAnalysis()

  await user.click(
    within(navigation).getByRole('button', {
      name,
    }),
  )
}


describe('Dataset analysis route validation', () => {
  it('rejects an invalid dataset identifier', () => {
    renderPage('invalid-dataset-id')

    expect(
      screen.getByText('Invalid dataset ID'),
    ).toBeInTheDocument()

    expect(getDataset).not.toHaveBeenCalled()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('provides a link back to datasets', () => {
    renderPage('invalid-dataset-id')

    expect(
      screen.getByRole('link', {
        name: 'Back to datasets',
      }),
    ).toHaveAttribute('href', '/datasets')
  })
})


describe('Dataset metadata lifecycle', () => {
  it('displays loading while retrieving metadata', () => {
    getDataset.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByText('Loading dataset...'),
    ).toBeInTheDocument()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('requests metadata for the selected dataset', async () => {
    await renderPopulatedPage()

    expect(getDataset).toHaveBeenCalledWith(
      DATASET_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('displays the dataset name and filename', async () => {
    await renderPopulatedPage()

    const dataset = makeDataset()

    expect(
      screen.getByRole('heading', {
        name: dataset.name,
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(dataset.original_filename),
    ).toBeInTheDocument()
  })

  it('does not analyze a dataset when metadata fails', async () => {
    getDataset.mockRejectedValueOnce(
      new Error('Network failure'),
    )

    renderPage()

    expect(
      await screen.findByText(
        'Unable to load dataset',
      ),
    ).toBeInTheDocument()

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('recovers from a metadata request failure', async () => {
    getDataset
      .mockRejectedValueOnce(
        new Error('Network failure'),
      )
      .mockResolvedValueOnce(
        makeDataset(),
      )

    const { user } = renderPage()

    await screen.findByText(
      'Unable to load dataset',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(
      await waitForAnalysis(),
    ).toBeInTheDocument()

    expect(getDataset).toHaveBeenCalledTimes(2)
  })

  it('cancels pending metadata requests on unmount', () => {
    getDataset.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderPage()

    const [, options] = getDataset.mock.calls[0]

    expect(options.signal.aborted).toBe(false)

    unmount()

    expect(options.signal.aborted).toBe(true)
  })
})


describe('Dataset analysis lifecycle', () => {
  it('requests analysis using default settings', async () => {
    await renderPopulatedPage()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledWith(
      DATASET_ID,
      {
        bins: DEFAULT_HISTOGRAM_BINS,
        topN: DEFAULT_TOP_CATEGORIES,
        signal: expect.any(AbortSignal),
      },
    )
  })

  it('displays loading while analysis is pending', async () => {
    getDatasetAnalysis.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      await screen.findByText(
        'Analyzing dataset...',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Refresh analysis',
      }),
    ).toBeDisabled()
  })

  it('displays analysis errors', async () => {
    getDatasetAnalysis.mockRejectedValueOnce(
      new Error('Analysis failure'),
    )

    renderPage()

    expect(
      await screen.findByText(
        'Unable to analyze dataset',
      ),
    ).toBeInTheDocument()
  })

  it('recovers from an analysis request failure', async () => {
    getDatasetAnalysis
      .mockRejectedValueOnce(
        new Error('Analysis failure'),
      )
      .mockResolvedValueOnce(
        makeAnalysis(),
      )

    const { user } = renderPage()

    await screen.findByText(
      'Unable to analyze dataset',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(
      await waitForAnalysis(),
    ).toBeInTheDocument()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(2)
  })

  it('refreshes the analysis on demand', async () => {
    const { user } = await renderPopulatedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh analysis',
      }),
    )

    await waitFor(() => {
      expect(
        getDatasetAnalysis,
      ).toHaveBeenCalledTimes(2)
    })

    expect(
      await waitForAnalysis(),
    ).toBeInTheDocument()

    expect(getDataset).toHaveBeenCalledTimes(1)
  })


  it('cancels pending analysis on unmount', async () => {
    getDatasetAnalysis.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderPage()

    await screen.findByText(
      'Analyzing dataset...',
    )

    await waitFor(() => {
      expect(
        getDatasetAnalysis,
      ).toHaveBeenCalledTimes(1)
    })

    const [, options] =
      getDatasetAnalysis.mock.calls[0]

    expect(options.signal.aborted).toBe(false)

    unmount()

    expect(options.signal.aborted).toBe(true)
  })
})


describe('Analysis section navigation', () => {
  it('selects the overview section by default', async () => {
    await renderPopulatedPage()

    const navigation = await waitForAnalysis()

    expect(
      within(navigation).getByRole('button', {
        name: 'Overview',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it.each([
    'Numerical',
    'Categorical',
    'Correlations',
    'Target analysis',
  ])('supports navigation to %s', async (section) => {
    const { user } = await renderPopulatedPage()

    await selectSection(user, section)

    const navigation = await waitForAnalysis()

    expect(
      within(navigation).getByRole('button', {
        name: section,
      }),
    ).toHaveAttribute('aria-pressed', 'true')

    expect(
      within(navigation).getByRole('button', {
        name: 'Overview',
      }),
    ).toHaveAttribute('aria-pressed', 'false')

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })

  it('allows users to return to the overview', async () => {
    const { user } = await renderPopulatedPage()

    await selectSection(user, 'Numerical')

    await selectSection(user, 'Overview')

    const navigation = await waitForAnalysis()

    expect(
      within(navigation).getByRole('button', {
        name: 'Overview',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('connects target analysis to the current dataset', async () => {
    const { user } = await renderPopulatedPage()

    await selectSection(user, 'Target analysis')

    expect(
      screen.getByRole('heading', {
        name: 'Classification target analysis',
      }),
    ).toBeInTheDocument()

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Target column',
      }),
      'churn',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Analyze target',
      }),
    )

    expect(
      await screen.findByRole('region', {
        name: 'Classification suitability',
      }),
    ).toBeInTheDocument()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })
})


describe('Analysis settings', () => {
  it('displays default analysis settings', async () => {
    await renderPopulatedPage()

    expect(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
    ).toHaveValue(
      String(DEFAULT_HISTOGRAM_BINS),
    )

    expect(
      screen.getByRole('combobox', {
        name: 'Top categories',
      }),
    ).toHaveValue(
      String(DEFAULT_TOP_CATEGORIES),
    )

    expect(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    ).toBeDisabled()
  })

  it('does not request analysis before applying settings', async () => {
    const { user } = await renderPopulatedPage()

    const bins =
      DEFAULT_HISTOGRAM_BINS === 50 ? 30 : 50

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
      String(bins),
    )

    expect(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    ).toBeEnabled()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(1)
  })

  it('requests analysis using applied settings', async () => {
    const { user } = await renderPopulatedPage()

    const bins =
      DEFAULT_HISTOGRAM_BINS === 50 ? 30 : 50

    const topN =
      DEFAULT_TOP_CATEGORIES === 30 ? 50 : 30

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
      String(bins),
    )

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Top categories',
      }),
      String(topN),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    )

    await waitFor(() => {
      expect(
        getDatasetAnalysis,
      ).toHaveBeenLastCalledWith(
        DATASET_ID,
        {
          bins,
          topN,
          signal: expect.any(AbortSignal),
        },
      )
    })

    expect(
      await waitForAnalysis(),
    ).toBeInTheDocument()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(2)

    expect(getDataset).toHaveBeenCalledTimes(1)

    expect(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    ).toBeDisabled()
  })

  it('preserves the active section after applying settings', async () => {
    const { user } = await renderPopulatedPage()

    await selectSection(user, 'Numerical')

    const bins =
      DEFAULT_HISTOGRAM_BINS === 50 ? 30 : 50

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
      String(bins),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    )

    const navigation = await waitForAnalysis()

    expect(
      within(navigation).getByRole('button', {
        name: 'Numerical',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })
})


describe('Stale metadata response protection', () => {
  it('does not start analysis after the page unmounts', async () => {
    let resolveMetadata

    getDataset.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveMetadata = resolve
      }),
    )

    const { unmount } = renderPage()

    unmount()

    await act(async () => {
      resolveMetadata(makeDataset())
    })

    expect(
      getDatasetAnalysis,
    ).not.toHaveBeenCalled()
  })
})

describe('Dataset switching', () => {
  const SECOND_DATASET_ID =
    '123e4567-e89b-12d3-a456-426614174001'

  function DatasetSwitchingHarness() {
    const navigate = useNavigate()

    return (
      <>
        <button
          type="button"
          onClick={() =>
            navigate(
              `/datasets/${SECOND_DATASET_ID}/analysis`,
            )
          }
        >
          Switch dataset
        </button>

        <Routes>
          <Route
            path="/datasets/:datasetId/analysis"
            element={<DatasetAnalysisPage />}
          />
        </Routes>
      </>
    )
  }

  function renderSwitchingPage() {
    return {
      user: userEvent.setup(),
      ...render(
        <MemoryRouter
          initialEntries={[
            `/datasets/${DATASET_ID}/analysis`,
          ]}
        >
          <DatasetSwitchingHarness />
        </MemoryRouter>,
      ),
    }
  }

  function configureSecondDataset() {
    getDataset.mockImplementation((datasetId) =>
      Promise.resolve(
        datasetId === SECOND_DATASET_ID
          ? makeDataset({
              id: SECOND_DATASET_ID,
              name: 'second_dataset',
              original_filename: 'second_dataset.csv',
            })
          : makeDataset(),
      ),
    )

    getDatasetAnalysis.mockImplementation(
      (datasetId) =>
        Promise.resolve(
          makeAnalysis({
            dataset_id: datasetId,
          }),
        ),
    )
  }

  async function switchDataset(user) {
    await user.click(
      screen.getByRole('button', {
        name: 'Switch dataset',
      }),
    )
  }

  it('cancels pending metadata when switching datasets', async () => {
    configureSecondDataset()

    const pendingMetadata = createDeferred()

    getDataset.mockReturnValueOnce(
      pendingMetadata.promise,
    )

    const { user } = renderSwitchingPage()

    const [, options] =
      getDataset.mock.calls[0]

    expect(options.signal.aborted).toBe(false)

    await switchDataset(user)

    expect(options.signal.aborted).toBe(true)

    expect(
      await screen.findByRole('heading', {
        name: 'second_dataset',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      await waitForAnalysis(),
    ).toBeInTheDocument()
  })

  it('ignores late metadata from the previous dataset', async () => {
    configureSecondDataset()

    const pendingMetadata = createDeferred()

    getDataset.mockReturnValueOnce(
      pendingMetadata.promise,
    )

    const { user } = renderSwitchingPage()

    await switchDataset(user)

    await waitForAnalysis()

    await act(async () => {
      pendingMetadata.resolve(
        makeDataset({
          name: 'stale_dataset',
        }),
      )
    })

    expect(
      screen.getByRole('heading', {
        name: 'second_dataset',
        level: 1,
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('stale_dataset'),
    ).not.toBeInTheDocument()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledTimes(1)

    expect(
      getDatasetAnalysis,
    ).toHaveBeenCalledWith(
      SECOND_DATASET_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )
  })

  it('cancels pending analysis when switching datasets', async () => {
    configureSecondDataset()

    const pendingAnalysis = createDeferred()

    getDatasetAnalysis.mockReturnValueOnce(
      pendingAnalysis.promise,
    )

    const { user } = renderSwitchingPage()

    await screen.findByText(
      'Analyzing dataset...',
    )

    const [, options] =
      getDatasetAnalysis.mock.calls[0]

    expect(options.signal.aborted).toBe(false)

    await switchDataset(user)

    expect(options.signal.aborted).toBe(true)

    await waitForAnalysis()

    expect(
      getDatasetAnalysis,
    ).toHaveBeenLastCalledWith(
      SECOND_DATASET_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    await act(async () => {
      pendingAnalysis.resolve(
        makeAnalysis(),
      )
    })

    expect(
      screen.getByRole('heading', {
        name: 'second_dataset',
        level: 1,
      }),
    ).toBeInTheDocument()
  })

  it('resets navigation and settings for a different dataset', async () => {
    configureSecondDataset()

    const { user } = renderSwitchingPage()

    await waitForAnalysis()

    await selectSection(user, 'Numerical')

    const bins =
      DEFAULT_HISTOGRAM_BINS === 50 ? 30 : 50

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
      String(bins),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Apply settings',
      }),
    )

    await waitForAnalysis()

    await switchDataset(user)

    const navigation = await waitForAnalysis()

    expect(
      within(navigation).getByRole('button', {
        name: 'Overview',
      }),
    ).toHaveAttribute('aria-pressed', 'true')

    expect(
      screen.getByRole('combobox', {
        name: 'Histogram bins',
      }),
    ).toHaveValue(
      String(DEFAULT_HISTOGRAM_BINS),
    )

    expect(
      screen.getByRole('combobox', {
        name: 'Top categories',
      }),
    ).toHaveValue(
      String(DEFAULT_TOP_CATEGORIES),
    )

    expect(
      getDatasetAnalysis,
    ).toHaveBeenLastCalledWith(
      SECOND_DATASET_ID,
      {
        bins: DEFAULT_HISTOGRAM_BINS,
        topN: DEFAULT_TOP_CATEGORIES,
        signal: expect.any(AbortSignal),
      },
    )
  })
})