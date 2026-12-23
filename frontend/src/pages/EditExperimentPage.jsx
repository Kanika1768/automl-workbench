
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  useNavigate,
  useParams,
} from 'react-router-dom'

import {
  PageHeader,
} from '../components/common/PageHeader'

import {
  LoadingState,
} from '../components/common/LoadingState'

import {
  ErrorState,
} from '../components/common/ErrorState'

import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'

import {
  Card,
  CardContent,
} from '../components/ui/Card'

import {
  ExperimentWizard,
} from '../components/experiments/wizard/ExperimentWizard'

import {
  useExperiment,
} from '../hooks/useExperiment'

import {
  updateExperiment,
} from '../api/experiments'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../api/errors'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


// ============================================================
// Loaded experiment editor
// ============================================================

function ExperimentEditor({
  experiment,
}) {
  const navigate = useNavigate()

  const [
    uncertainUpdate,
    setUncertainUpdate,
  ] = useState(null)

  const controllerRef = useRef(null)

  const updateBlockedRef = useRef(false)


  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])


  function returnToExperiment() {
    navigate(
      `/experiments/${experiment.id}`,
      {
        replace: true,
      },
    )
  }


  async function handleUpdate(payload) {
    if (
      updateBlockedRef.current ||
      controllerRef.current
    ) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let updatedExperiment

    try {
      updatedExperiment = await updateExperiment(
        experiment.id,
        payload,
        {
          signal: controller.signal,
        },
      )
    } catch (requestError) {
      if (controller.signal.aborted) {
        return
      }

      if (
        requestError instanceof RequestRetryRequiredError
      ) {
        throw requestError
      }

      const status =
        getApiErrorStatus(requestError)

      if (!status || status >= 500) {
        updateBlockedRef.current = true

        setUncertainUpdate(
          `${getApiErrorMessage(requestError)} The update could not be confirmed. Check the saved experiment before submitting another update.`,
        )

        return
      }

      throw requestError
    } finally {
      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
      }
    }

    if (controller.signal.aborted) {
      return
    }

    if (
      typeof updatedExperiment?.id !== 'string' ||
      updatedExperiment.id.toLowerCase() !==
        experiment.id.toLowerCase()
    ) {
      updateBlockedRef.current = true

      setUncertainUpdate(
        'The server returned an unexpected experiment identifier. The configuration may have been updated. Check the saved experiment before submitting another update.',
      )

      return
    }

    updateBlockedRef.current = true

    returnToExperiment()
  }


  return (
    <>
      {uncertainUpdate && (
        <Alert
          variant="warning"
          title="Experiment update unconfirmed"
        >
          <div className="space-y-3">
            <p>
              {uncertainUpdate}
            </p>

            <Button
              variant="secondary"
              size="sm"
              onClick={returnToExperiment}
            >
              Check saved experiment
            </Button>
          </div>
        </Alert>
      )}

      <ExperimentWizard
        initialExperiment={experiment}
        onSubmit={handleUpdate}
        onCancel={returnToExperiment}
        disabled={Boolean(uncertainUpdate)}
      />
    </>
  )
}


// ============================================================
// Edit experiment page
// ============================================================

export function EditExperimentPage() {
  const navigate = useNavigate()

  const { experimentId } = useParams()

  const validExperimentId =
    typeof experimentId === 'string' &&
    UUID_PATTERN.test(experimentId)


  const {
    experiment,
    error,
    reload,
    isLoading,
    isSuccess,
    isError,
  } = useExperiment(
    validExperimentId
      ? experimentId
      : null,
  )


  function returnToExperiments() {
    navigate('/experiments')
  }


  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Edit experiment"
        description="Update the saved machine learning configuration without modifying existing training history."
      />


      {!validExperimentId && (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <ErrorState
              title="Invalid experiment identifier"
              description="The experiment identifier in this URL is invalid."
            />

            <Button
              variant="secondary"
              onClick={returnToExperiments}
            >
              Back to experiments
            </Button>
          </CardContent>
        </Card>
      )}


      {validExperimentId && isLoading && (
        <Card>
          <CardContent className="pt-6">
            <LoadingState
              title="Loading experiment..."
              description="Retrieving the saved experiment configuration."
            />
          </CardContent>
        </Card>
      )}


      {validExperimentId && isError && (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <ErrorState
              title="Unable to load experiment"
              description={error}
              onRetry={reload}
            />

            <Button
              variant="secondary"
              onClick={returnToExperiments}
            >
              Back to experiments
            </Button>
          </CardContent>
        </Card>
      )}


      {validExperimentId &&
        isSuccess &&
        experiment && (
          <ExperimentEditor
            key={experiment.id}
            experiment={experiment}
          />
        )}
    </div>
  )
}
