
import { CheckCircle2 } from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  formatNumber,
} from '../../lib/formatters'

import {
  formatAnalysisPercentage,
} from '../../lib/analysisFormatters'


const MAX_DISPLAYED_COLUMNS = 15


function MissingValuesTooltip({
  active,
  payload,
}) {
  if (!active || !payload?.length) {
    return null
  }

  const column = payload[0].payload

  return (
    <div className="max-w-72 rounded-lg border border-border bg-surface p-3 text-sm shadow-lg">
      <p className="break-all font-semibold text-text-primary">
        {column.name}
      </p>

      <p className="mt-2 text-text-secondary">
        Missing values:{' '}
        <span className="font-medium text-text-primary">
          {formatNumber(column.missing_count)}
        </span>
      </p>

      <p className="mt-1 text-text-secondary">
        Missing percentage:{' '}
        <span className="font-medium text-text-primary">
          {formatAnalysisPercentage(
            column.missing_percentage,
          )}
        </span>
      </p>
    </div>
  )
}


function truncateColumnName(name) {
  return name.length > 20
    ? `${name.slice(0, 19)}…`
    : name
}


export function MissingValuesChart({ columns }) {
  const affectedColumns = columns
    .filter((column) => column.missing_count > 0)
    .sort(
      (first, second) =>
        second.missing_percentage -
        first.missing_percentage,
    )

  const displayedColumns = affectedColumns.slice(
    0,
    MAX_DISPLAYED_COLUMNS,
  )

  const chartHeight = Math.max(
    240,
    displayedColumns.length * 34 + 60,
  )

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Missing values</CardTitle>

        <CardDescription>
          Percentage of missing observations in
          each affected column.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {affectedColumns.length === 0 ? (
          <div className="flex min-h-56 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background p-6 text-center">
            <div className="rounded-full bg-success-soft p-3 text-success">
              <CheckCircle2
                size={28}
                aria-hidden="true"
              />
            </div>

            <p className="mt-4 font-semibold text-text-primary">
              No missing values detected
            </p>

            <p className="mt-2 max-w-sm text-sm text-text-secondary">
              All dataset columns contain non-missing
              observations in every row.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {formatNumber(affectedColumns.length)} of{' '}
              {formatNumber(columns.length)} columns
              contain missing values.
            </p>

            <div
              className="w-full min-w-0"
              style={{ height: chartHeight }}
            >
              <ResponsiveContainer
                width="100%"
                height="100%"
              >
                <BarChart
                  data={displayedColumns}
                  layout="vertical"
                  accessibilityLayer
                  margin={{
                    top: 10,
                    right: 16,
                    bottom: 10,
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
                    domain={[0, 100]}
                    tickFormatter={(value) =>
                      `${value}%`
                    }
                    tick={{
                      fill: '#5F7066',
                      fontSize: 11,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    interval={0}
                    tickFormatter={truncateColumnName}
                    tick={{
                      fill: '#5F7066',
                      fontSize: 11,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <Tooltip
                    content={<MissingValuesTooltip />}
                    cursor={{
                      fill: '#214E410D',
                    }}
                  />

                  <Bar
                    dataKey="missing_percentage"
                    name="Missing percentage"
                    fill="#214E41"
                    radius={[0, 4, 4, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {affectedColumns.length >
              MAX_DISPLAYED_COLUMNS && (
              <p className="text-xs text-text-secondary">
                Showing the {MAX_DISPLAYED_COLUMNS}{' '}
                columns with the highest missing
                percentages. All columns remain
                available in the column profiles table.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
