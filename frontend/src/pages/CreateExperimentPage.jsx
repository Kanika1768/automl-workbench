
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import { useNavigate } from 'react-router-dom'

import {
  PageHeader,
} from '../components/common/PageHeader'

import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'

import {
  ExperimentWizard,
} from '../components/experiments/wizard/ExperimentWizard'

import {
  createExperiment,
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


export function CreateExperimentPage() {
  const navigate = useNavigate()

  const [
    uncertainCreation,
    setUncertainCreation,
  ] = useState(null)

  const controllerRef = useRef(null)

  const creationBlockedRef = useRef(false)


  // Cancel an obsolete request when leaving
  // the creation page.

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])


  function returnToExperiments() {
    navigate('/experiments')
  }


  async function handleCreate(payload) {
    if (
      creationBlockedRef.current ||
      controllerRef.current
    ) {
      return
    }

    const controller = new AbortController()

    controllerRef.current = controller

    let experiment

    try {
      experiment = await createExperiment(
        payload,
        {
          signal: controller.signal,
        },
      )
    } catch (requestError) {
      if (controller.signal.aborted) {
        return
      }

      // Session renewal requires an explicit
      // resubmission of the original request.

      if (
        requestError instanceof RequestRetryRequiredError
      ) {
        throw requestError
      }

      const status =
        getApiErrorStatus(requestError)

      // A missing response or server failure
      // may leave persistence uncertain.

      if (!status || status >= 500) {
        creationBlockedRef.current = true

        setUncertainCreation(
          `${getApiErrorMessage(requestError)} Experiment creation could not be confirmed. Check your saved experiments before creating another experiment.`,
        )

        return
      }

      // Ordinary API errors are displayed
      // by the wizard without losing its state.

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

    // Do not repeat creation if the server
    // returned an unusable success response.

    if (
      typeof experiment?.id !== 'string' ||
      !UUID_PATTERN.test(experiment.id)
    ) {
      creationBlockedRef.current = true

      setUncertainCreation(
        'The server returned an invalid experiment identifier. The experiment may have been saved. Check your saved experiments before creating another experiment.',
      )

      return
    }

    creationBlockedRef.current = true

    navigate(
      `/experiments/${experiment.id}`,
      {
        replace: true,
      },
    )
  }


  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Create experiment"
        description="Configure data preparation, classification algorithms and evaluation settings for a new machine learning experiment."
      />

      {uncertainCreation && (
        <Alert
          variant="warning"
          title="Experiment creation unconfirmed"
        >
          <div className="space-y-3">
            <p>
              {uncertainCreation}
            </p>

            <Button
              variant="secondary"
              size="sm"
              onClick={returnToExperiments}
            >
              Check saved experiments
            </Button>
          </div>
        </Alert>
      )}

      <ExperimentWizard
        onSubmit={handleCreate}
        onCancel={returnToExperiments}
        disabled={Boolean(uncertainCreation)}
      />
    </div>
  )
}
