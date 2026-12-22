
import { useState } from 'react'

import { ChartBar } from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { Select } from '../ui/Select'
import { Badge } from '../ui/Badge'
import { EmptyState } from '../common/EmptyState'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import {
  formatNumber,
} from '../../lib/formatters'

import {
  formatAnalysisPercentage,
  formatFeatureType,
} from '../../lib/analysisFormatters'


function displayCategory(value) {
  if (value === null) {
    return 'N/A'
  }

  if (value === '') {
    return '(Empty string)'
  }

  return value
}


function prepareFrequencyData(statistics) {
  const frequencies = statistics.categories.map(
    (category, index) => ({
      id: `category-${index}`,
      label: displayCategory(category.value),
      count: category.count,
      percentage: category.percentage,
      isOther: false,
    }),
  )

  if (statistics.is_truncated) {
    frequencies.push({
      id: 'remaining-categories',
      label: 'Remaining categories (combined)',
      count: statistics.other_count,
      percentage: statistics.other_percentage,
      isOther: true,
    })
  }

  return frequencies
}


function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) {
    return null
  }

  const category = payload[0].payload

  return (
    <div className="max-w-72 rounded-lg border border-border bg-surface p-3 text-sm shadow-lg">
      <p className="break-all font-semibold text-text-primary">
        {category.label}
      </p>

      <p className="mt-2 text-text-secondary">
        Count:{' '}

        <span className="font-medium text-text-primary">
          {formatNumber(category.count)}
        </span>
      </p>

      <p className="mt-1 text-text-secondary">
        Percentage:{' '}

        <span className="font-medium text-text-primary">
          {formatAnalysisPercentage(
            category.percentage,
          )}
        </span>
      </p>
    </div>
  )
}


function CategorySummary({
  statistics,
  profile,
}) {
  const metrics = [
    {
      label: 'Unique categories',
      value: formatNumber(
        statistics.unique_count,
      ),
    },
    {
      label: 'Non-missing observations',
      value: formatNumber(
        statistics.non_missing_count,
      ),
    },
    {
      label: 'Missing observations',
      value: profile
        ? formatNumber(profile.missing_count)
        : 'N/A',
    },
    {
      label: 'Most frequent category',
      value: displayCategory(
        statistics.most_frequent_value,
      ),
      description:
        statistics.most_frequent_value !== null
          ? `${formatNumber(
              statistics.most_frequent_count,
            )} observations`
          : 'No observed categories',
    },
  ]

  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((metric) => (
        <div
          key={metric.label}
          className="min-w-0 rounded-lg border border-border p-4"
        >
          <dt className="text-xs text-text-secondary">
            {metric.label}
          </dt>

          <dd
            className="mt-2 break-all text-lg font-semibold text-text-primary"
            title={metric.value}
          >
            {metric.value}
          </dd>

          {metric.description && (
            <p className="mt-1 text-xs text-text-secondary">
              {metric.description}
            </p>
          )}
        </div>
      ))}
    </dl>
  )
}


function CategoryFrequencyTable({ frequencies }) {
  return (
    <Table
      caption="Categorical frequency distribution"
      containerClassName="max-h-80 overflow-auto"
    >
      <TableHeader className="sticky top-0 z-10">
        <TableRow>
          <TableHead>Category</TableHead>
          <TableHead>Count</TableHead>
          <TableHead>Percentage</TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {frequencies.map((category) => (
          <TableRow key={category.id}>
            <TableHead
              scope="row"
              className="text-text-primary"
            >
              <div
                className="max-w-64 truncate font-medium"
                title={category.label}
              >
                {category.label}
              </div>

              {category.isOther && (
                <Badge
                  variant="neutral"
                  className="mt-1"
                >
                  Aggregated
                </Badge>
              )}
            </TableHead>

            <TableCell className="tabular-nums">
              {formatNumber(category.count)}
            </TableCell>

            <TableCell className="tabular-nums">
              {formatAnalysisPercentage(
                category.percentage,
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}


function CategoryFrequencyChart({
  frequencies,
}) {
  const chartHeight = Math.max(
    240,
    frequencies.length * 34 + 60,
  )

  const categoryLabels = new Map(
    frequencies.map((category) => [
      category.id,
      category.label,
    ]),
  )

  function formatCategoryTick(id) {
    const label =
      categoryLabels.get(id) ?? id

    return label.length > 20
      ? `${label.slice(0, 19)}…`
      : label
  }

  return (
    <div className="max-h-[32rem] overflow-y-auto">
      <div
        className="w-full min-w-0"
        style={{ height: chartHeight }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <BarChart
            data={frequencies}
            layout="vertical"
            accessibilityLayer
            margin={{
              top: 10,
              right: 16,
              bottom: 20,
              left: 0,
            }}
          >
            <CartesianGrid
              stroke="#D8DED2"
              strokeDasharray="3 3"
              horizontal={false}
            />

            <XAxis
              type="number"
              allowDecimals={false}
              domain={[0, 'auto']}
              tick={{
                fill: '#5F7066',
                fontSize: 11,
              }}
              axisLine={false}
              tickLine={false}
              label={{
                value: 'Observation count',
                position: 'insideBottom',
                offset: -12,
                fill: '#5F7066',
                fontSize: 12,
              }}
            />

            <YAxis
              type="category"
              dataKey="id"
              width={125}
              interval={0}
              tickFormatter={formatCategoryTick}
              tick={{
                fill: '#5F7066',
                fontSize: 11,
              }}
              axisLine={false}
              tickLine={false}
            />

            <Tooltip
              content={<CategoryTooltip />}
              cursor={{
                fill: '#214E410D',
              }}
            />

            <Bar
              dataKey="count"
              name="Observation count"
              radius={[0, 4, 4, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            >
              {frequencies.map((category) => (
                <Cell
                  key={category.id}
                  fill={
                    category.isOther
                      ? '#779780'
                      : '#214E41'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}


export function CategoricalAnalysis({
  statistics,
  columns,
}) {
  const [
    selectedColumn,
    setSelectedColumn,
  ] = useState('')

  const selectedStatistics =
    statistics.find(
      (item) =>
        item.column === selectedColumn,
    ) ??
    statistics[0] ??
    null

  const selectedProfile = columns.find(
    (column) =>
      column.name === selectedStatistics?.column,
  )

  const frequencies = selectedStatistics
    ? prepareFrequencyData(selectedStatistics)
    : []

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Categorical analysis</CardTitle>

        <CardDescription>
          Explore categorical and boolean feature
          frequencies, cardinality and dominant values.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {selectedStatistics === null ? (
          <EmptyState
            icon={ChartBar}
            title="No categorical or boolean columns"
            description="This dataset does not contain categorical or boolean features."
          />
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label="Categorical feature"
                value={selectedStatistics.column}
                onChange={(event) =>
                  setSelectedColumn(
                    event.target.value,
                  )
                }
                containerClassName="w-full max-w-md"
              >
                {statistics.map((item) => (
                  <option
                    key={item.column}
                    value={item.column}
                  >
                    {item.column}
                  </option>
                ))}
              </Select>

              <Badge variant="primary">
                {formatFeatureType(
                  selectedStatistics.feature_type,
                )}
              </Badge>
            </div>

            <CategorySummary
              statistics={selectedStatistics}
              profile={selectedProfile}
            />

            {frequencies.length === 0 ? (
              <EmptyState
                icon={ChartBar}
                title="No observed categories"
                description="This column does not contain non-missing categorical observations."
              />
            ) : (
              <>
                <CategoryFrequencyChart
                  frequencies={frequencies}
                />

                <CategoryFrequencyTable
                  frequencies={frequencies}
                />

                {selectedStatistics.is_truncated && (
                  <div className="rounded-lg border border-border bg-background p-4 text-sm leading-relaxed text-text-secondary">
                    Showing the{' '}

                    {formatNumber(
                      selectedStatistics.categories.length,
                    )}{' '}

                    most frequent categories. The remaining{' '}

                    {formatNumber(
                      selectedStatistics.unique_count -
                      selectedStatistics.categories.length,
                    )}{' '}

                    categories are combined into a
                    single aggregated group.
                  </div>
                )}

                <p className="text-xs leading-relaxed text-text-secondary">
                  Missing observations are reported
                  separately from category frequencies.
                  Category percentages are provided
                  by the analysis engine.
                </p>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
