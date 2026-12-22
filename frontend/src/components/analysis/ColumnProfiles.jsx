
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { Badge } from '../ui/Badge'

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


function FeatureTypeBadge({ featureType }) {
  const variants = {
    numerical: 'primary',
    categorical: 'info',
    boolean: 'neutral',
  }

  return (
    <Badge
      variant={variants[featureType] ?? 'neutral'}
    >
      {formatFeatureType(featureType)}
    </Badge>
  )
}


function ColumnQualityFlags({ column }) {
  const flags = []

  if (column.is_all_missing) {
    flags.push({
      label: 'All missing',
      variant: 'danger',
    })
  }

  if (column.is_constant) {
    flags.push({
      label: 'Constant',
      variant: 'warning',
    })
  }

  if (column.non_finite_count > 0) {
    flags.push({
      label: 'Non-finite values',
      variant: 'warning',
    })
  }

  if (
    column.missing_count > 0 &&
    !column.is_all_missing
  ) {
    flags.push({
      label: 'Missing values',
      variant: 'warning',
    })
  }

  if (flags.length === 0) {
    return (
      <span className="text-xs text-text-secondary">
        No flagged issues
      </span>
    )
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {flags.map((flag) => (
        <Badge
          key={flag.label}
          variant={flag.variant}
        >
          {flag.label}
        </Badge>
      ))}
    </div>
  )
}


export function ColumnProfiles({ columns }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Column profiles</CardTitle>

        <CardDescription>
          Inspect inferred types, missing observations,
          unique values and column-level quality flags.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <Table
          caption="Dataset column profiles"
          containerClassName="max-h-[32rem] overflow-auto"
        >
          <TableHeader className="sticky top-0 z-10">
            <TableRow>
              <TableHead>Column</TableHead>
              <TableHead>Feature type</TableHead>
              <TableHead>Missing</TableHead>
              <TableHead>Non-missing</TableHead>
              <TableHead>Unique</TableHead>
              <TableHead>Non-finite</TableHead>
              <TableHead>Quality flags</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {columns.map((column) => (
              <TableRow key={column.name}>
                <TableHead
                  scope="row"
                  className="text-text-primary"
                >
                  <div
                    className="max-w-64 truncate font-medium"
                    title={column.name}
                  >
                    {column.name}
                  </div>

                  <div className="mt-1 font-mono text-xs font-normal text-text-secondary">
                    {column.dtype}
                  </div>
                </TableHead>

                <TableCell>
                  <FeatureTypeBadge
                    featureType={column.feature_type}
                  />
                </TableCell>

                <TableCell className="whitespace-nowrap">
                  <p
                    className={
                      column.missing_count > 0
                        ? 'font-medium text-warning'
                        : 'text-text-primary'
                    }
                  >
                    {formatNumber(column.missing_count)}
                  </p>

                  <p className="mt-1 text-xs text-text-secondary">
                    {formatAnalysisPercentage(
                      column.missing_percentage,
                    )}
                  </p>
                </TableCell>

                <TableCell className="tabular-nums">
                  {formatNumber(
                    column.non_missing_count,
                  )}
                </TableCell>

                <TableCell className="whitespace-nowrap">
                  <p>
                    {formatNumber(column.unique_count)}
                  </p>

                  <p className="mt-1 text-xs text-text-secondary">
                    {formatAnalysisPercentage(
                      column.unique_percentage,
                    )}
                  </p>
                </TableCell>

                <TableCell className="tabular-nums">
                  {formatNumber(
                    column.non_finite_count,
                  )}
                </TableCell>

                <TableCell className="min-w-44">
                  <ColumnQualityFlags column={column} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <p className="text-xs leading-relaxed text-text-secondary">
          Column types are inferred from the uploaded
          data. Non-finite numerical values are reported
          separately from missing values.
          Scroll horizontally to inspect all statistics.
        </p>
      </CardContent>
    </Card>
  )
}
