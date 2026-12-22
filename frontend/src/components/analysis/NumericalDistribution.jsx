
import { useState } from 'react'

import { ChartColumn } from 'lucide-react'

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

import { Select } from '../ui/Select'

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
  formatStatistic,
} from '../../lib/analysisFormatters'


function formatBinInterval(bin) {
  const lower = formatStatistic(
    bin.lower_bound,
  )

  const upper = formatStatistic(
    bin.upper_bound,
  )

  if (bin.lower_bound === bin.upper_bound) {
    return `{${lower}}`
  }

  return bin.isLast
    ? `[${lower}, ${upper}]`
    : `[${lower}, ${upper})`
}


function prepareHistogramData(distribution) {
  return distribution.bins.map(
    (bin, index) => ({
      ...bin,
      binIndex: index + 1,
      isLast:
        index === distribution.bins.length - 1,
    }),
  )
}


function HistogramTooltip({
  active,
  payload,
}) {
  if (!active || !payload?.length) {
    return null
  }

  const bin = payload[0].payload

  return (
    <div className="max-w-72 rounded-lg border border-border bg-surface p-3 text-sm shadow-lg">
      <p className="font-semibold text-text-primary">
        Bin {bin.binIndex}
      </p>

      <p className="mt-2 break-all font-mono text-xs text-text-secondary">
        {formatBinInterval(bin)}
      </p>

      <p className="mt-2 text-text-secondary">
        Observations:{' '}

        <span className="font-medium text-text-primary">
          {formatNumber(bin.count)}
        </span>
      </p>
    </div>
  )
}


function DistributionSummary({
  distribution,
}) {
  const firstBin = distribution.bins[0]

  const lastBin =
    distribution.bins[
      distribution.bins.length - 1
    ]

  const range = firstBin && lastBin
    ? `${formatStatistic(
        firstBin.lower_bound,
      )} – ${formatStatistic(
        lastBin.upper_bound,
      )}`
    : 'N/A'

  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-border p-3">
        <dt className="text-xs text-text-secondary">
          Valid observations
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(
            distribution.valid_count,
          )}
        </dd>
      </div>

      <div className="rounded-lg border border-border p-3">
        <dt className="text-xs text-text-secondary">
          Histogram bins
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(
            distribution.bins.length,
          )}
        </dd>
      </div>

      <div className="min-w-0 rounded-lg border border-border p-3">
        <dt className="text-xs text-text-secondary">
          Histogram range
        </dt>

        <dd className="mt-2 break-all font-mono text-sm font-medium text-text-primary">
          {range}
        </dd>
      </div>
    </dl>
  )
}


function HistogramBinTable({ bins }) {
  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-text-primary">
        View histogram bin data
      </summary>

      <div className="p-3 pt-0">
        <Table
          caption="Histogram bin frequencies"
          containerClassName="max-h-72 overflow-auto"
        >
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              <TableHead>Bin</TableHead>
              <TableHead>Interval</TableHead>
              <TableHead>Count</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {bins.map((bin) => (
              <TableRow key={bin.binIndex}>
                <TableCell>
                  {bin.binIndex}
                </TableCell>

                <TableCell className="whitespace-nowrap font-mono text-xs">
                  {formatBinInterval(bin)}
                </TableCell>

                <TableCell className="tabular-nums">
                  {formatNumber(bin.count)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </details>
  )
}


function HistogramChart({ distribution }) {
  const chartData =
    prepareHistogramData(distribution)

  const isConstant =
    chartData.length === 1 &&
    chartData[0].lower_bound ===
      chartData[0].upper_bound

  return (
    <div className="space-y-4">
      <DistributionSummary
        distribution={distribution}
      />

      {distribution.valid_count === 0 ? (
        <EmptyState
          icon={ChartColumn}
          title="No finite observations"
          description="A histogram cannot be generated because this column contains no finite numerical values."
        />
      ) : (
        <>
          {isConstant && (
            <div className="rounded-lg border border-border bg-background p-3 text-sm text-text-secondary">
              All finite observations have the
              same value:{' '}

              <span className="font-medium text-text-primary">
                {formatStatistic(
                  chartData[0].lower_bound,
                )}
              </span>
              .
            </div>
          )}

          <div className="h-80 w-full min-w-0">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <BarChart
                data={chartData}
                accessibilityLayer
                barCategoryGap={0}
                barGap={0}
                margin={{
                  top: 16,
                  right: 16,
                  bottom: 20,
                  left: 0,
                }}
              >
                <CartesianGrid
                  stroke="#D8DED2"
                  strokeDasharray="3 3"
                  vertical={false}
                />

                <XAxis
                  dataKey="binIndex"
                  tick={{
                    fill: '#5F7066',
                    fontSize: 11,
                  }}
                  axisLine={{
                    stroke: '#D8DED2',
                  }}
                  tickLine={false}
                  minTickGap={24}
                  label={{
                    value: 'Histogram bin',
                    position: 'insideBottom',
                    offset: -12,
                    fill: '#5F7066',
                    fontSize: 12,
                  }}
                />

                <YAxis
                  allowDecimals={false}
                  domain={[0, 'auto']}
                  tick={{
                    fill: '#5F7066',
                    fontSize: 11,
                  }}
                  axisLine={false}
                  tickLine={false}
                  width={55}
                />

                <Tooltip
                  content={<HistogramTooltip />}
                  cursor={{
                    fill: '#214E410D',
                  }}
                />

                <Bar
                  dataKey="count"
                  name="Observations"
                  fill="#214E41"
                  stroke="#F5F5ED"
                  strokeWidth={0.5}
                  isAnimationActive={false}
                  maxBarSize={
                    isConstant ? 100 : undefined
                  }
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <p className="text-xs leading-relaxed text-text-secondary">
            The vertical axis shows observation
            counts. Hover over a bar or inspect
            the bin data to view its numerical
            interval. Missing and non-finite
            values are excluded.
          </p>

          <HistogramBinTable bins={chartData} />
        </>
      )}
    </div>
  )
}


export function NumericalDistribution({
  distributions,
}) {
  const [
    selectedColumn,
    setSelectedColumn,
  ] = useState('')

  const selectedDistribution =
    distributions.find(
      (distribution) =>
        distribution.column === selectedColumn,
    ) ??
    distributions[0] ??
    null

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Numerical distribution
        </CardTitle>

        <CardDescription>
          Explore the frequency distribution
          of individual numerical features.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {selectedDistribution === null ? (
          <EmptyState
            icon={ChartColumn}
            title="No numerical distributions"
            description="Upload a dataset containing numerical features to explore histogram distributions."
          />
        ) : (
          <>
            <Select
              label="Numerical feature"
              value={selectedDistribution.column}
              onChange={(event) =>
                setSelectedColumn(
                  event.target.value,
                )
              }
              containerClassName="max-w-md"
            >
              {distributions.map(
                (distribution) => (
                  <option
                    key={distribution.column}
                    value={distribution.column}
                  >
                    {distribution.column}
                  </option>
                ),
              )}
            </Select>

            <HistogramChart
              key={selectedDistribution.column}
              distribution={selectedDistribution}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}
