import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  getTrainingRun,
} from '../../../api/trainingRuns'

import {
  getApiErrorMessage,
} from '../../../api/errors'

import {
  useTrainingExecution,
} from '../../../hooks/useTrainingExecution'

import {
  useTrainingRuns,
} from '../../../hooks/useTrainingRuns'

import {
  formatModelName,
  formatPercentage,
  formatMetricName,
} from '../../../lib/formatters'

import {
  getTrainingWorkload,
} from '../../../lib/trainingWorkload'

import {
  ConfirmDialog,
} from '../../common/ConfirmDialog'

import {
  LoadingState,
} from '../../common/LoadingState'

import {
  ErrorState,
} from '../../common/ErrorState'

import { Button } from '../../ui/Button'
import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../ui/Card'

import {
  TrainingExecutionPanel,
} from './TrainingExecutionPanel'

import {
  TrainingRunHistory,
} from './TrainingRunHistory'

import {
  ModelComparison,
} from './ModelComparison'

import {
  OptimizationResults,
} from './OptimizationResults'

import {
  ModelEvaluation,
} from './ModelEvaluation'

import {
  TrainingMetadata,
} from './TrainingMetadata'

import {
  TrainingReproducibility,
} from './TrainingReproducibility'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isMatchingRun(
  run,
  experimentId,
  runId,
) {
  return (
    typeof run?.id === 'string' &&
    run.id.toLowerCase() ===
      runId.toLowerCase() &&
    typeof run.experiment_id === 'string' &&
    run.experiment_id.toLowerCase() ===
      experimentId.toLowerCase()
  )
}

function SelectedTrainingResult({
  result,
  onClose,
  onRetry,
}) {
  if (!result) {
    return null
  }

  const {
    status,
    run,
    error,
  } = result

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <CardTitle>
              Training results
            </CardTitle>

            <CardDescription>
              Inspect the selected training
              execution and its saved outcome.
            </CardDescription>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
          >
            Close results
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {status === 'loading' && (
          <LoadingState
            title="Loading training results..."
            description="Retrieving the saved training execution."
          />
        )}

        {status === 'error' && (
          <ErrorState
            title="Unable to load training results"
            description={error}
            onRetry={onRetry}
          />
        )}

        {status === 'success' && run && (
          <>
            <p className="break-all font-mono text-xs text-text-secondary">
              Run ID: {run.id}
            </p>

            {run.status === 'succeeded' && (
              <>
                <Badge variant="success" dot>
                  Succeeded
                </Badge>

                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <dt className="text-xs text-text-secondary">
                      Winning model
                    </dt>

                    <dd className="text-sm font-semibold text-text-primary">
                      {formatModelName(
                        run.best_model_name,
                      )}
                    </dd>
                  </div>

                  <div className="space-y-1">
                    <dt className="text-xs text-text-secondary">
                      Selection metric
                    </dt>

                    <dd className="text-sm font-semibold text-text-primary">
                      {formatMetricName(
                        run.configuration_snapshot
                          ?.training
                          ?.selection_metric,
                      )}
                    </dd>
                  </div>

                  <div className="space-y-1">
                    <dt className="text-xs text-text-secondary">
                      Mean CV score
                    </dt>

                    <dd className="text-sm font-semibold text-text-primary">
                      {formatPercentage(
                        run.best_cv_score,
                      )}
                    </dd>
                  </div>
                </dl>
              </>
            )}

            {run.status === 'failed' && (
              <Alert
                variant="danger"
                title="Training failed"
              >
                {run.error_message ||
                  'The training execution failed.'}
              </Alert>
            )}

            {run.status !== 'succeeded' &&
              run.status !== 'failed' && (
                <Alert
                  variant="info"
                  title="Training not completed"
                >
                  This training execution has
                  not reached a terminal state.
                </Alert>
              )}

            {run.selection_result && (
              <div className="border-t border-border pt-6">
                <ModelComparison
                  selection={run.selection_result}
                />
              </div>
            )}

            {run.selection_result && (
              <OptimizationResults
                key={run.id}
                selection={run.selection_result}
              />
            )}

            {run.status === 'succeeded' &&
              run.evaluation_result && (
                <div className="border-t border-border pt-6">
                  <ModelEvaluation
                    evaluation={run.evaluation_result}
                  />
                </div>
              )}

            {run.status === 'succeeded' &&
              run.training_metadata && (
                <div className="border-t border-border pt-6">
                  <TrainingMetadata
                    metadata={run.training_metadata}
                    modelName={run.best_model_name}
                  />
                </div>
              )}

            {run.configuration_snapshot && (
              <div className="border-t border-border pt-6">
                <TrainingReproducibility
                  key={run.id}
                  run={run}
                />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Coordinate training execution, persisted history
 * and selected training results for one experiment.
 *
 * Mount this component with key={experiment.id}.
 */
export function ExperimentTrainingWorkspace({
  experiment,
  disabled = false,
}) {
  const experimentId = experiment.id

  const execution =
    useTrainingExecution(experimentId)

  const history =
    useTrainingRuns(experimentId)

  const [confirmationOpen, setConfirmationOpen] =
    useState(false)

  const [selectedResult, setSelectedResult] =
    useState(null)

  const resultControllerRef = useRef(null)

  const trainingLockRef = useRef(false)

  const mountedRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false

      resultControllerRef.current?.abort()
      resultControllerRef.current = null
    }
  }, [])

  const latestHistoryReady =
    history.isSuccess &&
    history.isLatestPage &&
    !history.hasActiveRun

  const workload =
    getTrainingWorkload(
      experiment.configuration,
    )

  const configurationReady =
    workload.isValid

  const canStartTraining =
    !disabled &&
    configurationReady &&
    latestHistoryReady &&
    execution.canStartTraining

  function openTrainingConfirmation() {
    if (
      !canStartTraining ||
      trainingLockRef.current
    ) {
      return
    }

    setConfirmationOpen(true)
  }

  function closeTrainingConfirmation() {
    if (trainingLockRef.current) {
      return
    }

    setConfirmationOpen(false)
  }

  function closeResults() {
    resultControllerRef.current?.abort()
    resultControllerRef.current = null

    setSelectedResult(null)
  }

  async function confirmTraining() {
    if (
      !confirmationOpen ||
      !canStartTraining ||
      trainingLockRef.current
    ) {
      return
    }

    trainingLockRef.current = true

    setConfirmationOpen(false)

    closeResults()

    try {
      const run =
        await execution.startTraining({
          searchBudgetSeconds:
            workload.searchBudgetSeconds,
        })

      if (!mountedRef.current) {
        return
      }

      history.reload({
        resetPage: true,
      })

      if (run) {
        setSelectedResult({
          runId: run.id,
          status: 'success',
          run,
          error: null,
        })
      }
    } finally {
      trainingLockRef.current = false
    }
  }

  function refreshLatestHistory() {
    if (
      disabled ||
      trainingLockRef.current ||
      execution.isSubmitting ||
      history.isLoading
    ) {
      return
    }

    history.reload({
      resetPage: true,
    })
  }

  function acknowledgeRecovery() {
    if (
      disabled ||
      trainingLockRef.current ||
      execution.isSubmitting ||
      !execution.requiresHistoryCheck ||
      !latestHistoryReady
    ) {
      return
    }

    execution.acknowledgeRecovery()
  }

  async function viewRun(runId) {
    if (
      disabled ||
      trainingLockRef.current ||
      execution.isSubmitting ||
      typeof runId !== 'string' ||
      !UUID_PATTERN.test(runId)
    ) {
      return
    }

    resultControllerRef.current?.abort()

    const controller =
      new AbortController()

    resultControllerRef.current = controller

    setSelectedResult({
      runId,
      status: 'loading',
      run: null,
      error: null,
    })

    try {
      const run = await getTrainingRun(
        experimentId,
        runId,
        {
          signal: controller.signal,
        },
      )

      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return
      }

      if (
        !isMatchingRun(
          run,
          experimentId,
          runId,
        )
      ) {
        setSelectedResult({
          runId,
          status: 'error',
          run: null,
          error:
            'The server returned an unexpected training result.',
        })

        return
      }

      setSelectedResult({
        runId,
        status: 'success',
        run,
        error: null,
      })
    } catch (requestError) {
      if (
        !mountedRef.current ||
        controller.signal.aborted
      ) {
        return
      }

      setSelectedResult({
        runId,
        status: 'error',
        run: null,
        error: getApiErrorMessage(
          requestError,
          'Unable to retrieve training results.',
        ),
      })
    } finally {
      if (
        resultControllerRef.current === controller
      ) {
        resultControllerRef.current = null
      }
    }
  }

  function retrySelectedResult() {
    if (selectedResult?.runId) {
      viewRun(selectedResult.runId)
    }
  }

  return (
    <section
      aria-label="Experiment training workspace"
      className="min-w-0 space-y-6"
    >
      <TrainingExecutionPanel
        configuration={experiment.configuration}
        execution={execution}
        history={history}
        onStartTraining={
          openTrainingConfirmation
        }
        onRefreshHistory={
          refreshLatestHistory
        }
        onAcknowledgeRecovery={
          acknowledgeRecovery
        }
        disabled={disabled}
      />

      <SelectedTrainingResult
        result={selectedResult}
        onClose={closeResults}
        onRetry={retrySelectedResult}
      />

      <TrainingRunHistory
        history={history}
        onViewRun={viewRun}
        disabled={
          disabled ||
          execution.isSubmitting
        }
      />

      <ConfirmDialog
        open={confirmationOpen}
        onClose={closeTrainingConfirmation}
        onConfirm={confirmTraining}
        title="Start model training?"
        description={
          workload.optimizationEnabled
            ? 'Training will evaluate the configured baselines and search additional hyperparameter configurations using cross-validation. The winning model will be fitted and evaluated on the held-out test set. Optimization may take longer than standard training. A successful execution will also register the trained model.'
            : 'Training will use the saved experiment configuration to compare the selected algorithms, fit the winning model and evaluate it on the held-out test set. A successful execution will also register the trained model.'
        }
        confirmLabel="Start training"
        cancelLabel="Cancel"
      />
    </section>
  )
}