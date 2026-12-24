
import {
  useId,
  useState,
} from 'react'

import {
  formatModelName,
  formatMetricName,
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'

import {
  OptimizationHistoryChart,
} from './OptimizationHistoryChart'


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


function hasSuccessfulScore(candidate) {
  return (
    candidate?.status === 'success' &&
    Number.isFinite(candidate.mean_score) &&
    candidate.mean_score >= 0 &&
    candidate.mean_score <= 1
  )
}


function formatCandidateScore(candidate) {
  return hasSuccessfulScore(candidate)
    ? formatPercentage(candidate.mean_score)
    : '—'
}


function formatImprovement(baseline, selected) {
  if (
    !hasSuccessfulScore(baseline) ||
    !hasSuccessfulScore(selected)
  ) {
    return '—'
  }

  const difference =
    (selected.mean_score - baseline.mean_score) * 100

  const rounded = Number(difference.toFixed(2))

  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)} pp`
}


function getSelectedConfiguration(history) {
  if (history.best_candidate.status !== 'success') {
    return 'No successful configuration'
  }

  if (history.best_trial_number === null) {
    return 'Baseline retained'
  }

  return `Trial ${history.best_trial_number}`
}


function formatCandidateStatus(status) {
  switch (status) {
    case 'success':
      return 'Completed'

    case 'failed':
      return 'Failed'

    case 'skipped':
      return 'Skipped'

    default:
      return 'Unknown'
  }
}


function formatHyperparameter(value) {
  if (value === null) {
    return 'None'
  }

  if (typeof value === 'boolean') {
    return value ? 'True' : 'False'
  }

  if (
    typeof value === 'string' ||
    Number.isFinite(value)
  ) {
    return String(value)
  }

  return '—'
}


// ============================================================
// Optimization summary statistics
// ============================================================

function OptimizationStatistic({
  label,
  value,
}) {
  return (
    <div className="rounded-lg border border-border p-4">
      <dt className="text-xs font-medium text-text-secondary">
        {label}
      </dt>

      <dd className="mt-2 text-xl font-semibold tabular-nums text-text-primary">
        {value}
      </dd>
    </div>
  )
}


function OptimizationOverview({
  histories,
}) {
  const totals = histories.reduce(
    (result, history) => ({
      requested:
        result.requested + history.requested_trials,

      recorded:
        result.recorded + history.trials.length,

      completed:
        result.completed + history.completed_trials,

      failed:
        result.failed + history.failed_trials,

      skipped:
        result.skipped + history.skipped_trials,

      duration:
        result.duration + history.duration_seconds,
    }),
    {
      requested: 0,
      recorded: 0,
      completed: 0,
      failed: 0,
      skipped: 0,
      duration: 0,
    },
  )

  return (
    <dl
      aria-label="Optimization summary"
      className="grid grid-cols-2 gap-3 xl:grid-cols-3"
    >
      <OptimizationStatistic
        label="Requested trials"
        value={formatNumber(totals.requested)}
      />

      <OptimizationStatistic
        label="Recorded trials"
        value={formatNumber(totals.recorded)}
      />

      <OptimizationStatistic
        label="Completed trials"
        value={formatNumber(totals.completed)}
      />

      <OptimizationStatistic
        label="Failed trials"
        value={formatNumber(totals.failed)}
      />

      <OptimizationStatistic
        label="Skipped trials"
        value={formatNumber(totals.skipped)}
      />

      <OptimizationStatistic
        label="Baseline and search duration"
        value={formatDuration(totals.duration)}
      />
    </dl>
  )
}


// ============================================================
// Baseline and selected configuration comparison
// ============================================================

function OptimizationComparison({
  histories,
  bestModelName,
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table
        aria-label="Baseline and selected configuration comparison"
        className="w-full text-left text-sm"
      >
        <thead className="border-b border-border bg-surface-secondary">
          <tr>
            {[
              'Algorithm',
              'Baseline CV',
              'Selected CV',
              'CV improvement',
              'Selected configuration',
            ].map((label) => (
              <th
                key={label}
                scope="col"
                className="whitespace-nowrap px-4 py-3 font-medium"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {histories.map((history) => {
            const isWinner =
              history.model_name === bestModelName

            return (
              <tr
                key={history.model_name}
                className={
                  isWinner
                    ? 'bg-primary/5'
                    : undefined
                }
              >
                <th
                  scope="row"
                  className="px-4 py-4 font-medium text-text-primary"
                >
                  {formatModelName(history.model_name)}

                  {isWinner && (
                    <span className="mt-1 block text-xs font-medium text-primary">
                      Best candidate
                    </span>
                  )}
                </th>

                <td className="whitespace-nowrap px-4 py-4 tabular-nums">
                  {formatCandidateScore(history.baseline)}
                </td>

                <td className="whitespace-nowrap px-4 py-4 font-semibold tabular-nums">
                  {formatCandidateScore(history.best_candidate)}
                </td>

                <td className="whitespace-nowrap px-4 py-4 tabular-nums">
                  {formatImprovement(
                    history.baseline,
                    history.best_candidate,
                  )}
                </td>

                <td className="px-4 py-4 text-text-secondary">
                  {getSelectedConfiguration(history)}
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
// Candidate hyperparameters
// ============================================================

function CandidateHyperparameters({
  hyperparameters,
}) {
  return (
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {Object.entries(hyperparameters).map(
        ([name, value]) => (
          <div
            key={name}
            className="rounded-md border border-border p-3"
          >
            <dt className="break-all font-mono text-xs text-text-secondary">
              {name}
            </dt>

            <dd className="mt-1 break-all text-sm font-medium text-text-primary">
              {formatHyperparameter(value)}
            </dd>
          </div>
        ),
      )}
    </dl>
  )
}


// ============================================================
// Individual trial diagnostics
// ============================================================

function CandidateDetails({
  candidate,
}) {
  return (
    <details className="min-w-48">
      <summary className="cursor-pointer text-xs font-medium text-primary">
        View details
      </summary>

      <div className="mt-3 space-y-3">
        {candidate.error_message && (
          <p className="break-words text-xs text-text-secondary">
            {candidate.error_message}
          </p>
        )}

        {candidate.fold_scores.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-text-primary">
              Individual fold scores
            </p>

            <dl className="space-y-1">
              {candidate.fold_scores.map(
                (score, index) => (
                  <div
                    key={index}
                    className="flex justify-between gap-3 text-xs"
                  >
                    <dt className="text-text-secondary">
                      Fold {index + 1}
                    </dt>

                    <dd className="tabular-nums">
                      {formatPercentage(score)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </div>
        )}

        <CandidateHyperparameters
          hyperparameters={candidate.hyperparameters}
        />
      </div>
    </details>
  )
}


function TrialHistoryTable({
  history,
}) {
  const candidates = [
    {
      label: 'Baseline',
      candidate: history.baseline,
      selected:
        history.best_trial_number === null &&
        history.baseline.status === 'success',
    },
    ...history.trials.map((trial) => ({
      label: `Trial ${trial.trial_number}`,
      candidate: trial.result,
      selected:
        history.best_trial_number === trial.trial_number &&
        trial.result.status === 'success',
    })),
  ]

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table
        aria-label="Optimization trial history"
        className="w-full text-left text-sm"
      >
        <thead className="border-b border-border bg-surface-secondary">
          <tr>
            {[
              'Configuration',
              'Status',
              'Mean CV',
              'Std. deviation',
              'Duration',
              'Details',
            ].map((label) => (
              <th
                key={label}
                scope="col"
                className="whitespace-nowrap px-4 py-3 font-medium"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {candidates.map((item) => (
            <tr
              key={item.label}
              className={
                item.selected
                  ? 'bg-primary/5'
                  : undefined
              }
            >
              <th
                scope="row"
                className="whitespace-nowrap px-4 py-4 align-top font-medium"
              >
                {item.label}

                {item.selected && (
                  <span className="mt-1 block text-xs text-primary">
                    Selected
                  </span>
                )}
              </th>

              <td className="px-4 py-4 align-top">
                {formatCandidateStatus(
                  item.candidate.status,
                )}
              </td>

              <td className="whitespace-nowrap px-4 py-4 align-top tabular-nums">
                {formatCandidateScore(item.candidate)}
              </td>

              <td className="whitespace-nowrap px-4 py-4 align-top tabular-nums">
                {formatPercentage(
                  item.candidate.std_score,
                )}
              </td>

              <td className="whitespace-nowrap px-4 py-4 align-top tabular-nums">
                {formatDuration(
                  item.candidate.duration_seconds,
                )}
              </td>

              <td className="px-4 py-4 align-top">
                <CandidateDetails
                  candidate={item.candidate}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}


// ============================================================
// Algorithm-specific optimization history
// ============================================================

function AlgorithmOptimizationHistory({
  histories,
  bestModelName,
  selectionMetric,
}) {
  const selectId = useId()

  const [selectedModel, setSelectedModel] = useState(
    () => (
      histories.find(
        (history) => history.model_name === bestModelName,
      ) ?? histories[0]
    ).model_name,
  )

  const history =
    histories.find(
      (item) => item.model_name === selectedModel,
    ) ?? histories[0]

  const successful =
    history.best_candidate.status === 'success'

  const unrecordedTrials =
    history.requested_trials - history.trials.length

  return (
    <section
      aria-label="Algorithm optimization history"
      className="space-y-4"
    >
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-text-primary">
          Algorithm trial history
        </h4>

        <p className="text-sm text-text-secondary">
          Inspect the baseline and individual search trials
          recorded for each algorithm.
        </p>
      </div>

      <div className="max-w-sm space-y-2">
        <label
          htmlFor={selectId}
          className="block text-sm font-medium text-text-primary"
        >
          Algorithm
        </label>

        <select
          id={selectId}
          value={history.model_name}
          onChange={(event) =>
            setSelectedModel(event.target.value)
          }
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary focus-visible:outline-2 focus-visible:outline-primary"
        >
          {histories.map((item) => (
            <option
              key={item.model_name}
              value={item.model_name}
            >
              {formatModelName(item.model_name)}
            </option>
          ))}
        </select>
      </div>

      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        <OptimizationStatistic
          label="Requested trials"
          value={formatNumber(history.requested_trials)}
        />

        <OptimizationStatistic
          label="Recorded trials"
          value={formatNumber(history.trials.length)}
        />

        <OptimizationStatistic
          label="Search timeout"
          value={`${formatNumber(history.timeout_seconds)} s`}
        />
      </dl>

      {unrecordedTrials > 0 && (
        <p className="rounded-lg border border-border bg-surface-secondary p-3 text-sm text-text-secondary">
          {formatNumber(unrecordedTrials)} of the requested
          search trials were not recorded. The search may
          finish before exhausting its trial budget.
        </p>
      )}

      <div className="space-y-3 rounded-lg border border-border p-4">
        <h5 className="text-sm font-semibold text-text-primary">
          Selected configuration
        </h5>

        <p className="text-sm font-medium text-primary">
          {getSelectedConfiguration(history)}
        </p>

        {successful ? (
          <>
            <p className="text-sm text-text-secondary">
              Mean CV score:{' '}
              <span className="font-semibold text-text-primary">
                {formatCandidateScore(history.best_candidate)}
              </span>
            </p>

            <CandidateHyperparameters
              hyperparameters={
                history.best_candidate.hyperparameters
              }
            />
          </>
        ) : (
          <p className="text-sm text-text-secondary">
            Neither the baseline nor the recorded trials
            produced a successful configuration.
          </p>
        )}
      </div>

      <OptimizationHistoryChart
        key={`chart-${history.model_name}`}
        history={history}
        selectionMetric={selectionMetric}
      />

      <TrialHistoryTable
        key={`table-${history.model_name}`}
        history={history}
      />

      <p className="text-xs leading-relaxed text-text-secondary">
        Trial numbers match the persisted optimization history
        and start at zero. The baseline is evaluated separately
        from the additional search trials.
      </p>
    </section>
  )
}


// ============================================================
// Complete optimization results
// ============================================================

export function OptimizationResults({
  selection,
}) {
  const histories = selection?.optimization_results

  if (
    !Array.isArray(histories) ||
    histories.length === 0
  ) {
    return null
  }

  return (
    <section
      aria-label="Hyperparameter optimization results"
      className="min-w-0 space-y-5 border-t border-border pt-6"
    >
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight text-text-primary">
          Hyperparameter optimization
        </h3>

        <p className="text-sm leading-relaxed text-text-secondary">
          Compare configured baselines with the selected
          configurations from the recorded hyperparameter search.
        </p>

        <p className="text-xs text-text-secondary">
          Selection metric:{' '}
          <span className="font-medium text-text-primary">
            {formatMetricName(selection.selection_metric)}
          </span>
        </p>
      </div>

      <OptimizationOverview
        histories={histories}
      />

      <OptimizationComparison
        histories={histories}
        bestModelName={selection.best_model_name}
      />

      <p className="text-xs leading-relaxed text-text-secondary">
        CV improvement is measured in percentage points (pp).
        Configurations are ranked by higher mean cross-validation
        score, followed by lower standard deviation. Exact ties
        retain the earlier configuration, including the baseline.
        Cross-validation improvements do not guarantee better
        performance on unseen data.
      </p>

      <AlgorithmOptimizationHistory
        histories={histories}
        bestModelName={selection.best_model_name}
        selectionMetric={selection.selection_metric}
      />
    </section>
  )
}
