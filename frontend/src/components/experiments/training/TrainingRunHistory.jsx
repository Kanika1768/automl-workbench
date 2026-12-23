
import {
  ChevronLeft,
  ChevronRight,
  History,
  RefreshCw,
} from 'lucide-react'

import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../ui/Card'

import {
  LoadingState,
} from '../../common/LoadingState'

import {
  ErrorState,
} from '../../common/ErrorState'

import {
  EmptyState,
} from '../../common/EmptyState'

import {
  formatNumber,
  formatPercentage,
  formatModelName,
} from '../../../lib/formatters'

const STATUS_PRESENTATION = {
  pending: {
    label: 'Pending',
    variant: 'warning',
  },
  running: {
    label: 'Running',
    variant: 'info',
  },
  succeeded: {
    label: 'Succeeded',
    variant: 'success',
  },
  failed: {
    label: 'Failed',
    variant: 'danger',
  },
}

const timestampFormatter =
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  })

function formatTimestamp(value) {
  if (
    typeof value !== 'string' ||
    !value.trim()
  ) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return timestampFormatter.format(date)
}

function formatRunDuration(run) {
  if (
    typeof run.started_at !== 'string' ||
    typeof run.completed_at !== 'string'
  ) {
    return '—'
  }

  const startedAt = Date.parse(
    run.started_at,
  )

  const completedAt = Date.parse(
    run.completed_at,
  )

  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(completedAt) ||
    completedAt < startedAt
  ) {
    return '—'
  }

  const seconds =
    (completedAt - startedAt) / 1000

  if (seconds < 60) {
    return `${seconds.toFixed(2)} s`
  }

  const totalSeconds = Math.floor(seconds)

  const hours = Math.floor(
    totalSeconds / 3600,
  )

  const minutes = Math.floor(
    (totalSeconds % 3600) / 60,
  )

  const remainingSeconds =
    totalSeconds % 60

  if (hours > 0) {
    return `${hours} h ${minutes} m ${remainingSeconds} s`
  }

  return `${minutes} m ${remainingSeconds} s`
}

function TrainingStatusBadge({
  status,
}) {
  const presentation =
    Object.hasOwn(
      STATUS_PRESENTATION,
      status,
    )
      ? STATUS_PRESENTATION[status]
      : {
          label: 'Unknown',
          variant: 'neutral',
        }

  return (
    <Badge
      variant={presentation.variant}
      dot
    >
      {presentation.label}
    </Badge>
  )
}

function TrainingRunRow({
  run,
  onViewRun,
  disabled,
}) {
  const succeeded =
    run.status === 'succeeded'

  const completed =
    succeeded ||
    run.status === 'failed'

  return (
    <tr className="border-b border-border last:border-b-0">
      <td className="px-4 py-4 align-top">
        <TrainingStatusBadge
          status={run.status}
        />

        {run.status === 'failed' &&
          run.error_message && (
            <p className="mt-2 max-w-xs break-words text-xs leading-relaxed text-text-secondary">
              {run.error_message}
            </p>
          )}
      </td>

      <td className="whitespace-nowrap px-4 py-4 align-top text-sm font-medium text-text-primary">
        {succeeded
          ? formatModelName(
              run.best_model_name,
            )
          : '—'}
      </td>

      <td className="whitespace-nowrap px-4 py-4 align-top text-sm font-semibold tabular-nums text-text-primary">
        {succeeded
          ? formatPercentage(
              run.best_cv_score,
            )
          : '—'}
      </td>

      <td className="whitespace-nowrap px-4 py-4 align-top text-sm text-text-secondary">
        {formatRunDuration(run)}
      </td>

      <td className="whitespace-nowrap px-4 py-4 align-top">
        <div className="space-y-1 text-xs text-text-secondary">
          <p>
            Created:{' '}
            {formatTimestamp(
              run.created_at,
            )}
          </p>

          <p>
            Started:{' '}
            {formatTimestamp(
              run.started_at,
            )}
          </p>

          <p>
            Completed:{' '}
            {formatTimestamp(
              run.completed_at,
            )}
          </p>
        </div>
      </td>

      <td className="whitespace-nowrap px-4 py-4 text-right align-top">
        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled ||
            !completed
          }
          aria-label={`View results for training run ${run.id}`}
          onClick={() => onViewRun(run.id)}
        >
          View results
        </Button>
      </td>
    </tr>
  )
}

function TrainingHistoryPagination({
  history,
  disabled,
}) {
  const {
    page,
    pageSize,
    total,
    totalPages,
    goToPage,
  } = history

  const firstItem =
    total === 0
      ? 0
      : (page - 1) * pageSize + 1

  const lastItem = Math.min(
    page * pageSize,
    total,
  )

  return (
    <nav
      aria-label="Training history pagination"
      className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-sm text-text-secondary">
        Showing {formatNumber(firstItem)}
        {'–'}
        {formatNumber(lastItem)}
        {' of '}
        {formatNumber(total)}
        {total === 1
          ? ' run'
          : ' runs'}
      </p>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled ||
            page <= 1
          }
          aria-label="Previous training history page"
          onClick={() => goToPage(page - 1)}
        >
          <ChevronLeft
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Button>

        <span
          aria-live="polite"
          className="whitespace-nowrap px-2 text-sm"
        >
          Page {formatNumber(page)}
          {' of '}
          {formatNumber(totalPages)}
        </span>

        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled ||
            page >= totalPages
          }
          aria-label="Next training history page"
          onClick={() => goToPage(page + 1)}
        >
          <ChevronRight
            aria-hidden="true"
            className="h-4 w-4"
          />
        </Button>
      </div>
    </nav>
  )
}

export function TrainingRunHistory({
  history,
  onViewRun,
  disabled = false,
}) {
  const interactionsDisabled =
    disabled ||
    history.isLoading

  function refreshHistory() {
    if (interactionsDisabled) {
      return
    }

    history.reload()
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>
              Training history
            </CardTitle>

            <CardDescription>
              Track previous training executions,
              model selection outcomes and
              persisted results.
            </CardDescription>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={interactionsDisabled}
            onClick={refreshHistory}
            leftIcon={
              <RefreshCw className="h-4 w-4" />
            }
          >
            Refresh history
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {history.isLoading && (
          <LoadingState
            title="Loading training history..."
            description="Retrieving persisted training executions."
          />
        )}

        {history.isError && (
          <ErrorState
            title="Unable to load training history"
            description={history.error}
            onRetry={
              disabled
                ? undefined
                : refreshHistory
            }
          />
        )}

        {history.isSuccess &&
          history.runs.length === 0 && (
            <EmptyState
              icon={History}
              title="No training runs yet"
              description="Start your first training run to compare classification algorithms and evaluate model performance."
            />
          )}

        {history.isSuccess &&
          history.runs.length > 0 && (
            <>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table
                  aria-label="Training runs"
                  className="w-full text-left"
                >
                  <thead className="border-b border-border bg-surface-secondary">
                    <tr className="whitespace-nowrap text-xs font-semibold text-text-secondary">
                      <th
                        scope="col"
                        className="px-4 py-3"
                      >
                        Status
                      </th>

                      <th
                        scope="col"
                        className="px-4 py-3"
                      >
                        Winning model
                      </th>

                      <th
                        scope="col"
                        className="px-4 py-3"
                      >
                        Mean CV score
                      </th>

                      <th
                        scope="col"
                        className="px-4 py-3"
                      >
                        Duration
                      </th>

                      <th
                        scope="col"
                        className="px-4 py-3"
                      >
                        Timestamps
                      </th>

                      <th
                        scope="col"
                        className="px-4 py-3 text-right"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {history.runs.map((run) => (
                      <TrainingRunRow
                        key={run.id}
                        run={run}
                        onViewRun={onViewRun}
                        disabled={
                          interactionsDisabled
                        }
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="text-xs leading-relaxed text-text-secondary">
                CV scores use each run's saved
                selection metric and configuration.
                Scores from different configurations
                may not be directly comparable.
                Timestamps are shown in your local
                time zone.
              </p>

              <TrainingHistoryPagination
                history={history}
                disabled={
                  interactionsDisabled
                }
              />
            </>
          )}
      </CardContent>
    </Card>
  )
}
