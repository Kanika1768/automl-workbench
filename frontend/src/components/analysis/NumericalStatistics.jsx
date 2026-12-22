
import { ChartNoAxesCombined } from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import { EmptyState } from '../common/EmptyState'

import {
  formatNumber,
} from '../../lib/formatters'

import {
  formatStatistic,
} from '../../lib/analysisFormatters'


const STATISTIC_COLUMNS = [
  {
    key: 'count',
    label: 'Count',
    description: 'Number of finite observations',
  },
  {
    key: 'mean',
    label: 'Mean',
    description: 'Arithmetic average',
  },
  {
    key: 'median',
    label: 'Median',
    description: 'Middle observation',
  },
  {
    key: 'std',
    label: 'Std. deviation',
    description: 'Sample standard deviation',
  },
  {
    key: 'variance',
    label: 'Variance',
    description: 'Sample variance',
  },
  {
    key: 'min',
    label: 'Minimum',
    description: 'Smallest finite observation',
  },
  {
    key: 'q1',
    label: 'Q1',
    description: 'First quartile',
  },
  {
    key: 'q3',
    label: 'Q3',
    description: 'Third quartile',
  },
  {
    key: 'max',
    label: 'Maximum',
    description: 'Largest finite observation',
  },
  {
    key: 'iqr',
    label: 'IQR',
    description: 'Interquartile range',
  },
  {
    key: 'skewness',
    label: 'Skewness',
    description: 'Distribution asymmetry',
  },
  {
    key: 'kurtosis',
    label: 'Kurtosis',
    description: 'Distribution tail heaviness',
  },
]


function StatisticCell({ value, statisticKey }) {
  const formattedValue =
    statisticKey === 'count'
      ? formatNumber(value)
      : formatStatistic(value)

  return (
    <TableCell
      className={
        value === null
          ? 'whitespace-nowrap text-text-secondary'
          : 'whitespace-nowrap font-mono text-xs tabular-nums'
      }
    >
      {formattedValue}
    </TableCell>
  )
}


export function NumericalStatistics({
  statistics,
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Numerical statistics
        </CardTitle>

        <CardDescription>
          Descriptive statistics calculated from
          finite numerical observations.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {statistics.length === 0 ? (
          <EmptyState
            icon={ChartNoAxesCombined}
            title="No numerical columns"
            description="This dataset does not contain columns classified as numerical."
          />
        ) : (
          <>
            <Table
              caption="Numerical descriptive statistics"
              containerClassName="max-h-[32rem] overflow-auto"
            >
              <TableHeader className="sticky top-0 z-10">
                <TableRow>
                  <TableHead>
                    Feature
                  </TableHead>

                  {STATISTIC_COLUMNS.map(
                    (statistic) => (
                      <TableHead
                        key={statistic.key}
                        title={statistic.description}
                      >
                        {statistic.label}
                      </TableHead>
                    ),
                  )}
                </TableRow>
              </TableHeader>

              <TableBody>
                {statistics.map((feature) => (
                  <TableRow key={feature.column}>
                    <TableHead
                      scope="row"
                      className="text-text-primary"
                    >
                      <div
                        className="max-w-64 truncate font-medium"
                        title={feature.column}
                      >
                        {feature.column}
                      </div>
                    </TableHead>

                    {STATISTIC_COLUMNS.map(
                      (statistic) => (
                        <StatisticCell
                          key={statistic.key}
                          statisticKey={statistic.key}
                          value={feature[statistic.key]}
                        />
                      ),
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="space-y-1 text-xs leading-relaxed text-text-secondary">
              <p>
                Missing and non-finite observations
                are excluded from numerical statistics.
              </p>

              <p>
                N/A indicates that a statistic is
                undefined or unavailable, not zero.
              </p>

              <p>
                Scroll horizontally to inspect all
                statistical measures.
              </p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
