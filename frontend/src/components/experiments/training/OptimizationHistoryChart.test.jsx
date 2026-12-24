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

import {
  OptimizationHistoryChart,
} from './OptimizationHistoryChart'


vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => children,

  LineChart: ({ data, children }) => (
    <div data-testid="optimization-chart">
      <pre data-testid="chart-data">
        {JSON.stringify(data)}
      </pre>

      {children}
    </div>
  ),

  Line: ({
    dataKey,
    type,
    stroke,
    connectNulls,
  }) => (
    <div
      data-testid={`series-${dataKey}`}
      data-line-type={type}
      data-stroke={stroke}
      data-connect-nulls={String(connectNulls)}
    />
  ),

  ReferenceLine: ({ y }) => (
    <div
      data-testid="baseline-reference"
      data-score={y}
    />
  ),

  YAxis: ({ domain }) => (
    <div
      data-testid="score-axis"
      data-domain={JSON.stringify(domain)}
    />
  ),

  XAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}))


function makeCandidate(
  score,
  status = 'success',
) {
  return {
    status,
    mean_score: score,
  }
}


function makeTrial(
  trialNumber,
  score,
  status = 'success',
) {
  return {
    trial_number: trialNumber,
    result: makeCandidate(score, status),
  }
}


function makeHistory(overrides = {}) {
  return {
    baseline: makeCandidate(0.8),
    best_trial_number: 2,
    requested_trials: 5,
    trials: [
      makeTrial(0, 0.78),
      makeTrial(1, null, 'failed'),
      makeTrial(2, 0.85),
    ],
    ...overrides,
  }
}


function renderChart(
  history = makeHistory(),
) {
  return render(
    <OptimizationHistoryChart
      history={history}
      selectionMetric="f1_macro"
    />,
  )
}


function getChartData() {
  return JSON.parse(
    screen.getByTestId('chart-data').textContent,
  )
}


describe('OptimizationHistoryChart', () => {
  it('renders the chart with a fixed normalized score axis', () => {
    renderChart()

    expect(
      screen.getByRole('region', {
        name: 'Optimization history chart',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByTestId('score-axis'),
    ).toHaveAttribute(
      'data-domain',
      '[0,1]',
    )
  })

  it('passes recorded trial scores without inventing missing values', () => {
    renderChart()

    const points = getChartData()

    expect(
      points.map(
        (point) => point.trialNumber,
      ),
    ).toEqual([0, 1, 2])

    expect(
      points.map(
        (point) => point.trialScore,
      ),
    ).toEqual([0.78, null, 0.85])

    expect(
      points.map(
        (point) => point.bestObservedScore,
      ),
    ).toEqual([0.8, 0.8, 0.85])
  })

  it('uses a step line for the cumulative best score', () => {
    renderChart()

    expect(
      screen.getByTestId(
        'series-bestObservedScore',
      ),
    ).toHaveAttribute(
      'data-line-type',
      'stepAfter',
    )

    expect(
      screen.getByTestId('series-trialScore'),
    ).toHaveAttribute(
      'data-stroke',
      'none',
    )

    expect(
      screen.getByTestId('series-trialScore'),
    ).toHaveAttribute(
      'data-connect-nulls',
      'false',
    )
  })

  it('displays a successful baseline reference', () => {
    renderChart()

    expect(
      screen.getByTestId('baseline-reference'),
    ).toHaveAttribute(
      'data-score',
      '0.8',
    )

    expect(
      screen.getByText('Baseline CV', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })

  it('omits the baseline reference when the baseline fails', () => {
    renderChart(
      makeHistory({
        baseline: makeCandidate(
          null,
          'failed',
        ),
      }),
    )

    expect(
      screen.queryByTestId('baseline-reference'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText('Baseline CV', {
        exact: true,
      }),
    ).not.toBeInTheDocument()
  })

  it('highlights only the persisted selected trial', () => {
    renderChart()

    expect(
      screen.getByTestId('series-selectedScore'),
    ).toBeInTheDocument()

    expect(
      getChartData().map(
        (point) => point.selectedScore,
      ),
    ).toEqual([null, null, 0.85])
  })

  it('omits the selected trial series when the baseline is retained', () => {
    renderChart(
      makeHistory({
        baseline: makeCandidate(0.9),
        best_trial_number: null,
      }),
    )

    expect(
      screen.queryByTestId(
        'series-selectedScore',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText('Selected trial', {
        exact: true,
      }),
    ).not.toBeInTheDocument()
  })

  it('displays an empty state when no trials were recorded', () => {
    renderChart(
      makeHistory({
        trials: [],
        best_trial_number: null,
      }),
    )

    expect(
      screen.getByText(
        /No optimization trials were recorded/,
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('optimization-chart'),
    ).not.toBeInTheDocument()
  })

  it('does not display a performance chart when every configuration fails', () => {
    renderChart(
      makeHistory({
        baseline: makeCandidate(
          null,
          'failed',
        ),
        trials: [
          makeTrial(0, null, 'failed'),
          makeTrial(1, null, 'skipped'),
        ],
        best_trial_number: null,
      }),
    )

    expect(
      screen.getByText(
        /No configuration completed cross-validation successfully/,
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('optimization-chart'),
    ).not.toBeInTheDocument()
  })

  it('preserves a successful baseline when all search trials fail', () => {
    renderChart(
      makeHistory({
        trials: [
          makeTrial(0, null, 'failed'),
          makeTrial(1, null, 'skipped'),
        ],
        best_trial_number: null,
      }),
    )

    expect(
      screen.getByTestId('baseline-reference'),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /Only the successful baseline is shown/,
      ),
    ).toBeInTheDocument()

    expect(
      getChartData().map(
        (point) => point.trialScore,
      ),
    ).toEqual([null, null])
  })

  it('updates chart data when the algorithm history changes', () => {
    const { rerender } = renderChart()

    rerender(
      <OptimizationHistoryChart
        history={makeHistory({
          baseline: makeCandidate(0.7),
          trials: [
            makeTrial(0, 0.75),
          ],
          best_trial_number: 0,
        })}
        selectionMetric="f1_macro"
      />,
    )

    expect(getChartData()).toHaveLength(1)

    expect(getChartData()[0]).toMatchObject({
      trialNumber: 0,
      trialScore: 0.75,
      selected: true,
      selectedScore: 0.75,
    })

    expect(
      screen.getByTestId('baseline-reference'),
    ).toHaveAttribute(
      'data-score',
      '0.7',
    )
  })

  it('distinguishes cross-validation from held-out evaluation', () => {
    renderChart()

    const chart = within(
      screen.getByRole('region', {
        name: 'Optimization history chart',
      }),
    )

    expect(
      chart.getByText(
        /These are cross-validation scores, not held-out test scores/,
      ),
    ).toBeInTheDocument()
  })
})
