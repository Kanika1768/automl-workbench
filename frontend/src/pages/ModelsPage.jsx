import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Boxes,
  RefreshCw,
} from 'lucide-react'

import { useNavigate } from 'react-router-dom'

import { Button } from '../components/ui/Button'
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
import { EmptyState } from '../components/common/EmptyState'
import { ErrorState } from '../components/common/ErrorState'
import { ConfirmDialog } from '../components/common/ConfirmDialog'

import {
  RegisteredModelsTable,
} from '../components/models/RegisteredModelsTable'

import {
  RegisteredModelsPagination,
} from '../components/models/RegisteredModelsPagination'

import {
  useRegisteredModels,
} from '../hooks/useRegisteredModels'

import {
  deleteRegisteredModel,
  downloadRegisteredModel,
} from '../api/registeredModels'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  formatModelName,
  formatNumber,
} from '../lib/formatters'

import {
  getModelDownloadFilename,
  saveModelArtifact,
} from '../lib/modelDownload'


export function ModelsPage() {
  const navigate = useNavigate()

  const {
    models,
    total,
    page,
    pageSize,
    totalPages,
    error,
    reload,
    goToPage,
    isLoading,
    isSuccess,
    isError,
  } = useRegisteredModels()


  const [
    selectedForDeletion,
    setSelectedForDeletion,
  ] = useState(null)

  const [deleting, setDeleting] =
    useState(false)

  const [deleteError, setDeleteError] =
    useState(null)

  const [
    downloadingModelId,
    setDownloadingModelId,
  ] = useState(null)

  const [notification, setNotification] =
    useState(null)


  const operationControllerRef = useRef(null)

  const operationBusyRef = useRef(false)


  const busy =
    deleting || downloadingModelId !== null


  useEffect(() => {
    return () => {
      operationControllerRef.current?.abort()
    }
  }, [])


  // ==========================================================
  // Navigation and registry refresh.
  // ==========================================================

  function openModel(model) {
    if (operationBusyRef.current) {
      return
    }

    navigate(`/models/${model.id}`)
  }


  function openExperiments() {
    if (operationBusyRef.current) {
      return
    }

    navigate('/experiments')
  }


  function refreshModels() {
    if (operationBusyRef.current) {
      return
    }

    setNotification(null)

    reload()
  }


  function changePage(nextPage) {
    if (operationBusyRef.current) {
      return
    }

    goToPage(nextPage)
  }


  // ==========================================================
  // Download registered model artifacts.
  // ==========================================================

  async function handleDownload(model) {
    if (operationBusyRef.current) {
      return
    }

    const controller = new AbortController()

    operationControllerRef.current = controller
    operationBusyRef.current = true

    setDownloadingModelId(model.id)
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
        operationControllerRef.current === controller
      ) {
        operationControllerRef.current = null
        operationBusyRef.current = false

        if (!controller.signal.aborted) {
          setDownloadingModelId(null)
        }
      }
    }
  }


  // ==========================================================
  // Registered model deletion.
  // ==========================================================

  function openDeleteDialog(model) {
    if (operationBusyRef.current) {
      return
    }

    setNotification(null)
    setDeleteError(null)
    setSelectedForDeletion(model)
  }


  function closeDeleteDialog() {
    if (operationBusyRef.current) {
      return
    }

    setSelectedForDeletion(null)
    setDeleteError(null)
  }


  async function handleDelete() {
    if (
      !selectedForDeletion ||
      operationBusyRef.current
    ) {
      return
    }

    const model = selectedForDeletion

    const controller = new AbortController()

    operationControllerRef.current = controller
    operationBusyRef.current = true

    setDeleting(true)
    setDeleteError(null)

    try {
      await deleteRegisteredModel(
        model.id,
        {
          signal: controller.signal,
        },
      )

      if (controller.signal.aborted) {
        return
      }

      setSelectedForDeletion(null)

      setNotification({
        variant: 'success',
        message:
          `${formatModelName(model.model_name)} v${model.version} deleted successfully.`,
      })

      reload()
    } catch (requestError) {
      if (controller.signal.aborted) {
        return
      }

      if (
        requestError instanceof RequestRetryRequiredError
      ) {
        setDeleteError(
          getApiErrorMessage(requestError),
        )

        return
      }

      const status =
        getApiErrorStatus(requestError)

      if (status === 404) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message:
            'This registered model is no longer available.',
        })

        reload()
      } else if (!status || status >= 500) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message:
            `${getApiErrorMessage(requestError)} Deletion could not be confirmed. Check the refreshed model registry before trying again.`,
        })

        reload()
      } else {
        setDeleteError(
          getApiErrorMessage(
            requestError,
            'Unable to delete the registered model.',
          ),
        )
      }
    } finally {
      if (
        operationControllerRef.current === controller
      ) {
        operationControllerRef.current = null
        operationBusyRef.current = false

        if (!controller.signal.aborted) {
          setDeleting(false)
        }
      }
    }
  }


  // ==========================================================
  // Model Registry workspace.
  // ==========================================================

  return (
    <div className="min-w-0 space-y-6">

      <PageHeader
        title="Model Registry"
        description="Manage registered models, versions and trained pipeline artifacts."
      />


      {notification && (
        <Alert variant={notification.variant}>
          {notification.message}
        </Alert>
      )}


      {isSuccess && (
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center gap-4">

              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Boxes
                  aria-hidden="true"
                  className="h-6 w-6"
                />
              </div>

              <div>
                <p className="text-sm text-text-secondary">
                  Total registered models
                </p>

                <p className="mt-1 text-2xl font-semibold">
                  {formatNumber(total)}
                </p>
              </div>

            </div>
          </CardContent>
        </Card>
      )}


      <Card className="min-w-0">

        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">

            <div>
              <CardTitle>
                Registered models
              </CardTitle>

              <CardDescription>
                Explore trained pipelines, model versions
                and reproducible machine learning artifacts.
              </CardDescription>
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={isLoading || busy}
              leftIcon={
                <RefreshCw className="h-4 w-4" />
              }
              onClick={refreshModels}
            >
              Refresh
            </Button>

          </div>
        </CardHeader>


        <CardContent className="min-w-0 space-y-4">

          {isLoading && (
            <LoadingState
              title="Loading registered models..."
              description="Retrieving trained models from your workspace."
            />
          )}


          {isError && (
            <ErrorState
              title="Unable to load registered models"
              description={error}
              onRetry={refreshModels}
            />
          )}


          {isSuccess && models.length === 0 && (
            <EmptyState
              icon={Boxes}
              title="No registered models yet"
              description="Successfully trained models are automatically registered with their fitted pipelines, evaluation results and version information."
              action={
                <Button
                  disabled={busy}
                  onClick={openExperiments}
                >
                  Go to experiments
                </Button>
              }
            />
          )}


          {isSuccess && models.length > 0 && (
            <>
              <Alert
                variant="info"
                title="Model artifact compatibility"
              >
                Downloaded Joblib pipelines require
                compatible Python dependencies and the
                AutoML Workbench preprocessing modules.
                View model details for recorded runtime
                versions. Only load artifacts from
                trusted sources.
              </Alert>

              <RegisteredModelsTable
                models={models}
                disabled={busy}
                downloadingModelId={downloadingModelId}
                onView={openModel}
                onDownload={handleDownload}
                onDelete={openDeleteDialog}
              />

              <RegisteredModelsPagination
                page={page}
                pageSize={pageSize}
                total={total}
                totalPages={totalPages}
                disabled={busy}
                onPageChange={changePage}
              />
            </>
          )}

        </CardContent>

      </Card>


      <ConfirmDialog
        open={Boolean(selectedForDeletion)}
        onClose={closeDeleteDialog}
        onConfirm={handleDelete}
        title="Delete registered model?"
        description={
          selectedForDeletion
            ? `Are you sure you want to delete ${formatModelName(selectedForDeletion.model_name)} v${selectedForDeletion.version}? The registered model and its trained artifact will be removed. The associated training history will be preserved. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete model"
        cancelLabel="Cancel"
        pending={deleting}
        destructive
        error={deleteError}
      />

    </div>
  )
}