
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Database,
  FileSpreadsheet,
  Plus,
  RefreshCw,
} from 'lucide-react'

import { Button } from '../components/ui/Button'
import { Alert } from '../components/ui/Alert'
import { useNavigate } from 'react-router-dom'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../components/ui/Card'

import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { PageHeader } from '../components/common/PageHeader'
import { LoadingState } from '../components/common/LoadingState'
import { EmptyState } from '../components/common/EmptyState'
import { ErrorState } from '../components/common/ErrorState'

import { DatasetList } from '../components/datasets/DatasetList'
import { DatasetPagination } from '../components/datasets/DatasetPagination'
import { DatasetUploadDialog } from '../components/datasets/DatasetUploadDialog'
import { DatasetPreviewDialog } from '../components/datasets/DatasetPreviewDialog'

import { useDatasets } from '../hooks/useDatasets'

import { deleteDataset } from '../api/datasets'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import { formatNumber } from '../lib/formatters'
import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

export function DatasetsPage() {
  const navigate = useNavigate()
  const {
    datasets,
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
  } = useDatasets()

  const [uploadOpen, setUploadOpen] =
    useState(false)

  const [previewDataset, setPreviewDataset] =
    useState(null)

  const [selectedForDeletion, setSelectedForDeletion] =
    useState(null)

  const [deleting, setDeleting] =
    useState(false)

  const [deleteError, setDeleteError] =
    useState(null)

  const [notification, setNotification] =
    useState(null)

  const deleteControllerRef = useRef(null)

  const deleteBusyRef = useRef(false)


  useEffect(() => {
    return () => {
      deleteControllerRef.current?.abort()
    }
  }, [])


  function openUpload() {
    setNotification(null)
    setUploadOpen(true)
  }


  function handleUploaded(dataset) {
    setNotification({
      variant: 'success',
      message: `Dataset "${dataset.name}" uploaded successfully.`,
    })

    reload({ resetPage: true })
  }


  function openDeleteDialog(dataset) {
    setNotification(null)
    setDeleteError(null)
    setSelectedForDeletion(dataset)
  }


  function closeDeleteDialog() {
    if (deleteBusyRef.current) {
      return
    }

    setSelectedForDeletion(null)
    setDeleteError(null)
  }


  async function handleDelete() {
    if (
      !selectedForDeletion ||
      deleteBusyRef.current
    ) {
      return
    }

    const dataset = selectedForDeletion

    const controller = new AbortController()

    deleteControllerRef.current = controller
    deleteBusyRef.current = true

    setDeleting(true)
    setDeleteError(null)

    try {
      await deleteDataset(dataset.id, {
        signal: controller.signal,
      })

      if (controller.signal.aborted) {
        return
      }

      setSelectedForDeletion(null)

      setNotification({
        variant: 'success',
        message: `Dataset "${dataset.name}" deleted successfully.`,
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

      if (status === 409) {
        setDeleteError(
          'This dataset is being used by an experiment. Remove the dependent experiments before deleting it.',
        )
      } else if (status === 404) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message: 'The dataset is no longer available.',
        })

        reload()
      } else if (!status || status >= 500) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message: `${getApiErrorMessage(requestError)} Deletion could not be confirmed. Check the refreshed dataset list before trying again.`,
        })

        reload()
      } else {
        setDeleteError(
          getApiErrorMessage(requestError),
        )
      }
    } finally {
      if (
        deleteControllerRef.current === controller
      ) {
        deleteControllerRef.current = null
        deleteBusyRef.current = false

        if (!controller.signal.aborted) {
          setDeleting(false)
        }
      }
    }
  }


  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Datasets"
        description="Upload, inspect and manage datasets for your machine learning experiments."
        actions={
          <Button
            leftIcon={
              <Plus className="h-4 w-4" />
            }
            onClick={openUpload}
          >
            Upload dataset
          </Button>
        }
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
                <Database
                  aria-hidden="true"
                  className="h-6 w-6"
                />
              </div>

              <div>
                <p className="text-sm text-text-secondary">
                  Total datasets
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
              <CardTitle>Your datasets</CardTitle>

              <CardDescription>
                Uploaded CSV files available in your workspace.
              </CardDescription>
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={isLoading || deleting}
              leftIcon={
                <RefreshCw className="h-4 w-4" />
              }
              onClick={() => reload()}
            >
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="min-w-0 space-y-4">
          {isLoading && (
            <LoadingState
              title="Loading datasets..."
              description="Retrieving datasets from your workspace."
            />
          )}

          {isError && (
            <ErrorState
              title="Unable to load datasets"
              description={error}
              onRetry={() => reload()}
            />
          )}

          {isSuccess && datasets.length === 0 && (
            <EmptyState
              icon={FileSpreadsheet}
              title="No datasets yet"
              description="Upload your first CSV dataset to begin creating machine learning experiments."
              action={
                <Button
                  leftIcon={
                    <Plus className="h-4 w-4" />
                  }
                  onClick={openUpload}
                >
                  Upload your first dataset
                </Button>
              }
            />
          )}

          {isSuccess && datasets.length > 0 && (
            <>
              <DatasetList
                datasets={datasets}
                disabled={deleting}
                onPreview={setPreviewDataset}
                onAnalyze={(dataset) =>
                  navigate(`/datasets/${dataset.id}/analysis`)
                }
                onDelete={openDeleteDialog}
              />

              <DatasetPagination
                page={page}
                pageSize={pageSize}
                total={total}
                totalPages={totalPages}
                disabled={deleting}
                onPageChange={goToPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      {uploadOpen && (
        <DatasetUploadDialog
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onUploaded={handleUploaded}
        />
      )}

      {previewDataset && (
        <DatasetPreviewDialog
          open={Boolean(previewDataset)}
          datasetId={previewDataset.id}
          onClose={() => setPreviewDataset(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(selectedForDeletion)}
        onClose={closeDeleteDialog}
        onConfirm={handleDelete}
        title="Delete dataset?"
        description={
          selectedForDeletion
            ? `Are you sure you want to delete "${selectedForDeletion.name}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete dataset"
        cancelLabel="Cancel"
        pending={deleting}
        destructive
        error={deleteError}
      />
    </div>
  )
}
