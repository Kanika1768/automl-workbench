import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  ArrowLeft,
  Boxes,
  Download,
  FlaskConical,
  RefreshCw,
} from 'lucide-react'

import {
  useNavigate,
  useParams,
} from 'react-router-dom'

import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { Alert } from '../components/ui/Alert'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../components/ui/Card'

import { PageHeader } from '../components/common/PageHeader'
import { LoadingState } from '../components/common/LoadingState'
import { ErrorState } from '../components/common/ErrorState'

import {
  ModelEvaluation,
} from '../components/experiments/training/ModelEvaluation'

import {
  TrainingMetadata,
} from '../components/experiments/training/TrainingMetadata'

import {
  TrainingReproducibility,
} from '../components/experiments/training/TrainingReproducibility'

import {
  useRegisteredModel,
} from '../hooks/useRegisteredModel'

import {
  downloadRegisteredModel,
} from '../api/registeredModels'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import {
  formatDate,
  formatFileSize,
  formatMetricName,
  formatModelName,
  formatNumber,
  formatPercentage,
} from '../lib/formatters'

import {
  getModelDownloadFilename,
  saveModelArtifact,
} from '../lib/modelDownload'


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


function isValidModelId(value) {
  return (
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  )
}


// ============================================================
// Registered model metadata field
// ============================================================

function MetadataField({
  label,
  children,
}) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="text-xs font-medium text-text-secondary">
        {label}
      </dt>

      <dd className="break-words text-sm font-medium text-text-primary">
        {children}
      </dd>
    </div>
  )
}


// ============================================================
// Registered model summary metrics
// ============================================================

function ModelSummary({
  model,
}) {
  const metrics = [
    {
      label: 'Best CV score',
      value: formatPercentage(
        model.best_cv_score,
      ),
      description: formatMetricName(
        model.selection_metric,
      ),
    },
    {
      label: 'Test accuracy',
      value: formatPercentage(
        model.evaluation_result.metrics.accuracy,
      ),
      description: 'Held-out test dataset',
    },
    {
      label: 'Artifact size',
      value: formatFileSize(
        model.artifact_size_bytes,
      ),
      description: 'Fitted pipeline',
    },
    {
      label: 'Target classes',
      value: formatNumber(
        model.class_labels.length,
      ),
      description: 'Classification labels',
    },
  ]

  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((metric) => (
        <Card key={metric.label}>
          <CardContent className="space-y-2 p-5">
            <dt className="text-sm font-medium text-text-secondary">
              {metric.label}
            </dt>

            <dd className="text-2xl font-semibold tracking-tight tabular-nums text-primary">
              {metric.value}
            </dd>

            <p className="text-xs text-text-secondary">
              {metric.description}
            </p>
          </CardContent>
        </Card>
      ))}
    </dl>
  )
}


// ============================================================
// Registry information and model provenance
// ============================================================

function RegisteredModelMetadata({
  model,
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">

          <div className="flex min-w-0 items-start gap-3">

            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Boxes
                aria-hidden="true"
                className="h-5 w-5"
              />
            </div>

            <div className="min-w-0 space-y-1">
              <CardTitle>
                Registered model information
              </CardTitle>

              <CardDescription>
                Versioned pipeline artifact and
                associated training provenance.
              </CardDescription>
            </div>

          </div>

          <Badge variant="primary">
            Version {formatNumber(model.version)}
          </Badge>

        </div>
      </CardHeader>

      <CardContent className="space-y-6">

        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">

          <MetadataField label="Algorithm">
            {formatModelName(model.model_name)}
          </MetadataField>

          <MetadataField label="Selection metric">
            {formatMetricName(model.selection_metric)}
          </MetadataField>

          <MetadataField label="Registered on">
            {formatDate(model.created_at)}
          </MetadataField>

          <MetadataField label="Serialization format">
            <span className="uppercase">
              {model.serialization_format}
            </span>
          </MetadataField>

          <MetadataField label="Artifact size">
            {formatFileSize(model.artifact_size_bytes)}
          </MetadataField>

          <MetadataField label="Model version">
            v{formatNumber(model.version)}
          </MetadataField>

          <MetadataField label="Registered model ID">
            <span className="break-all font-mono text-xs">
              {model.id}
            </span>
          </MetadataField>

          <MetadataField label="Experiment ID">
            <span className="break-all font-mono text-xs">
              {model.experiment_id}
            </span>
          </MetadataField>

          <MetadataField label="Training run ID">
            <span className="break-all font-mono text-xs">
              {model.training_run_id}
            </span>
          </MetadataField>

        </dl>


        <section
          aria-label="Target class labels"
          className="space-y-3 border-t border-border pt-5"
        >
          <h3 className="text-sm font-semibold text-text-primary">
            Target class labels
          </h3>

          <ul className="flex flex-wrap gap-2">
            {model.class_labels.map((label) => (
              <li
                key={`${typeof label}:${String(label)}`}
                className="min-w-0 max-w-full"
              >
                <Badge
                  variant="outline"
                  className="max-w-full break-all"
                >
                  {JSON.stringify(label)}
                </Badge>
              </li>
            ))}
          </ul>
        </section>


        <section
          aria-label="Artifact fingerprint"
          className="space-y-3 border-t border-border pt-5"
        >
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-text-primary">
              Artifact fingerprint
            </h3>

            <p className="text-xs leading-relaxed text-text-secondary">
              SHA-256 checksum recorded for the
              serialized fitted pipeline.
            </p>
          </div>

          <div className="rounded-md border border-border bg-surface-secondary p-3">
            <code className="select-all break-all text-xs leading-relaxed text-text-primary">
              {model.artifact_checksum}
            </code>
          </div>

          <p className="text-xs leading-relaxed text-text-secondary">
            The backend verifies the stored artifact
            before allowing it to be downloaded.
          </p>
        </section>

      </CardContent>
    </Card>
  )
}


// ============================================================
// Registered model details workspace
// ============================================================

function ModelDetailsWorkspace({
  modelId,
}) {
  const navigate = useNavigate()

  const {
    model,
    error,
    reload,
    isLoading,
    isSuccess,
    isError,
  } = useRegisteredModel(modelId)


  const [downloading, setDownloading] =
    useState(false)

  const [notification, setNotification] =
    useState(null)

  const downloadControllerRef = useRef(null)


  useEffect(() => {
    return () => {
      downloadControllerRef.current?.abort()
    }
  }, [])


  function goBack() {
    navigate('/models')
  }


  function openExperiment() {
    if (!model) {
      return
    }

    navigate(
      `/experiments/${model.experiment_id}`,
    )
  }


  function refreshModel() {
    if (downloadControllerRef.current) {
      return
    }

    setNotification(null)

    reload()
  }


  // ==========================================================
  // Download the registered fitted pipeline.
  // ==========================================================

  async function handleDownload() {
    if (
      !model ||
      downloadControllerRef.current
    ) {
      return
    }

    const controller = new AbortController()

    downloadControllerRef.current = controller

    setDownloading(true)
    setNotification(null)

    try {
      const {
        blob,
        contentDisposition,
      } = await downloadRegisteredModel(
        model.id,
        {
          signal: controller.signal,
        },
      )

      if (controller.signal.aborted) {
        return
      }

      const filename = getModelDownloadFilename(
        contentDisposition,
        model.id,
      )

      saveModelArtifact(blob, filename)

      setNotification({
        variant: 'success',
        message:
          `Download started for ${formatModelName(model.model_name)} v${model.version}.`,
      })
    } catch (requestError) {
      if (controller.signal.aborted) {
        return
      }

      const status =
        getApiErrorStatus(requestError)

      if (status === 404) {
        setNotification({
          variant: 'warning',
          message:
            'This registered model is no longer available.',
        })

        reload()
      } else if (status === 503) {
        setNotification({
          variant: 'warning',
          message:
            'The model artifact is currently unavailable or could not be verified.',
        })
      } else {
        setNotification({
          variant: 'danger',
          message: getApiErrorMessage(
            requestError,
            'Unable to download the model artifact.',
          ),
        })
      }
    } finally {
      if (
        downloadControllerRef.current === controller
      ) {
        downloadControllerRef.current = null

        if (!controller.signal.aborted) {
          setDownloading(false)
        }
      }
    }
  }


  const pageTitle =
    isSuccess && model
      ? formatModelName(model.model_name)
      : 'Model details'

  const pageDescription =
    isSuccess && model
      ? `Registered model · Version ${model.version}`
      : 'Inspect a registered machine learning pipeline.'


  return (
    <div className="min-w-0 space-y-6">

      <div>
        <Button
          variant="ghost"
          size="sm"
          onClick={goBack}
          leftIcon={
            <ArrowLeft className="h-4 w-4" />
          }
        >
          Back to Model Registry
        </Button>
      </div>


      <PageHeader
        title={pageTitle}
        description={pageDescription}
        actions={
          <>
            <Button
              variant="secondary"
              disabled={isLoading || downloading}
              onClick={refreshModel}
              leftIcon={
                <RefreshCw className="h-4 w-4" />
              }
            >
              Refresh
            </Button>

            {isSuccess && model && (
              <>
                <Button
                  variant="secondary"
                  disabled={downloading}
                  onClick={openExperiment}
                  leftIcon={
                    <FlaskConical className="h-4 w-4" />
                  }
                >
                  View experiment
                </Button>

                <Button
                  loading={downloading}
                  loadingText="Downloading..."
                  onClick={handleDownload}
                  leftIcon={
                    <Download className="h-4 w-4" />
                  }
                >
                  Download model
                </Button>
              </>
            )}
          </>
        }
      />


      {notification && (
        <Alert variant={notification.variant}>
          {notification.message}
        </Alert>
      )}


      {isLoading && (
        <Card>
          <CardContent className="pt-6">
            <LoadingState
              title="Loading registered model..."
              description="Retrieving the saved pipeline metadata and evaluation results."
            />
          </CardContent>
        </Card>
      )}


      {isError && (
        <Card>
          <CardContent className="pt-6">
            <ErrorState
              title="Unable to load registered model"
              description={error}
              onRetry={refreshModel}
            />
          </CardContent>
        </Card>
      )}


      {isSuccess && model && (
        <>
          <Alert
            variant="info"
            title="Using exported model artifacts"
          >
            The downloaded Joblib artifact contains
            the fitted preprocessing and classification
            pipeline. External inference requires
            compatible Python dependencies and access
            to the AutoML Workbench preprocessing
            modules. Refer to the recorded runtime
            versions for compatibility. Only deserialize
            Joblib artifacts from trusted sources.
          </Alert>

          <ModelSummary
            model={model}
          />

          <RegisteredModelMetadata
            model={model}
          />

          <Card>
            <CardContent className="min-w-0 pt-6">
              <ModelEvaluation
                evaluation={model.evaluation_result}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="min-w-0 pt-6">
              <TrainingMetadata
                metadata={model.training_metadata}
                modelName={model.model_name}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="min-w-0 pt-6">
              <TrainingReproducibility
                run={model}
              />
            </CardContent>
          </Card>
        </>
      )}

    </div>
  )
}


// ============================================================
// Model details route entry point
// ============================================================

export function ModelDetailsPage() {
  const navigate = useNavigate()

  const { modelId } = useParams()


  if (!isValidModelId(modelId)) {
    return (
      <div className="min-w-0 space-y-6">

        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/models')}
          leftIcon={
            <ArrowLeft className="h-4 w-4" />
          }
        >
          Back to Model Registry
        </Button>

        <PageHeader
          title="Model details"
          description="Inspect a registered machine learning pipeline."
        />

        <Card>
          <CardContent className="pt-6">
            <ErrorState
              title="Invalid model identifier"
              description="The model identifier in this URL is invalid. Return to the Model Registry and select a registered model."
            />
          </CardContent>
        </Card>

      </div>
    )
  }


  return (
    <ModelDetailsWorkspace
      key={modelId}
      modelId={modelId}
    />
  )
}