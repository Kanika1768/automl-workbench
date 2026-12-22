
import {
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { Badge } from '../ui/Badge'

import {
  formatNumber,
} from '../../lib/formatters'


function QualityIssue({ issue }) {
  const isWarning =
    issue.severity === 'warning'

  const Icon = isWarning
    ? AlertTriangle
    : Info

  return (
    <li className="flex items-start gap-3 rounded-lg border border-border p-4">
      <div
        className={
          isWarning
            ? 'shrink-0 rounded-lg bg-warning-soft p-2 text-warning'
            : 'shrink-0 rounded-lg bg-info-soft p-2 text-info'
        }
      >
        <Icon
          size={18}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              isWarning ? 'warning' : 'info'
            }
          >
            {isWarning
              ? 'Warning'
              : 'Information'}
          </Badge>

          {issue.column !== null && (
            <span className="break-all font-mono text-xs text-text-secondary">
              {issue.column}
            </span>
          )}
        </div>

        <p className="mt-2 break-words text-sm leading-relaxed text-text-primary">
          {issue.message}
        </p>
      </div>
    </li>
  )
}


export function DataQualityReport({ report }) {
  const sortedIssues = [...report.issues].sort(
    (first, second) =>
      Number(second.severity === 'warning') -
      Number(first.severity === 'warning'),
  )

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Data quality report</CardTitle>

        <CardDescription>
          Potential data quality concerns detected
          during exploratory analysis.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-text-secondary">
              Total issues
            </p>

            <p className="mt-2 text-xl font-semibold text-text-primary">
              {formatNumber(report.total_issues)}
            </p>
          </div>

          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-text-secondary">
              Warnings
            </p>

            <p className="mt-2 text-xl font-semibold text-warning">
              {formatNumber(report.warning_count)}
            </p>
          </div>

          <div className="rounded-lg border border-border p-3">
            <p className="text-xs text-text-secondary">
              Information
            </p>

            <p className="mt-2 text-xl font-semibold text-info">
              {formatNumber(report.info_count)}
            </p>
          </div>
        </div>

        {sortedIssues.length === 0 ? (
          <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-4">
            <CheckCircle2
              size={22}
              className="mt-0.5 shrink-0 text-success"
              aria-hidden="true"
            />

            <div>
              <p className="font-medium text-text-primary">
                No data quality issues detected
              </p>

              <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                The current analysis checks did not
                identify any quality concerns.
              </p>
            </div>
          </div>
        ) : (
          <ul
            aria-label="Detected data quality issues"
            className="max-h-[28rem] space-y-3 overflow-y-auto pr-1"
          >
            {sortedIssues.map((issue, index) => (
              <QualityIssue
                key={`${issue.code}-${issue.column}-${index}`}
                issue={issue}
              />
            ))}
          </ul>
        )}

        <p className="text-xs leading-relaxed text-text-secondary">
          Data quality findings are diagnostic.
          Review them before configuring preprocessing
          and model training.
        </p>
      </CardContent>
    </Card>
  )
}
