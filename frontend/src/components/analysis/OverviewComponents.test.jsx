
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

import { AnalysisNavigation } from './AnalysisNavigation'
import { AnalysisOverview } from './AnalysisOverview'
import { ColumnProfiles } from './ColumnProfiles'
import { MissingValuesChart } from './MissingValuesChart'
import { DataQualityReport } from './DataQualityReport'

import {
  makeColumn,
  makeColumns,
  makeOverview,
  makeQualityReport,
} from '../../test/analysisFixtures'


vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }) => children,

  BarChart: ({ data, children }) => (
    <div data-testid="bar-chart">
      <ol aria-label="Chart data">
        {data.map((item) => (
          <li key={item.name}>
            {item.name}: {item.missing_percentage}%
          </li>
        ))}
      </ol>

      {children}
    </div>
  ),

  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
}))


const SECTIONS = [
  ['Overview', 'overview'],
  ['Numerical', 'numerical'],
  ['Categorical', 'categorical'],
  ['Correlations', 'correlations'],
  ['Target analysis', 'target'],
]


describe('Analysis navigation', () => {
  it('displays all five analysis sections', () => {
    render(
      <AnalysisNavigation
        activeSection="overview"
        onSectionChange={vi.fn()}
      />,
    )

    const navigation = screen.getByRole(
      'navigation',
      {
        name: 'Analysis sections',
      },
    )

    expect(
      within(navigation).getAllByRole('button'),
    ).toHaveLength(5)
  })

  it.each(SECTIONS)(
    'identifies %s as the active section',
    (label, section) => {
      render(
        <AnalysisNavigation
          activeSection={section}
          onSectionChange={vi.fn()}
        />,
      )

      expect(
        screen.getByRole('button', {
          name: label,
        }),
      ).toHaveAttribute(
        'aria-pressed',
        'true',
      )

      expect(
        screen.getAllByRole('button', {
          pressed: true,
        }),
      ).toHaveLength(1)
    },
  )

  it.each(SECTIONS)(
    'selects the %s section',
    async (label, section) => {
      const user = userEvent.setup()
      const onSectionChange = vi.fn()

      render(
        <AnalysisNavigation
          activeSection="overview"
          onSectionChange={onSectionChange}
        />,
      )

      await user.click(
        screen.getByRole('button', {
          name: label,
        }),
      )

      expect(
        onSectionChange,
      ).toHaveBeenCalledExactlyOnceWith(section)
    },
  )

  it('updates the active state after rerendering', () => {
    const onSectionChange = vi.fn()

    const { rerender } = render(
      <AnalysisNavigation
        activeSection="overview"
        onSectionChange={onSectionChange}
      />,
    )

    rerender(
      <AnalysisNavigation
        activeSection="target"
        onSectionChange={onSectionChange}
      />,
    )

    expect(
      screen.getByRole('button', {
        name: 'Overview',
      }),
    ).toHaveAttribute('aria-pressed', 'false')

    expect(
      screen.getByRole('button', {
        name: 'Target analysis',
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })
})


describe('Dataset analysis overview', () => {
  it('renders the dataset overview region', () => {
    render(
      <AnalysisOverview
        overview={makeOverview()}
      />,
    )

    expect(
      screen.getByRole('region', {
        name: 'Dataset overview',
      }),
    ).toBeInTheDocument()
  })

  it.each([
    ['Total rows', '100'],
    ['Total columns', '5'],
    ['Missing cells', '10'],
    ['Duplicate rows', '3'],
  ])(
    'displays %s correctly',
    (label, value) => {
      render(
        <AnalysisOverview
          overview={makeOverview()}
        />,
      )

      const metric = screen
        .getByText(label)
        .parentElement
        .parentElement

      expect(
        within(metric).getByText(value),
      ).toBeInTheDocument()
    },
  )

  it('formats missing and duplicate percentages correctly', () => {
    render(
      <AnalysisOverview
        overview={makeOverview()}
      />,
    )

    expect(
      screen.getByText('2.00% of all cells'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('3.00% of all rows'),
    ).toBeInTheDocument()
  })

  it('displays feature composition', () => {
    render(
      <AnalysisOverview
        overview={makeOverview()}
      />,
    )

    expect(
      screen.getByRole('heading', {
        name: 'Feature composition',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getAllByText('40.00%'),
    ).toHaveLength(2)

    expect(
      screen.getByText('20.00%'),
    ).toBeInTheDocument()
  })

  it('displays total cells and memory usage', () => {
    render(
      <AnalysisOverview
        overview={makeOverview()}
      />,
    )

    expect(
      screen.getByText('500'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('8.00 KiB'),
    ).toBeInTheDocument()
  })

  it('formats large dataset dimensions', () => {
    render(
      <AnalysisOverview
        overview={makeOverview({
          row_count: 100000,
          total_cells: 500000,
        })}
      />,
    )

    expect(
      screen.getByText('100,000'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('500,000'),
    ).toBeInTheDocument()
  })

  it('displays zero missing and duplicate percentages', () => {
    render(
      <AnalysisOverview
        overview={makeOverview({
          missing_values: 0,
          missing_percentage: 0,
          duplicate_rows: 0,
          duplicate_percentage: 0,
        })}
      />,
    )

    expect(
      screen.getByText('0.00% of all cells'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('0.00% of all rows'),
    ).toBeInTheDocument()
  })
})


describe('Dataset column profiles', () => {
  it('displays the column profiles table', () => {
    render(
      <ColumnProfiles columns={makeColumns()} />,
    )

    expect(
      screen.getByRole('table', {
        name: 'Dataset column profiles',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getAllByRole('row'),
    ).toHaveLength(6)
  })

  it.each([
    ['age', 'Numerical'],
    ['region', 'Categorical'],
    ['active', 'Boolean'],
  ])(
    'displays the inferred type of %s',
    (name, type) => {
      render(
        <ColumnProfiles columns={makeColumns()} />,
      )

      const row = screen.getByText(name).closest('tr')

      expect(
        within(row).getByText(type),
      ).toBeInTheDocument()
    },
  )

  it('displays missing observations and their percentage', () => {
    render(
      <ColumnProfiles columns={makeColumns()} />,
    )

    const row = screen
      .getByText('income')
      .closest('tr')

    expect(
      within(row).getByText('10.00%'),
    ).toBeInTheDocument()

    expect(
      within(row).getByText('Missing values'),
    ).toBeInTheDocument()
  })

  it('identifies columns without flagged issues', () => {
    render(
      <ColumnProfiles columns={[makeColumn()]} />,
    )

    expect(
      screen.getByText('No flagged issues'),
    ).toBeInTheDocument()
  })

  it('identifies constant columns', () => {
    render(
      <ColumnProfiles
        columns={[
          makeColumn({
            is_constant: true,
            unique_count: 1,
            unique_percentage: 1,
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('Constant'),
    ).toBeInTheDocument()
  })

  it('identifies completely missing columns', () => {
    render(
      <ColumnProfiles
        columns={[
          makeColumn({
            missing_count: 100,
            missing_percentage: 100,
            non_missing_count: 0,
            unique_count: 0,
            unique_percentage: 0,
            is_all_missing: true,
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('All missing'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('Missing values'),
    ).not.toBeInTheDocument()
  })

  it('identifies non-finite numerical observations', () => {
    render(
      <ColumnProfiles
        columns={[
          makeColumn({
            non_finite_count: 3,
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('Non-finite values'),
    ).toBeInTheDocument()
  })

  it('displays multiple quality flags together', () => {
    render(
      <ColumnProfiles
        columns={[
          makeColumn({
            is_constant: true,
            unique_count: 1,
            missing_count: 10,
            missing_percentage: 10,
            non_missing_count: 90,
          }),
        ]}
      />,
    )

    expect(
      screen.getByText('Constant'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Missing values'),
    ).toBeInTheDocument()
  })
})


describe('Missing values visualization', () => {
  it('displays an empty state for complete columns', () => {
    render(
      <MissingValuesChart
        columns={[makeColumn()]}
      />,
    )

    expect(
      screen.getByText('No missing values detected'),
    ).toBeInTheDocument()

    expect(
      screen.queryByTestId('bar-chart'),
    ).not.toBeInTheDocument()
  })

  it('displays the number of affected columns', () => {
    render(
      <MissingValuesChart columns={makeColumns()} />,
    )

    expect(
      screen.getByText(
        '1 of 5 columns contain missing values.',
      ),
    ).toBeInTheDocument()
  })

  it('excludes columns without missing observations', () => {
    render(
      <MissingValuesChart columns={makeColumns()} />,
    )

    const chart = screen.getByTestId('bar-chart')

    expect(
      within(chart).getAllByRole('listitem'),
    ).toHaveLength(1)

    expect(
      within(chart).getByText('income: 10%'),
    ).toBeInTheDocument()
  })

  it('sorts affected columns by missing percentage', () => {
    render(
      <MissingValuesChart
        columns={[
          makeColumn({
            name: 'low',
            missing_count: 5,
            missing_percentage: 5,
          }),
          makeColumn({
            name: 'high',
            missing_count: 80,
            missing_percentage: 80,
          }),
          makeColumn({
            name: 'medium',
            missing_count: 30,
            missing_percentage: 30,
          }),
        ]}
      />,
    )

    const items = within(
      screen.getByTestId('bar-chart'),
    ).getAllByRole('listitem')

    expect(
      items.map((item) => item.textContent),
    ).toEqual([
      'high: 80%',
      'medium: 30%',
      'low: 5%',
    ])
  })

  it('limits the visualization to 15 affected columns', () => {
    const columns = Array.from(
      { length: 20 },
      (_, index) =>
        makeColumn({
          name: `feature_${index + 1}`,
          missing_count: index + 1,
          missing_percentage: index + 1,
        }),
    )

    render(
      <MissingValuesChart columns={columns} />,
    )

    const items = within(
      screen.getByTestId('bar-chart'),
    ).getAllByRole('listitem')

    expect(items).toHaveLength(15)

    expect(items[0]).toHaveTextContent(
      'feature_20: 20%',
    )

    expect(items[14]).toHaveTextContent(
      'feature_6: 6%',
    )

    expect(
      screen.getByText(
        /Showing the 15 columns with the highest missing/,
      ),
    ).toBeInTheDocument()
  })

  it('does not mutate the original column ordering', () => {
    const columns = [
      makeColumn({
        name: 'first',
        missing_count: 10,
        missing_percentage: 10,
      }),
      makeColumn({
        name: 'second',
        missing_count: 90,
        missing_percentage: 90,
      }),
    ]

    render(
      <MissingValuesChart columns={columns} />,
    )

    expect(
      columns.map((column) => column.name),
    ).toEqual(['first', 'second'])
  })
})


describe('Data quality report', () => {
  it('displays the report heading', () => {
    render(
      <DataQualityReport
        report={makeQualityReport()}
      />,
    )

    expect(
      screen.getByRole('heading', {
        name: 'Data quality report',
      }),
    ).toBeInTheDocument()
  })

  it.each([
    ['Total issues', '2'],
    ['Warnings', '1'],
  ])(
    'displays the %s count',
    (label, count) => {
      render(
        <DataQualityReport
          report={makeQualityReport()}
        />,
      )

      const summary = screen
        .getByText(label)
        .parentElement

      expect(
        within(summary).getByText(count),
      ).toBeInTheDocument()
    },
  )

  it('displays backend diagnostic messages', () => {
    render(
      <DataQualityReport
        report={makeQualityReport()}
      />,
    )

    expect(
      screen.getByText(
        'Income contains missing values.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        'Duplicate rows detected.',
      ),
    ).toBeInTheDocument()
  })

  it('prioritizes warnings over informational findings', () => {
    render(
      <DataQualityReport
        report={makeQualityReport()}
      />,
    )

    const list = screen.getByRole('list', {
      name: 'Detected data quality issues',
    })

    const items = within(list).getAllByRole(
      'listitem',
    )

    expect(items[0]).toHaveTextContent('Warning')

    expect(items[1]).toHaveTextContent(
      'Information',
    )
  })

  it('displays the affected column name', () => {
    render(
      <DataQualityReport
        report={makeQualityReport()}
      />,
    )

    expect(
      screen.getByText('income'),
    ).toBeInTheDocument()
  })

  it('displays the no-issues state', () => {
    render(
      <DataQualityReport
        report={makeQualityReport({
          total_issues: 0,
          warning_count: 0,
          info_count: 0,
          issues: [],
        })}
      />,
    )

    expect(
      screen.getByText(
        'No data quality issues detected',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('list', {
        name: 'Detected data quality issues',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not mutate the original issue ordering', () => {
    const report = makeQualityReport()

    render(
      <DataQualityReport report={report} />,
    )

    expect(
      report.issues.map(
        (issue) => issue.severity,
      ),
    ).toEqual(['info', 'warning'])
  })
})
