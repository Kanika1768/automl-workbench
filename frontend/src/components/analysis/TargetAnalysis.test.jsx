
import {
  describe,
  expect,
  it,
  vi,
  beforeEach,
} from 'vitest'

import {
  act,
  render,
  screen,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { TargetAnalysis } from './TargetAnalysis'

import { getTargetAnalysis } from '../../api/analysis'

import {
  makeColumns,
  makeTargetAnalysis,
} from '../../test/analysisFixtures'

import {
  DATASET_ID,
  makeApiError,
  createDeferred,
} from '../../test/datasetFixtures'


vi.mock('../../api/analysis', () => ({
  getTargetAnalysis: vi.fn(),
}))


vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => children,

  BarChart: ({ data, children }) => (
    <div data-testid="target-chart">
      <ol>
        {data.map((item) => (
          <li key={item.id}>
            {item.label}: {item.count}
          </li>
        ))}
      </ol>

      {children}
    </div>
  ),

  Bar: ({ children }) => children ?? null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Cell: () => null,
}))


beforeEach(() => {
  vi.resetAllMocks()

  getTargetAnalysis.mockResolvedValue(
    makeTargetAnalysis(),
  )
})


function renderTarget(columns = makeColumns()) {
  const user = userEvent.setup()

  return {
    user,
    ...render(
      <TargetAnalysis
        datasetId={DATASET_ID}
        columns={columns}
      />,
    ),
  }
}


async function selectTarget(user, column = 'churn') {
  await user.selectOptions(
    screen.getByRole('combobox', {
      name: 'Target column',
    }),
    column,
  )
}


async function submitTarget(user) {
  await user.click(
    screen.getByRole('button', {
      name: 'Analyze target',
    }),
  )
}


async function analyzeTarget(
  user,
  column = 'churn',
) {
  await selectTarget(user, column)
  await submitTarget(user)
}


async function waitForResults() {
  return screen.findByRole('region', {
    name: 'Classification suitability',
  })
}


describe('Target selection', () => {
  it('displays the target analysis heading', () => {
    renderTarget()

    expect(
      screen.getByRole('heading', {
        name: 'Classification target analysis',
      }),
    ).toBeInTheDocument()
  })

  it('handles datasets without columns', () => {
    renderTarget([])

    expect(
      screen.getByRole('heading', {
        name: 'No target columns available',
      }),
    ).toBeInTheDocument()

    expect(
      getTargetAnalysis,
    ).not.toHaveBeenCalled()
  })

  it('requires a target selection before submission', () => {
    renderTarget()

    expect(
      screen.getByRole('button', {
        name: 'Analyze target',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('heading', {
        name: 'Select a classification target',
      }),
    ).toBeInTheDocument()
  })

  it('includes every dataset column as an option', () => {
    renderTarget()

    const select = screen.getByRole('combobox', {
        name: 'Target column',
    })

    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.value),
    ).toEqual([
      '',
      'age',
      'income',
      'region',
      'active',
      'churn',
    ])
  })

  it('does not analyze a target automatically', async () => {
    const { user } = renderTarget()

    await selectTarget(user)

    expect(
      getTargetAnalysis,
    ).not.toHaveBeenCalled()

    expect(
      screen.getByRole('button', {
        name: 'Analyze target',
      }),
    ).toBeEnabled()
  })

  it('submits the selected target and dataset ID', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledExactlyOnceWith(
      DATASET_ID,
      'churn',
      {
        signal: expect.any(AbortSignal),
      },
    )

    await waitForResults()
  })
})


describe('Target analysis results', () => {
  it('displays classification suitability', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)

    const suitability = await waitForResults()

    expect(
      within(suitability).getByRole('heading', {
        name: 'Suitable for classification',
      }),
    ).toBeInTheDocument()
  })

  it('displays backend training blockers', async () => {
    getTargetAnalysis.mockResolvedValue(
      makeTargetAnalysis({
        is_classification_candidate: false,
        blockers: [
          'Missing target labels must be resolved before training.',
        ],
      }),
    )

    const { user } = renderTarget()

    await analyzeTarget(user)

    const suitability = await waitForResults()

    expect(
      within(suitability).getByRole('heading', {
        name: 'Not suitable for classification',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Missing target labels must be resolved before training.',
      ),
    ).toBeInTheDocument()
  })

  it('identifies imbalanced classes', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    expect(
      screen.getByText('Imbalanced classes'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('19.00:1'),
    ).toBeInTheDocument()
  })

  it('displays backend imbalance warnings', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    expect(
      screen.getByText(
        'The target classes are imbalanced.',
      ),
    ).toBeInTheDocument()
  })

  it('handles balanced target classes', async () => {
    getTargetAnalysis.mockResolvedValue(
      makeTargetAnalysis({
        class_distribution: [
          {
            label: 'No',
            count: 50,
            percentage: 50,
          },
          {
            label: 'Yes',
            count: 50,
            percentage: 50,
          },
        ],
        majority_class_count: 50,
        minority_class_count: 50,
        imbalance_ratio: 1,
        majority_baseline_accuracy: 50,
        is_imbalanced: false,
        warnings: [],
      }),
    )

    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    expect(
      screen.getByText('No imbalance flagged'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('1.00:1'),
    ).toBeInTheDocument()
  })

  it('displays class counts and percentages', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    const distribution = screen.getByRole(
      'region',
      {
        name: 'Target class distribution',
      },
    )

    const table = within(distribution)
      .getByRole('table')

    const majorityRow = within(table)
      .getByText('No')
      .closest('tr')

    const minorityRow = within(table)
      .getByText('Yes')
      .closest('tr')

    expect(
      within(majorityRow).getByText('95'),
    ).toBeInTheDocument()

    expect(
      within(majorityRow).getByText('95.00%'),
    ).toBeInTheDocument()

    expect(
      within(minorityRow).getByText('5'),
    ).toBeInTheDocument()

    expect(
      within(minorityRow).getByText('5.00%'),
    ).toBeInTheDocument()
  })

  it('passes correct class frequencies to the chart', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    const chart = screen.getByTestId(
      'target-chart',
    )

    expect(
      within(chart)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'No: 95',
      'Yes: 5',
    ])
  })

  it('distinguishes the baseline from measured model performance', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    const explanation = screen
      .getByRole('heading', {
        name: 'Understanding the baseline',
      })
      .closest('section')

    expect(
      within(explanation).getByText('95.00%'),
    ).toBeInTheDocument()

    expect(explanation).toHaveTextContent(
      /not a measured holdout performance score/,
    )
  })

  it('handles targets without valid observations', async () => {
    getTargetAnalysis.mockResolvedValue(
      makeTargetAnalysis({
        valid_count: 0,
        missing_count: 100,
        missing_percentage: 100,
        class_count: 0,
        class_distribution: [],
        majority_class_count: 0,
        minority_class_count: 0,
        imbalance_ratio: null,
        is_imbalanced: false,
        majority_baseline_accuracy: 0,
        is_classification_candidate: false,
        warnings: [],
        blockers: [
          'Classification requires at least two distinct target classes.',
        ],
      }),
    )

    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    expect(
      screen.getByRole('heading', {
        name: 'No valid target observations',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('target-chart'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Understanding the baseline',
      }),
    ).not.toBeInTheDocument()
  })

  it('aggregates truncated class distributions correctly', async () => {
    getTargetAnalysis.mockResolvedValue(
      makeTargetAnalysis({
        total_rows: 200,
        valid_count: 200,
        class_count: 110,

        class_distribution: Array.from(
          { length: 100 },
          (_, index) => ({
            label: `Class ${index + 1}`,
            count: index < 90 ? 2 : 1,
            percentage: index < 90 ? 1 : 0.5,
          }),
        ),

        distribution_truncated: true,
        other_class_count: 10,
        other_sample_count: 10,
        majority_class_count: 2,
        minority_class_count: 1,
        imbalance_ratio: 2,
        is_imbalanced: false,
        majority_baseline_accuracy: 1,
        is_classification_candidate: false,
        warnings: [],
        blockers: [
          'Target exceeds the supported classification class limit.',
        ],
      }),
    )

    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    const distribution = screen.getByRole(
      'region',
      {
        name: 'Target class distribution',
      },
    )

    const table = within(distribution)
      .getByRole('table')

    const aggregate = within(table)
      .getByText('Remaining classes (combined)')
      .closest('tr')

    expect(
      within(aggregate).getByText('10'),
    ).toBeInTheDocument()

    expect(
      within(aggregate).getByText('5.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Truncated class distribution',
      ),
    ).toBeInTheDocument()
  })
})


describe('Target request lifecycle', () => {
  it('displays loading while analysis is pending', async () => {
    const pending = createDeferred()

    getTargetAnalysis.mockReturnValue(
      pending.promise,
    )

    const { user } = renderTarget()

    await analyzeTarget(user)

    expect(
      screen.getByText('Analyzing target...'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Analyzing...',
      }),
    ).toBeDisabled()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)

    await act(async () => {
      pending.resolve(makeTargetAnalysis())
    })

    await waitForResults()
  })

  it('displays a safe API error', async () => {
    getTargetAnalysis.mockRejectedValue(
      makeApiError(
        400,
        'Target column does not exist.',
      ),
    )

    const { user } = renderTarget()

    await analyzeTarget(user)

    expect(
      await screen.findByText(
        'Unable to analyze target',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Target column does not exist.',
      ),
    ).toBeInTheDocument()
  })

  it('recovers from an analysis failure', async () => {
    getTargetAnalysis
      .mockRejectedValueOnce(
        makeApiError(503, 'Dataset unavailable.'),
      )
      .mockResolvedValueOnce(
        makeTargetAnalysis(),
      )

    const { user } = renderTarget()

    await analyzeTarget(user)

    await user.click(
      await screen.findByRole('button', {
        name: 'Try again',
      }),
    )

    await waitForResults()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByText(
        'Unable to analyze target',
      ),
    ).not.toBeInTheDocument()
  })

  it('supports explicitly analyzing the same target again', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    await user.click(
      screen.getByRole('button', {
        name: 'Analyze again',
      }),
    )

    await waitForResults()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(2)
  })

  it('clears old results when the selected target changes', async () => {
    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    await selectTarget(user, 'region')

    expect(
      screen.queryByRole('region', {
        name: 'Classification suitability',
      }),
    ).not.toBeInTheDocument()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)

    expect(
      screen.getByRole('button', {
        name: 'Analyze target',
      }),
    ).toBeEnabled()
  })

  it('cancels a pending request when the target changes', async () => {
    const pending = createDeferred()

    getTargetAnalysis.mockReturnValue(
      pending.promise,
    )

    const { user } = renderTarget()

    await analyzeTarget(user)

    const signal =
      getTargetAnalysis.mock.calls[0][2].signal

    await selectTarget(user, 'region')

    expect(signal.aborted).toBe(true)

    await act(async () => {
      pending.resolve(makeTargetAnalysis())
    })

    expect(
      screen.queryByRole('region', {
        name: 'Classification suitability',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not restore stale results when reselecting a previous target', async () => {
    const pending = createDeferred()

    getTargetAnalysis
      .mockResolvedValueOnce(
        makeTargetAnalysis(),
      )
      .mockReturnValueOnce(
        pending.promise,
      )

    const { user } = renderTarget()

    await analyzeTarget(user)
    await waitForResults()

    await selectTarget(user, 'region')
    await selectTarget(user, 'churn')

    expect(
      screen.queryByRole('region', {
        name: 'Classification suitability',
      }),
    ).not.toBeInTheDocument()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(1)

    await submitTarget(user)

    expect(
      screen.getByText('Analyzing target...'),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Classification suitability',
      }),
    ).not.toBeInTheDocument()

    expect(
      getTargetAnalysis,
    ).toHaveBeenCalledTimes(2)

    await act(async () => {
      pending.resolve(makeTargetAnalysis())
    })

    await waitForResults()
  })

  it('ignores a late response from a superseded target', async () => {
    const first = createDeferred()
    const second = createDeferred()

    getTargetAnalysis
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { user } = renderTarget()

    await analyzeTarget(user, 'churn')
    await analyzeTarget(user, 'region')

    await act(async () => {
      second.resolve(
        makeTargetAnalysis({
          target_column: 'region',
          class_distribution: [
            {
              label: 'North',
              count: 95,
              percentage: 95,
            },
            {
              label: 'South',
              count: 5,
              percentage: 5,
            },
          ],
        }),
      )
    })

    await waitForResults()

    await act(async () => {
      first.resolve(makeTargetAnalysis())
    })

    const table = within(
      screen.getByRole('region', {
        name: 'Target class distribution',
      }),
    ).getByRole('table')

    expect(
      within(table).getByText('North'),
    ).toBeInTheDocument()

    expect(
      within(table).queryByText('No'),
    ).not.toBeInTheDocument()
  })

  it('aborts pending analysis on unmount', async () => {
    const pending = createDeferred()

    getTargetAnalysis.mockReturnValue(
      pending.promise,
    )

    const { user, unmount } = renderTarget()

    await analyzeTarget(user)

    const signal =
      getTargetAnalysis.mock.calls[0][2].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })
})
