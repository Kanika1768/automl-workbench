
import {
  ArrowLeft,
  FlaskConical,
  Pencil,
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

import {
  PageHeader,
} from '../components/common/PageHeader'

import {
  LoadingState,
} from '../components/common/LoadingState'

import {
  ErrorState,
} from '../components/common/ErrorState'

import {
  ExperimentConfigurationSummary,
} from '../components/experiments/ExperimentConfigurationSummary'

import {
  ExperimentTrainingWorkspace,
} from '../components/experiments/training/ExperimentTrainingWorkspace'

import {
  useExperiment,
} from '../hooks/useExperiment'

import {
  useDataset,
} from '../hooks/useDataset'

import {
  formatDate,
} from '../lib/formatters'


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


function isValidExperimentId(value) {
  return (
    typeof value === 'string' &&
    UUID_PATTERN.test(value)
  )
}


// ============================================================
// Experiment metadata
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


function ExperimentMetadata({
  experiment,
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
            >
              <FlaskConical className="h-5 w-5" />
            </div>

            <div className="min-w-0 space-y-1">
              <CardTitle>
                Experiment information
              </CardTitle>

              <CardDescription>
                Saved experiment metadata and associated
                dataset reference.
              </CardDescription>
            </div>
          </div>

          <Badge variant="primary">
            Classification
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          <MetadataField label="Created">
            {formatDate(
              experiment.created_at,
            )}
          </MetadataField>

          <MetadataField label="Last updated">
            {formatDate(
              experiment.updated_at,
            )}
          </MetadataField>

          <MetadataField label="Dataset ID">
            <span className="break-all font-mono text-xs">
              {experiment.dataset_id ?? '—'}
            </span>
          </MetadataField>
        </dl>
      </CardContent>
    </Card>
  )
}


// ============================================================
// Independent dataset metadata status
// ============================================================

function DatasetMetadataStatus({
  isLoading,
  isError,
  error,
  onRetry,
}) {
  if (isLoading) {
    return (
      <Alert
        variant="info"
        title="Loading dataset metadata"
      >
        Retrieving the associated dataset.
        The saved experiment configuration
        remains available below.
      </Alert>
    )
  }

  if (isError) {
    return (
      <Alert
        variant="warning"
        title="Dataset metadata unavailable"
      >
        <div className="space-y-3">
          <p>
            {error}
          </p>

          <p>
            You can still inspect the saved
            experiment configuration, but
            dataset-dependent information
            may be unavailable.
          </p>

          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={
              <RefreshCw className="h-4 w-4" />
            }
          >
            Retry dataset metadata
          </Button>
        </div>
      </Alert>
    )
  }

  return null
}


// ============================================================
// Experiment details page
// ============================================================

export function ExperimentDetailsPage() {
  const navigate = useNavigate()

  const { experimentId } = useParams()

  const validExperimentId =
    isValidExperimentId(experimentId)


  // Retrieve the experiment only when the
  // route contains a valid identifier.

  const {
    experiment,
    error: experimentError,
    reload: reloadExperiment,
    isLoading: experimentLoading,
    isSuccess: experimentSuccess,
    isError: experimentFailed,
  } = useExperiment(
    validExperimentId
      ? experimentId
      : null,
  )


  // Retrieve dataset metadata only after
  // the experiment has loaded successfully.

  const datasetId = experimentSuccess
    ? experiment?.dataset_id
    : null

  const {
    dataset,
    error: datasetError,
    reload: reloadDataset,
    isLoading: datasetLoading,
    isError: datasetFailed,
  } = useDataset(datasetId)


  function goBack() {
    navigate('/experiments')
  }


  function editConfiguration() {
    if (
      !validExperimentId ||
      !experimentSuccess ||
      !experiment
    ) {
      return
    }

    navigate(
      `/experiments/${experimentId}/edit`,
    )
  }


  function refreshExperiment() {
    if (
      !validExperimentId ||
      experimentLoading
    ) {
      return
    }

    reloadExperiment()
  }


  const pageTitle =
    experimentSuccess && experiment
      ? experiment.name
      : 'Experiment details'

  const pageDescription =
    experimentSuccess && experiment
      ? experiment.description?.trim() ||
        'No description provided.'
      : 'Inspect a saved machine learning experiment.'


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
          Back to experiments
        </Button>
      </div>

      <PageHeader
        title={pageTitle}
        description={pageDescription}
        actions={
          validExperimentId && (
            <>
              <Button
                variant="secondary"
                onClick={refreshExperiment}
                disabled={experimentLoading}
                leftIcon={
                  <RefreshCw className="h-4 w-4" />
                }
              >
                Refresh
              </Button>

              {experimentSuccess &&
                experiment && (
                  <Button
                    onClick={editConfiguration}
                    leftIcon={
                      <Pencil className="h-4 w-4" />
                    }
                  >
                    Edit configuration
                  </Button>
                )}
            </>
          )
        }
      />


      {!validExperimentId && (
        <Card>
          <CardContent className="pt-6">
            <ErrorState
              title="Invalid experiment identifier"
              description="The experiment identifier in this URL is invalid. Return to the experiment collection and select a saved experiment."
            />
          </CardContent>
        </Card>
      )}


      {validExperimentId &&
        experimentLoading && (
          <Card>
            <CardContent className="pt-6">
              <LoadingState
                title="Loading experiment..."
                description="Retrieving the saved machine learning configuration."
              />
            </CardContent>
          </Card>
        )}


      {validExperimentId &&
        experimentFailed && (
          <Card>
            <CardContent className="pt-6">
              <ErrorState
                title="Unable to load experiment"
                description={experimentError}
                onRetry={refreshExperiment}
              />
            </CardContent>
          </Card>
        )}


      {validExperimentId &&
        experimentSuccess &&
        experiment && (
          <>
            <ExperimentMetadata
              experiment={experiment}
            />

            <DatasetMetadataStatus
              isLoading={datasetLoading}
              isError={datasetFailed}
              error={datasetError}
              onRetry={reloadDataset}
            />

            <ExperimentTrainingWorkspace
              key={experiment.id}
              experiment={experiment}
            />

            <div className="space-y-2">
              <h2 className="text-lg font-semibold tracking-tight text-text-primary">
                Saved configuration
              </h2>

              <p className="text-sm text-text-secondary">
                Review the configured data preparation,
                classification algorithms and evaluation
                strategy.
              </p>
            </div>

            <ExperimentConfigurationSummary
              configuration={
                experiment.configuration
              }
              dataset={dataset}
            />
          </>
        )}
    </div>
  )
}
