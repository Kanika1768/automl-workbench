
import {
  Play,
  RefreshCw,
} from 'lucide-react'

import { Button } from '../../ui/Button'
import { Alert } from '../../ui/Alert'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../ui/Card'

import {
  formatNumber,
  formatPercentage,
  formatModelName,
  formatMetricName,
} from '../../../lib/formatters'

import {
  getTrainingWorkload,
} from '../../../lib/trainingWorkload'

function TrainingStatistic({
  label,
  children,
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-secondary p-4">
      <dt className="text-xs font-medium text-text-secondary">
        {label}
      </dt>

      <dd className="mt-2 break-words text-lg font-semibold text-text-primary">
        {children}
      </dd>
    </div>
  )
}

function TrainingFeedback({
  execution,
  optimizationEnabled,
}) {
  if (execution.isSubmitting) {
    return (
      <Alert
        variant="info"
        title="Training in progress"
      >
        {optimizationEnabled
          ? 'The server is preparing the dataset, evaluating baseline configurations and searching additional hyperparameter configurations through cross-validation. The winning model will be fitted and evaluated on the held-out test set.'
          : 'The server is preparing the dataset, comparing classification algorithms through cross-validation, fitting the winning model and evaluating it on the held-out test set.'}
        {' '}This may take several minutes.
      </Alert>
    )
  }

  if (execution.isTrainingSuccessful) {
    return (
      <Alert
        variant="success"
        title="Training completed successfully"
      >
        <div className="space-y-1">
          <p>
            Winning model:{' '}
            <strong>
              {formatModelName(
                execution.run.best_model_name,
              )}
            </strong>
          </p>

          <p>
            Mean cross-validation score:{' '}
            <strong>
              {formatPercentage(
                execution.run.best_cv_score,
              )}
            </strong>
          </p>

          <p>
            The trained model and evaluation
            results have been saved.
          </p>
        </div>
      </Alert>
    )
  }

  if (execution.isTrainingFailed) {
    return (
      <Alert
        variant="danger"
        title="Training failed"
      >
        {execution.run.error_message ||
          'The training run could not be completed.'}
      </Alert>
    )
  }

  if (execution.isConflict) {
    return (
      <Alert
        variant="warning"
        title="Active training conflict"
      >
        {execution.error}
      </Alert>
    )
  }

  if (execution.isUncertain) {
    return (
      <Alert
        variant="warning"
        title="Training execution unconfirmed"
      >
        {execution.error}
      </Alert>
    )
  }

  if (execution.isError) {
    return (
      <Alert
        variant="danger"
        title="Unable to start training"
      >
        {execution.error}
      </Alert>
    )
  }

  return null
}

export function TrainingExecutionPanel({
  configuration,
  execution,
  history,
  onStartTraining,
  onRefreshHistory,
  onAcknowledgeRecovery,
  disabled = false,
}) {
  const training = configuration?.training

  const workload =
    getTrainingWorkload(configuration)

  const {
    isValid,
    strategy,
    optimizationEnabled,
    modelCount,
    foldCount,
    validFoldCount,
    baselineFits,
    additionalTrials,
    plannedFits,
    searchBudgetSeconds,
  } = workload

  const latestHistoryAvailable =
    history.isSuccess &&
    history.isLatestPage

  const historyReady =
    latestHistoryAvailable &&
    !history.hasActiveRun

  const canStartTraining =
    !disabled &&
    isValid &&
    execution.canStartTraining &&
    historyReady

  const canAcknowledgeRecovery =
    !disabled &&
    execution.requiresHistoryCheck &&
    historyReady &&
    !execution.isSubmitting

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Model training
        </CardTitle>

        <CardDescription>
          Compare classification algorithms and
          evaluate the best-performing model using
          your saved experiment configuration.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TrainingStatistic
            label="Training strategy"
          >
            {strategy === 'optimized'
              ? 'Optimized'
              : strategy === 'standard'
                ? 'Standard'
                : '—'}
          </TrainingStatistic>

          <TrainingStatistic
            label="Selected algorithms"
          >
            {formatNumber(modelCount)}
          </TrainingStatistic>

          <TrainingStatistic
            label="Cross-validation"
          >
            {validFoldCount
              ? `${foldCount} folds`
              : '—'}
          </TrainingStatistic>

          <TrainingStatistic
            label="Selection metric"
          >
            {formatMetricName(
              training?.selection_metric,
            )}
          </TrainingStatistic>

          <TrainingStatistic
            label="Maximum planned CV fits"
          >
            {formatNumber(plannedFits)}
          </TrainingStatistic>

          {optimizationEnabled && (
            <>
              <TrainingStatistic
                label="Baseline CV fits"
              >
                {formatNumber(baselineFits)}
              </TrainingStatistic>

              <TrainingStatistic
                label="Additional search trials"
              >
                {formatNumber(additionalTrials)}
              </TrainingStatistic>

              <TrainingStatistic
                label="Nominal search budget"
              >
                {searchBudgetSeconds === null
                  ? '—'
                  : `${formatNumber(searchBudgetSeconds)} seconds`}
              </TrainingStatistic>
            </>
          )}
        </dl>

        <p className="text-xs leading-relaxed text-text-secondary">
          {optimizationEnabled
            ? 'Maximum planned fits include baseline cross-validation and all configured search trials. Actual fits may be fewer because of search timeouts, skipped candidates or failed trials.'
            : 'Planned fits represent the selected algorithms multiplied by the number of cross-validation folds. Actual fits may be fewer if candidates are skipped or fail.'}
          {' '}The winning model is fitted separately.
        </p>

        {!isValid && (
          <Alert
            variant="warning"
            title="Invalid training configuration"
          >
            Review the saved algorithm selection,
            cross-validation settings and optimization
            configuration before starting training.
          </Alert>
        )}

        {optimizationEnabled && isValid && (
          <Alert
            variant="info"
            title="Optimization search budget"
          >
            The search timeout is a soft limit
            for each algorithm. Baseline evaluation,
            ongoing trials, final model fitting and
            holdout evaluation may increase the
            total training duration.
          </Alert>
        )}

        <TrainingFeedback
          execution={execution}
          optimizationEnabled={optimizationEnabled}
        />

        {!execution.isSubmitting &&
          history.isLoading && (
            <Alert
              variant="info"
              title="Checking training history"
            >
              Retrieving persisted training runs
              before enabling another execution.
            </Alert>
          )}

        {!execution.isSubmitting &&
          history.isError && (
            <Alert
              variant="warning"
              title="Training history unavailable"
            >
              Refresh training history before
              starting another run.
            </Alert>
          )}

        {!execution.isSubmitting &&
          latestHistoryAvailable &&
          history.hasActiveRun && (
            <Alert
              variant="warning"
              title="Training run already active"
            >
              This experiment has a pending or
              running training execution. Refresh
              training history to check its status.
            </Alert>
          )}

        {!execution.isSubmitting &&
          history.isSuccess &&
          !history.isLatestPage && (
            <Alert
              variant="info"
              title="Latest history required"
            >
              Return to the latest training records
              before starting another run.
            </Alert>
          )}

        {canAcknowledgeRecovery && (
          <Alert
            variant="warning"
            title="Review training history"
          >
            <div className="space-y-3">
              <p>
                No active run was found on the latest
                history page. Review the saved records
                before deciding whether another
                execution is necessary.
              </p>

              <Button
                variant="secondary"
                size="sm"
                onClick={onAcknowledgeRecovery}
              >
                I have reviewed training history
              </Button>
            </div>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={onStartTraining}
            disabled={!canStartTraining}
            loading={execution.isSubmitting}
            loadingText="Training models..."
            leftIcon={
              <Play className="h-4 w-4" />
            }
          >
            Start training
          </Button>

          <Button
            variant="secondary"
            onClick={onRefreshHistory}
            disabled={
              disabled ||
              execution.isSubmitting ||
              history.isLoading
            }
            leftIcon={
              <RefreshCw className="h-4 w-4" />
            }
          >
            Check latest history
          </Button>
        </div>

        <p className="text-sm leading-relaxed text-text-secondary">
          Training uses the saved experiment
          configuration. Leaving this page may
          interrupt the browser request, but it
          does not cancel server-side training.
        </p>
      </CardContent>
    </Card>
  )
}
