
import {
  useRef,
  useState,
} from 'react'

import {
  useExperimentForm,
} from '../../../hooks/useExperimentForm'

import {
  getApiErrorMessage,
} from '../../../api/errors'

import {
  ConfirmDialog,
} from '../../common/ConfirmDialog'

import {
  Alert,
} from '../../ui/Alert'

import {
  WizardProgress,
} from './WizardProgress'

import {
  WizardStepContent,
} from './WizardStepContent'

import {
  WizardNavigation,
} from './WizardNavigation'


export function ExperimentWizard({
  initialExperiment = null,
  onSubmit,
  onCancel,
  disabled = false,
}) {
  const formState = useExperimentForm({
    initialExperiment,
  })

  const [submitting, setSubmitting] =
    useState(false)

  const [submissionError, setSubmissionError] =
    useState(null)

  const [cancelDialogOpen, setCancelDialogOpen] =
    useState(false)

  const submissionLockRef = useRef(false)


  // Navigate between configuration steps.

  function handleStepChange(stepId) {
    if (submissionLockRef.current) {
      return
    }

    setSubmissionError(null)

    formState.goToStep(stepId)
  }


  function handleContinue() {
    if (submissionLockRef.current) {
      return
    }

    setSubmissionError(null)

    formState.nextStep()
  }


  function handleBack() {
    if (submissionLockRef.current) {
      return
    }

    setSubmissionError(null)

    formState.previousStep()
  }


  // Dataset selection uses the form as
  // the single source of truth.

  function handleDatasetChange(datasetId) {
    if (submissionLockRef.current) {
      return
    }

    setSubmissionError(null)

    formState.setDatasetId(datasetId)
  }


  // Confirm cancellation only when
  // unsaved configuration changes exist.

  function handleCancel() {
    if (submissionLockRef.current) {
      return
    }

    if (formState.isDirty) {
      setCancelDialogOpen(true)

      return
    }

    onCancel()
  }


  function handleCloseCancelDialog() {
    setCancelDialogOpen(false)
  }


  function handleConfirmCancel() {
    if (submissionLockRef.current) {
      return
    }

    setCancelDialogOpen(false)

    onCancel()
  }


  // Validate and submit the configuration.

  async function handleSubmit() {
    if (
      disabled ||
      submissionLockRef.current ||
      !formState.isLastStep
    ) {
      return
    }

    setSubmissionError(null)

    if (!formState.validateForSubmission()) {
      return
    }

    submissionLockRef.current = true

    setSubmitting(true)

    try {
      const payload = formState.buildPayload()

      await onSubmit(payload)
    } catch (error) {
      setSubmissionError(
        getApiErrorMessage(
          error,
          'Unable to save the experiment.',
        ),
      )
    } finally {
      submissionLockRef.current = false

      setSubmitting(false)
    }
  }


  return (
    <div className="flex min-w-0 flex-col gap-6">
      <WizardProgress
        currentStep={formState.currentStep}
        onStepChange={handleStepChange}
        disabled={disabled || submitting}
      />

      <WizardStepContent
        formState={formState}
        dataset={formState.dataset}
        datasetLoading={formState.datasetLoading}
        datasetError={formState.datasetError}
        onRetryDataset={formState.reloadDataset}
        onDatasetChange={handleDatasetChange}
        disabled={disabled || submitting}
      />

      {submissionError && (
        <Alert
          variant="danger"
          title="Unable to save experiment"
        >
          {submissionError}
        </Alert>
      )}

      <WizardNavigation
        isFirstStep={formState.isFirstStep}
        isLastStep={formState.isLastStep}
        isEditMode={formState.isEditMode}
        onBack={handleBack}
        onContinue={handleContinue}
        onCancel={handleCancel}
        onSubmit={handleSubmit}
        disabled={disabled}
        submitting={submitting}
      />

      <ConfirmDialog
        open={cancelDialogOpen}
        onClose={handleCloseCancelDialog}
        onConfirm={handleConfirmCancel}
        title="Discard unsaved changes?"
        description="Your unsaved experiment configuration changes will be lost."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        destructive
      />
    </div>
  )
}
