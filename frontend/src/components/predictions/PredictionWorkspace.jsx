
import { useState } from 'react'

import {
  FileSpreadsheet,
  SlidersHorizontal,
} from 'lucide-react'

import { Badge } from '../ui/Badge'
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  LoadingState,
} from '../common/LoadingState'

import {
  ErrorState,
} from '../common/ErrorState'

import {
  useModelInputSchema,
} from '../../hooks/useModelInputSchema'

import {
  usePredictionExecution,
} from '../../hooks/usePredictionExecution'

import {
  formatModelName,
  formatNumber,
} from '../../lib/formatters'

import {
  SinglePredictionForm,
} from './SinglePredictionForm'

import {
  SinglePredictionResult,
} from './SinglePredictionResult'

import {
  BatchPredictionForm,
} from './BatchPredictionForm'

import {
  BatchPredictionResults,
} from './BatchPredictionResults'


export function PredictionWorkspace({
  modelId,
}) {
  const [mode, setMode] =
    useState('single')

  const [
    submittedBatchRecords,
    setSubmittedBatchRecords,
  ] = useState(null)

  const {
    schema,
    error: schemaError,
    reload,
    isLoading,
    isError,
  } = useModelInputSchema(modelId)

  const execution =
    usePredictionExecution(modelId)

  function handleReset() {
    if (!execution.reset()) {
      return
    }

    setSubmittedBatchRecords(null)
  }

  function handleCancel() {
    if (execution.cancel()) {
      setSubmittedBatchRecords(null)
    }
  }

  function handleModeChange(nextMode) {
    if (
      execution.isSubmitting ||
      nextMode === mode
    ) {
      return
    }

    if (!execution.reset()) {
      return
    }

    setSubmittedBatchRecords(null)
    setMode(nextMode)
  }

  function handleBatchPrediction(records) {
    if (execution.isSubmitting) {
      return
    }

    setSubmittedBatchRecords(records)

    return execution.executeBatchPrediction(
      records,
    )
  }

  if (isLoading) {
    return (
      <Card>
        <LoadingState
          title="Loading model input requirements..."
          description="Retrieving the feature schema of the selected trained pipeline."
        />
      </Card>
    )
  }

  if (isError) {
    return (
      <Card>
        <ErrorState
          title="Unable to load model input requirements"
          description={schemaError}
          onRetry={reload}
        />
      </Card>
    )
  }

  if (!schema) {
    return null
  }

  return (
    <div className="min-w-0 space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>
                {formatModelName(
                  schema.model_name,
                )}{' '}
                v{schema.version}
              </CardTitle>

              <CardDescription>
                Registered classification model
              </CardDescription>
            </div>

            <Badge variant="primary">
              Ready for inference
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border p-4">
              <p className="text-sm text-text-secondary">
                Input features
              </p>

              <p className="mt-1 text-xl font-semibold">
                {formatNumber(
                  schema.features.length,
                )}
              </p>
            </div>

            <div className="rounded-xl border border-border p-4">
              <p className="text-sm text-text-secondary">
                Classes
              </p>

              <p className="mt-1 text-xl font-semibold">
                {formatNumber(
                  schema.class_labels.length,
                )}
              </p>
            </div>

            <div className="min-w-0 rounded-xl border border-border p-4">
              <p className="text-sm text-text-secondary">
                Target column
              </p>

              <p className="mt-1 break-words text-xl font-semibold">
                {schema.target_column}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-text-primary">
              Possible output classes
            </p>

            <div className="flex flex-wrap gap-2">
              {schema.class_labels.map(
                (label, index) => (
                  <Badge
                    key={index}
                    variant="neutral"
                  >
                    {JSON.stringify(label)}
                  </Badge>
                ),
              )}
            </div>
          </div>

          <p className="text-sm text-text-secondary">
            Probability estimates:{' '}
            {schema.supports_probabilities
              ? 'Supported'
              : 'Not supported'}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            Prediction mode
          </CardTitle>

          <CardDescription>
            Generate a prediction for one
            record or process multiple
            records from a CSV file.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div
            role="group"
            aria-label="Prediction mode"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            <Button
              variant={
                mode === 'single'
                  ? 'primary'
                  : 'secondary'
              }
              aria-pressed={
                mode === 'single'
              }
              disabled={
                execution.isSubmitting
              }
              onClick={() =>
                handleModeChange('single')
              }
              leftIcon={
                <SlidersHorizontal className="h-4 w-4" />
              }
            >
              Single prediction
            </Button>

            <Button
              variant={
                mode === 'batch'
                  ? 'primary'
                  : 'secondary'
              }
              aria-pressed={
                mode === 'batch'
              }
              disabled={
                execution.isSubmitting
              }
              onClick={() =>
                handleModeChange('batch')
              }
              leftIcon={
                <FileSpreadsheet className="h-4 w-4" />
              }
            >
              Batch prediction
            </Button>
          </div>
        </CardContent>
      </Card>

      {mode === 'single' ? (
        <SinglePredictionForm
          schema={schema}
          onPredict={
            execution.executeSinglePrediction
          }
          onCancel={handleCancel}
          onReset={handleReset}
          isSubmitting={
            execution.isSubmitting
          }
        />
      ) : (
        <BatchPredictionForm
          schema={schema}
          onPredict={
            handleBatchPrediction
          }
          onCancel={handleCancel}
          onReset={handleReset}
          isSubmitting={
            execution.isSubmitting
          }
        />
      )}

      {execution.isError && (
        <Alert
          variant="danger"
          title="Prediction failed"
        >
          {execution.error}
        </Alert>
      )}

      {mode === 'single' &&
        execution.isSuccess &&
        execution.mode === 'single' &&
        execution.result && (
          <SinglePredictionResult
            response={execution.result}
          />
        )}

      {mode === 'batch' &&
        execution.isSuccess &&
        execution.mode === 'batch' &&
        execution.result &&
        submittedBatchRecords && (
          <BatchPredictionResults
            schema={schema}
            records={submittedBatchRecords}
            response={execution.result}
          />
        )}
    </div>
  )
}
