
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  FlaskConical,
  Plus,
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
  ExperimentList,
} from '../components/experiments/ExperimentList'

import {
  ExperimentPagination,
} from '../components/experiments/ExperimentPagination'

import {
  useExperiments,
} from '../hooks/useExperiments'

import {
  deleteExperiment,
} from '../api/experiments'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  formatNumber,
} from '../lib/formatters'


export function ExperimentsPage() {
  const navigate = useNavigate()

  const {
    experiments,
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
  } = useExperiments()


  const [
    selectedForDeletion,
    setSelectedForDeletion,
  ] = useState(null)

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


  function openCreateExperiment() {
    if (deleteBusyRef.current) {
      return
    }

    navigate('/experiments/new')
  }


  function openExperiment(experiment) {
    if (deleteBusyRef.current) {
      return
    }

    navigate(`/experiments/${experiment.id}`)
  }


  function editExperiment(experiment) {
    if (deleteBusyRef.current) {
      return
    }

    navigate(
      `/experiments/${experiment.id}/edit`,
    )
  }


  function openDeleteDialog(experiment) {
    if (deleteBusyRef.current) {
      return
    }

    setNotification(null)
    setDeleteError(null)
    setSelectedForDeletion(experiment)
  }


  function closeDeleteDialog() {
    if (deleteBusyRef.current) {
      return
    }

    setSelectedForDeletion(null)
    setDeleteError(null)
  }


  function refreshExperiments() {
    if (deleteBusyRef.current) {
      return
    }

    setNotification(null)
    reload()
  }


  function changePage(nextPage) {
    if (deleteBusyRef.current) {
      return
    }

    goToPage(nextPage)
  }


  async function handleDelete() {
    if (
      !selectedForDeletion ||
      deleteBusyRef.current
    ) {
      return
    }

    const experiment = selectedForDeletion

    const controller = new AbortController()

    deleteControllerRef.current = controller
    deleteBusyRef.current = true

    setDeleting(true)
    setDeleteError(null)

    try {
      await deleteExperiment(experiment.id, {
        signal: controller.signal,
      })

      if (controller.signal.aborted) {
        return
      }

      setSelectedForDeletion(null)

      setNotification({
        variant: 'success',
        message:
          `Experiment "${experiment.name}" deleted successfully.`,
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
          getApiErrorMessage(
            requestError,
            'This experiment cannot be deleted.',
          ),
        )
      } else if (status === 404) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message:
            'The experiment is no longer available.',
        })

        reload()
      } else if (!status || status >= 500) {
        setSelectedForDeletion(null)

        setNotification({
          variant: 'warning',
          message:
            `${getApiErrorMessage(requestError)} Deletion could not be confirmed. Check the refreshed experiment list before trying again.`,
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
        title="Experiments"
        description="Configure, train, compare and track machine learning experiments."
        actions={
          <Button
            disabled={deleting}
            leftIcon={
              <Plus className="h-4 w-4" />
            }
            onClick={openCreateExperiment}
          >
            New experiment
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
                <FlaskConical
                  aria-hidden="true"
                  className="h-6 w-6"
                />
              </div>

              <div>
                <p className="text-sm text-text-secondary">
                  Total experiments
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
                Saved experiments
              </CardTitle>

              <CardDescription>
                Manage your classification experiments
                and machine learning configurations.
              </CardDescription>
            </div>

            <Button
              variant="secondary"
              size="sm"
              disabled={isLoading || deleting}
              leftIcon={
                <RefreshCw className="h-4 w-4" />
              }
              onClick={refreshExperiments}
            >
              Refresh
            </Button>

          </div>
        </CardHeader>


        <CardContent className="min-w-0 space-y-4">

          {isLoading && (
            <LoadingState
              title="Loading experiments..."
              description="Retrieving experiments from your workspace."
            />
          )}


          {isError && (
            <ErrorState
              title="Unable to load experiments"
              description={error}
              onRetry={refreshExperiments}
            />
          )}


          {isSuccess && experiments.length === 0 && (
            <EmptyState
              icon={FlaskConical}
              title="No experiments yet"
              description="Create your first classification experiment by selecting a dataset, configuring preprocessing and choosing machine learning algorithms."
              action={
                <Button
                  disabled={deleting}
                  leftIcon={
                    <Plus className="h-4 w-4" />
                  }
                  onClick={openCreateExperiment}
                >
                  Create your first experiment
                </Button>
              }
            />
          )}


          {isSuccess && experiments.length > 0 && (
            <>
              <ExperimentList
                experiments={experiments}
                disabled={deleting}
                onView={openExperiment}
                onEdit={editExperiment}
                onDelete={openDeleteDialog}
              />

              <ExperimentPagination
                page={page}
                pageSize={pageSize}
                total={total}
                totalPages={totalPages}
                disabled={deleting}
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
        title="Delete experiment?"
        description={
          selectedForDeletion
            ? `Are you sure you want to delete "${selectedForDeletion.name}"? Associated training history may also be removed. This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete experiment"
        cancelLabel="Cancel"
        pending={deleting}
        destructive
        error={deleteError}
      />

    </div>
  )
}
