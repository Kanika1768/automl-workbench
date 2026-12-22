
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

import { NumericalStatistics } from './NumericalStatistics'
import { NumericalDistribution } from './NumericalDistribution'
import { CategoricalAnalysis } from './CategoricalAnalysis'
import { CorrelationHeatmap } from './CorrelationHeatmap'

import {
  makeColumns,
  makeNumericalStatistics,
  makeNumericalDistribution,
  makeCategoricalStatistics,
  makeCorrelations,
} from '../../test/analysisFixtures'


vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => children,

  BarChart: ({ data, children }) => (
    <div data-testid="statistical-chart">
      <ol aria-label="Chart observations">
        {data.map((item) => (
          <li key={item.id ?? item.binIndex}>
            {item.label ?? item.binIndex}: {item.count}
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


describe('Numerical statistics', () => {
  it('displays the empty state', () => {
    render(
      <NumericalStatistics statistics={[]} />,
    )

    expect(
      screen.getByText('No numerical columns'),
    ).toBeInTheDocument()
  })

  it('displays the descriptive statistics table', () => {
    render(
      <NumericalStatistics
        statistics={[makeNumericalStatistics()]}
      />,
    )

    expect(
      screen.getByRole('table', {
        name: 'Numerical descriptive statistics',
      }),
    ).toBeInTheDocument()
  })

  it('displays all twelve statistical measures', () => {
    render(
      <NumericalStatistics
        statistics={[makeNumericalStatistics()]}
      />,
    )

    expect(
      screen.getAllByRole('columnheader'),
    ).toHaveLength(13)
  })

  it('displays statistics in the correct order', () => {
    render(
      <NumericalStatistics
        statistics={[makeNumericalStatistics()]}
      />,
    )

    const row = screen
      .getByText('age')
      .closest('tr')

    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      '100',
      '40',
      '39',
      '10',
      '100',
      '18',
      '30',
      '50',
      '70',
      '20',
      '0.25',
      '-0.5',
    ])
  })

  it('displays multiple numerical features', () => {
    render(
      <NumericalStatistics
        statistics={[
          makeNumericalStatistics(),
          makeNumericalStatistics({
            column: 'income',
          }),
        ]}
      />,
    )

    expect(
      screen.getAllByRole('row'),
    ).toHaveLength(3)

    expect(
      screen.getByText('income'),
    ).toBeInTheDocument()
  })

  it('distinguishes unavailable statistics from zero', () => {
    render(
      <NumericalStatistics
        statistics={[
          makeNumericalStatistics({
            count: 1,
            mean: 0,
            std: null,
            variance: null,
            skewness: null,
            kurtosis: null,
          }),
        ]}
      />,
    )

    const row = screen
      .getByText('age')
      .closest('tr')

    expect(
      within(row).getAllByText('N/A'),
    ).toHaveLength(4)

    expect(
      within(row).getByText('0'),
    ).toBeInTheDocument()
  })

  it('formats large observation counts', () => {
    render(
      <NumericalStatistics
        statistics={[
          makeNumericalStatistics({
            count: 100000,
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('100,000'),
    ).toBeInTheDocument()
  })

  it('explains the exclusion of invalid observations', () => {
    render(
      <NumericalStatistics
        statistics={[makeNumericalStatistics()]}
      />,
    )

    expect(
      screen.getByText(
        /Missing and non-finite observations are excluded/,
      ),
    ).toBeInTheDocument()
  })
})


describe('Numerical distribution', () => {
  it('displays the empty state', () => {
    render(
      <NumericalDistribution distributions={[]} />,
    )

    expect(
      screen.getByText('No numerical distributions'),
    ).toBeInTheDocument()
  })

  it('selects the first numerical feature by default', () => {
    render(
      <NumericalDistribution
        distributions={[makeNumericalDistribution()]}
      />,
    )

    expect(
      screen.getByLabelText('Numerical feature'),
    ).toHaveValue('age')
  })

  it('displays the histogram summary', () => {
    render(
      <NumericalDistribution
        distributions={[makeNumericalDistribution()]}
      />,
    )

    expect(
      screen.getByText('18 – 70'),
    ).toBeInTheDocument()

    const summary = screen
      .getByText('Valid observations')
      .parentElement

    expect(
      within(summary).getByText('100'),
    ).toBeInTheDocument()
  })

  it('provides the correct bin counts to the chart', () => {
    render(
      <NumericalDistribution
        distributions={[makeNumericalDistribution()]}
      />,
    )

    const chart = screen.getByTestId(
      'statistical-chart',
    )

    expect(
      within(chart)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '1: 20',
      '2: 60',
      '3: 20',
    ])
  })

  it('uses correct histogram interval boundaries', async () => {
    const user = userEvent.setup()

    render(
      <NumericalDistribution
        distributions={[makeNumericalDistribution()]}
      />,
    )

    await user.click(
      screen.getByText('View histogram bin data'),
    )

    expect(
      screen.getByText('[18, 30)'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('[30, 50)'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('[50, 70]'),
    ).toBeInTheDocument()
  })

  it('updates the histogram when the feature changes', async () => {
    const user = userEvent.setup()

    render(
      <NumericalDistribution
        distributions={[
          makeNumericalDistribution(),
          makeNumericalDistribution({
            column: 'income',
            valid_count: 50,
            bins: [
              {
                lower_bound: 1000,
                upper_bound: 2000,
                count: 50,
              },
            ],
          }),
        ]}
      />,
    )

    await user.selectOptions(
      screen.getByLabelText('Numerical feature'),
      'income',
    )

    expect(
      screen.getByText('1,000 – 2,000'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('18 – 70'),
    ).not.toBeInTheDocument()

    expect(
      within(
        screen.getByTestId('statistical-chart'),
      ).getByText('1: 50'),
    ).toBeInTheDocument()
  })

  it('handles constant numerical features', async () => {
    const user = userEvent.setup()

    render(
      <NumericalDistribution
        distributions={[
          makeNumericalDistribution({
            valid_count: 100,
            bins: [
              {
                lower_bound: 5,
                upper_bound: 5,
                count: 100,
              },
            ],
          }),
        ]}
      />,
    )

    expect(
      screen.getByText(
        /All finite observations have the same value/,
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByText('View histogram bin data'),
    )

    expect(
      screen.getByText('{5}'),
    ).toBeInTheDocument()
  })

  it('handles features without finite observations', () => {
    render(
      <NumericalDistribution
        distributions={[
          makeNumericalDistribution({
            valid_count: 0,
            bins: [],
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('No finite observations'),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('statistical-chart'),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText('N/A'),
    ).toBeInTheDocument()
  })

  it('falls back to an available feature after rerendering', async () => {
    const user = userEvent.setup()

    const age = makeNumericalDistribution()

    const income = makeNumericalDistribution({
      column: 'income',
    })

    const { rerender } = render(
      <NumericalDistribution
        distributions={[age, income]}
      />,
    )

    await user.selectOptions(
      screen.getByLabelText('Numerical feature'),
      'income',
    )

    rerender(
      <NumericalDistribution distributions={[age]} />,
    )

    expect(
      screen.getByLabelText('Numerical feature'),
    ).toHaveValue('age')
  })
})


describe('Categorical analysis', () => {
  function renderCategories(statistics) {
    return render(
      <CategoricalAnalysis
        statistics={statistics}
        columns={makeColumns()}
      />,
    )
  }

  it('displays the empty state', () => {
    renderCategories([])

    expect(
      screen.getByText(
        'No categorical or boolean columns',
      ),
    ).toBeInTheDocument()
  })

  it('selects the first categorical feature', () => {
    renderCategories([
      makeCategoricalStatistics(),
    ])

    expect(
      screen.getByLabelText('Categorical feature'),
    ).toHaveValue('region')
  })

  it('displays categorical feature cardinality', () => {
    renderCategories([
      makeCategoricalStatistics(),
    ])

    const summary = screen
      .getByText('Unique categories')
      .parentElement

    expect(
      within(summary).getByText('4'),
    ).toBeInTheDocument()
  })

  it('displays the most frequent category', () => {
    renderCategories([
      makeCategoricalStatistics(),
    ])

    const summary = screen
      .getByText('Most frequent category')
      .parentElement

    expect(
      within(summary).getByText('North'),
    ).toBeInTheDocument()

    expect(
      within(summary).getByText('40 observations'),
    ).toBeInTheDocument()
  })

  it('displays category counts and percentages', () => {
    renderCategories([
      makeCategoricalStatistics(),
    ])

    const table = screen.getByRole('table', {
      name: 'Categorical frequency distribution',
    })

    const row = within(table)
      .getByText('North')
      .closest('tr')

    expect(
      within(row).getByText('40'),
    ).toBeInTheDocument()

    expect(
      within(row).getByText('40.00%'),
    ).toBeInTheDocument()
  })

  it('passes category frequencies to the chart', () => {
    renderCategories([
      makeCategoricalStatistics(),
    ])

    expect(
      within(
        screen.getByTestId('statistical-chart'),
      )
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'North: 40',
      'South: 30',
      'East: 20',
      'West: 10',
    ])
  })

  it('supports switching to a boolean feature', async () => {
    const user = userEvent.setup()

    renderCategories([
      makeCategoricalStatistics(),

      makeCategoricalStatistics({
        column: 'active',
        feature_type: 'boolean',
        unique_count: 2,
        most_frequent_value: 'True',
        most_frequent_count: 70,
        categories: [
          {
            value: 'True',
            count: 70,
            percentage: 70,
          },
          {
            value: 'False',
            count: 30,
            percentage: 30,
          },
        ],
      }),
    ])

    await user.selectOptions(
      screen.getByLabelText('Categorical feature'),
      'active',
    )

    expect(
      screen.getByText('Boolean'),
    ).toBeInTheDocument()

    expect(
      within(
        screen.getByTestId('statistical-chart'),
      ).getByText('True: 70'),
    ).toBeInTheDocument()
  })

  it('displays truncated categories as an aggregate', () => {
    renderCategories([
      makeCategoricalStatistics({
        categories: [
          {
            value: 'North',
            count: 40,
            percentage: 40,
          },
        ],
        other_count: 60,
        other_percentage: 60,
        is_truncated: true,
      }),
    ])

    const table = screen.getByRole('table', {
      name: 'Categorical frequency distribution',
    })

    const row = within(table)
      .getByText('Remaining categories (combined)')
      .closest('tr')

    expect(
      within(row).getByText('Aggregated'),
    ).toBeInTheDocument()

    expect(
      within(row).getByText('60.00%'),
    ).toBeInTheDocument()
  })

  it('does not confuse real category labels with aggregates', () => {
    renderCategories([
      makeCategoricalStatistics({
        categories: [
          {
            value: 'Remaining categories (combined)',
            count: 40,
            percentage: 40,
          },
        ],
        most_frequent_value:
          'Remaining categories (combined)',
        other_count: 60,
        other_percentage: 60,
        is_truncated: true,
      }),
    ])

    const table = screen.getByRole('table', {
      name: 'Categorical frequency distribution',
    })

    expect(
      within(table).getAllByText(
        'Remaining categories (combined)',
      ),
    ).toHaveLength(2)

    expect(
      within(table).getAllByText('Aggregated'),
    ).toHaveLength(1)
  })

  it('handles empty string categories', () => {
    renderCategories([
      makeCategoricalStatistics({
        most_frequent_value: '',
        most_frequent_count: 100,
        unique_count: 1,
        categories: [
          {
            value: '',
            count: 100,
            percentage: 100,
          },
        ],
      }),
    ])

    const table = screen.getByRole('table', {
      name: 'Categorical frequency distribution',
    })

    expect(
      within(table).getByText('(Empty string)'),
    ).toBeInTheDocument()
  })

  it('handles columns without observed categories', () => {
    renderCategories([
      makeCategoricalStatistics({
        non_missing_count: 0,
        unique_count: 0,
        most_frequent_value: null,
        most_frequent_count: 0,
        categories: [],
      }),
    ])

    expect(
        screen.getByRole('heading', {
            name: 'No observed categories',
        }),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('statistical-chart'),
    ).not.toBeInTheDocument()
  })

  it('handles unavailable column profile metadata', () => {
    render(
      <CategoricalAnalysis
        statistics={[makeCategoricalStatistics()]}
        columns={[]}
      />,
    )

    const summary = screen
      .getByText('Missing observations')
      .parentElement

    expect(
      within(summary).getByText('N/A'),
    ).toBeInTheDocument()
  })
})


describe('Correlation heatmap', () => {
  it('displays the empty state', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations({
          columns: [],
          matrix: [],
        })}
      />,
    )

    expect(
      screen.getByText('No numerical correlations'),
    ).toBeInTheDocument()
  })

  it('displays the Pearson correlation matrix', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations()}
      />,
    )

    expect(
      screen.getByRole('table', {
        name: 'Pearson correlation coefficient matrix',
      }),
    ).toBeInTheDocument()
  })

  it('displays the correct matrix dimensions', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations()}
      />,
    )

    const table = screen.getByRole('table')

    expect(
      within(table).getAllByRole('cell'),
    ).toHaveLength(4)

    expect(
      within(table).getAllByRole('row'),
    ).toHaveLength(3)
  })

  it('displays symmetric correlation coefficients', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations()}
      />,
    )

    const table = screen.getByRole('table')

    expect(
      within(table).getAllByText('0.75'),
    ).toHaveLength(2)

    expect(
      within(table).getAllByText('1.00'),
    ).toHaveLength(2)
  })

  it('distinguishes undefined correlations from zero', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations({
          columns: ['a', 'b', 'c'],
          matrix: [
            [1, 0, null],
            [0, 1, null],
            [null, null, null],
          ],
        })}
      />,
    )

    const table = screen.getByRole('table')

    expect(
      within(table).getAllByText('N/A'),
    ).toHaveLength(5)

    expect(
      within(table).getAllByText('0.00'),
    ).toHaveLength(2)
  })

  it.each([
    [0.8, 'Strong positive linear correlation.'],
    [-0.8, 'Strong negative linear correlation.'],
    [0.5, 'Moderate positive linear correlation.'],
    [-0.5, 'Moderate negative linear correlation.'],
    [0.1, 'Weak positive linear correlation.'],
    [-0.1, 'Weak negative linear correlation.'],
    [0, 'No linear correlation was detected.'],
    [null, 'The correlation is undefined for this feature pair.'],
  ])(
    'interprets correlation %s correctly',
    (value, description) => {
      render(
        <CorrelationHeatmap
          correlations={makeCorrelations({
            matrix: [
              [1, value],
              [value, 1],
            ],
          })}
        />,
      )

      expect(
        screen.getByText(description),
      ).toBeInTheDocument()
    },
  )

  it('updates the feature pair inspector', async () => {
    const user = userEvent.setup()

    render(
      <CorrelationHeatmap
        correlations={makeCorrelations()}
      />,
    )

    await user.selectOptions(
      screen.getByLabelText('Second feature'),
      'age',
    )

    expect(
      screen.getByText(
        'Defined self-correlation equals one.',
      ),
    ).toBeInTheDocument()
  })

  it('handles a single numerical feature', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations({
          columns: ['age'],
          matrix: [[1]],
        })}
      />,
    )

    expect(
      screen.getByText(
        /Only one numerical feature is available/,
      ),
    ).toBeInTheDocument()

    expect(
      within(
        screen.getByRole('table'),
      ).getAllByRole('cell'),
    ).toHaveLength(1)
  })

  it('does not show window controls for small matrices', () => {
    render(
      <CorrelationHeatmap
        correlations={makeCorrelations()}
      />,
    )

    expect(
      screen.queryByLabelText('Row features'),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByLabelText('Column features'),
    ).not.toBeInTheDocument()
  })

  it('limits large matrices to twenty rows and columns', () => {
    const columns = Array.from(
      { length: 25 },
      (_, index) => `feature_${index + 1}`,
    )

    const matrix = columns.map(
      (_, row) =>
        columns.map(
          (_, column) =>
            row === column ? 1 : 0.5,
        ),
    )

    render(
      <CorrelationHeatmap
        correlations={makeCorrelations({
          columns,
          matrix,
        })}
      />,
    )

    const table = screen.getByRole('table')

    expect(
      within(table).getAllByRole('cell'),
    ).toHaveLength(400)

    expect(
      within(table).queryByText('feature_25'),
    ).not.toBeInTheDocument()
  })

  it('supports independent row and column windows', async () => {
    const user = userEvent.setup()

    const columns = Array.from(
      { length: 25 },
      (_, index) => `feature_${index + 1}`,
    )

    const matrix = columns.map(
      (_, row) =>
        columns.map(
          (_, column) =>
            row === column ? 1 : 0.5,
        ),
    )

    render(
      <CorrelationHeatmap
        correlations={makeCorrelations({
          columns,
          matrix,
        })}
      />,
    )

    await user.selectOptions(
      screen.getByLabelText('Row features'),
      '20',
    )

    const table = screen.getByRole('table')

    expect(
      within(table).getAllByRole('cell'),
    ).toHaveLength(100)

    expect(
      within(table).getByRole('rowheader', {
        name: 'feature_25',
      }),
    ).toBeInTheDocument()

    await user.selectOptions(
      screen.getByLabelText('Column features'),
      '20',
    )

    expect(
      within(table).getAllByRole('cell'),
    ).toHaveLength(25)

    expect(
      within(table).getByRole('columnheader', {
        name: 'feature_25',
      }),
    ).toBeInTheDocument()

    expect(
      within(table).getAllByText('1.00'),
    ).toHaveLength(5)
  })
})
