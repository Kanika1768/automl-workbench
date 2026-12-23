import {
  Trophy,
} from 'lucide-react'

import { Badge } from '../../ui/Badge'

import {
  formatModelName,
  formatMetricName,
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'


function formatDuration(value) {
  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—'
  }

  if (value > 0 && value < 0.01) {
    return '<0.01 s'
  }

  return `${value.toFixed(2)} s`
}


// ============================================================
// Candidate summary
// ============================================================

function CandidateSummary({
  label,
  value,
  className = '',
}) {
  return (
    <div className="rounded-lg border border-border p-4">
      <p className="text-xs font-medium text-text-secondary">
        {label}
      </p>

      <p
        className={`mt-2 text-xl font-semibold ${className}`}
      >
        {formatNumber(value)}
      </p>
    </div>
  )
}


// ============================================================
// Cross-validation score
// ============================================================

function ScoreBar({
  score,
}) {
  const validScore =
    Number.isFinite(score) &&
    score >= 0 &&
    score <= 1

  if (!validScore) {
    return <span>—</span>
  }

  return (
    <div className="min-w-28 space-y-2">
      <p className="font-semibold text-text-primary">
        {formatPercentage(score)}
      </p>

      <div
        aria-hidden="true"
        className="h-2 overflow-hidden rounded-full bg-border"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{
            width: `${score * 100}%`,
          }}
        />
      </div>
    </div>
  )
}


// ============================================================
// Ranked candidates
// ============================================================

function RankedCandidates({
  candidates,
  bestModelName,
}) {
  if (candidates.length === 0) {
    return (
      <div className="rounded-lg border border-border p-5">
        <p className="text-sm text-text-secondary">
          No candidate completed cross-validation
          successfully.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border bg-surface-secondary">
          <tr>
            <th
              scope="col"
              className="px-4 py-3 font-medium"
            >
              Rank
            </th>

            <th
              scope="col"
              className="px-4 py-3 font-medium"
            >
              Algorithm
            </th>

            <th
              scope="col"
              className="px-4 py-3 font-medium"
            >
              Mean CV score
            </th>

            <th
              scope="col"
              className="px-4 py-3 font-medium"
            >
              Std. deviation
            </th>

            <th
              scope="col"
              className="px-4 py-3 font-medium"
            >
              Duration
            </th>
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {candidates.map((candidate, index) => {
            const isWinner =
              candidate.model_name === bestModelName

            return (
              <tr
                key={candidate.model_name}
                className={
                  isWinner
                    ? 'bg-primary/5'
                    : undefined
                }
              >
                <td className="px-4 py-4 font-medium">
                  {index + 1}
                </td>

                <td className="px-4 py-4">
                  <div className="space-y-2">
                    <p className="font-medium text-text-primary">
                      {formatModelName(
                        candidate.model_name,
                      )}
                    </p>

                    {isWinner && (
                      <Badge variant="primary">
                        <Trophy
                          aria-hidden="true"
                          className="mr-1 h-3 w-3"
                        />

                        Best candidate
                      </Badge>
                    )}
                  </div>
                </td>

                <td className="px-4 py-4">
                  <ScoreBar
                    score={candidate.mean_score}
                  />
                </td>

                <td className="whitespace-nowrap px-4 py-4 text-text-secondary">
                  {formatPercentage(
                    candidate.std_score,
                  )}
                </td>

                <td className="whitespace-nowrap px-4 py-4 text-text-secondary">
                  {formatDuration(
                    candidate.duration_seconds,
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}


// ============================================================
// Individual cross-validation fold scores
// ============================================================

function CandidateFoldScores({
  candidates,
}) {
  if (candidates.length === 0) {
    return null
  }

  return (
    <details className="rounded-lg border border-border p-4">
      <summary className="cursor-pointer text-sm font-medium text-text-primary">
        Individual cross-validation fold scores
      </summary>

      <div className="mt-4 space-y-4">
        {candidates.map((candidate) => (
          <div
            key={candidate.model_name}
            className="space-y-3"
          >
            <p className="text-sm font-medium text-text-primary">
              {formatModelName(
                candidate.model_name,
              )}
            </p>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
              {candidate.fold_scores.map(
                (score, index) => (
                  <div
                    key={index}
                    className="rounded-md border border-border p-3"
                  >
                    <p className="text-xs text-text-secondary">
                      Fold {index + 1}
                    </p>

                    <p className="mt-1 text-sm font-semibold text-text-primary">
                      {formatPercentage(score)}
                    </p>
                  </div>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}


// ============================================================
// Failed and skipped candidates
// ============================================================

function UnsuccessfulCandidates({
  candidates,
}) {
  if (candidates.length === 0) {
    return null
  }

  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold text-text-primary">
        Candidate diagnostics
      </h4>

      {candidates.map((candidate) => (
        <div
          key={candidate.model_name}
          className="space-y-3 rounded-lg border border-border p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">
              {formatModelName(
                candidate.model_name,
              )}
            </p>

            <span
              className={
                candidate.status === 'failed'
                  ? 'text-sm font-medium text-red-700'
                  : 'text-sm font-medium text-amber-700'
              }
            >
              {candidate.status === 'failed'
                ? 'Failed'
                : 'Skipped'}
            </span>
          </div>

          <p className="break-words text-sm text-text-secondary">
            {candidate.error_message ||
              'No diagnostic message available.'}
          </p>

          <p className="text-xs text-text-secondary">
            Duration:{' '}
            {formatDuration(
              candidate.duration_seconds,
            )}
          </p>
        </div>
      ))}
    </div>
  )
}


// ============================================================
// Complete model comparison
// ============================================================

export function ModelComparison({
  selection,
}) {
  if (!selection) {
    return null
  }

  const rankedCandidates =
    selection.ranked_candidates

  const unsuccessfulCandidates =
    selection.candidates.filter(
      (candidate) =>
        candidate.status !== 'success',
    )


  return (
    <section
      aria-label="Model comparison"
      className="space-y-5"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight text-text-primary">
          Model comparison
        </h3>

        <p className="text-sm text-text-secondary">
          Candidate algorithms evaluated using
          shared stratified cross-validation folds.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <CandidateSummary
          label="Successful"
          value={selection.successful_count}
          className="text-primary"
        />

        <CandidateSummary
          label="Failed"
          value={selection.failed_count}
          className="text-text-primary"
        />

        <CandidateSummary
          label="Skipped"
          value={selection.skipped_count}
          className="text-text-primary"
        />

        <div className="rounded-lg border border-border p-4">
          <p className="text-xs font-medium text-text-secondary">
            Selection duration
          </p>

          <p className="mt-2 text-xl font-semibold text-text-primary">
            {formatDuration(
              selection.total_duration_seconds,
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-secondary">
        <p>
          Selection metric:{' '}
          <span className="font-medium text-text-primary">
            {formatMetricName(
              selection.selection_metric,
            )}
          </span>
        </p>

        <p>
          CV folds:{' '}
          <span className="font-medium text-text-primary">
            {formatNumber(
              selection.n_splits,
            )}
          </span>
        </p>
      </div>

      <RankedCandidates
        candidates={rankedCandidates}
        bestModelName={
          selection.best_model_name
        }
      />

      <p className="text-xs leading-relaxed text-text-secondary">
        Candidates are ranked by descending mean
        cross-validation score, followed by ascending
        standard deviation. Exact ties preserve the
        original algorithm selection order. These
        scores are calculated on cross-validation
        folds, not the held-out test set.
      </p>

      <CandidateFoldScores
        candidates={rankedCandidates}
      />

      <UnsuccessfulCandidates
        candidates={unsuccessfulCandidates}
      />
    </section>
  )
}