
import {
  ArrowLeft,
  ArrowRight,
  Check,
} from 'lucide-react'

import { Button } from '../../ui/Button'

import { cn } from '../../../lib/cn'


// ============================================================
// Wizard navigation controls
// ============================================================

export function WizardNavigation({
  isFirstStep = false,
  isLastStep = false,
  isEditMode = false,

  onBack,
  onContinue,
  onCancel,
  onSubmit,

  disabled = false,
  submitting = false,
}) {
  const interactionDisabled =
    disabled || submitting

  const primaryLabel = isLastStep
    ? isEditMode
      ? 'Save changes'
      : 'Create experiment'
    : 'Continue'

  const submissionLabel = isEditMode
    ? 'Saving changes...'
    : 'Creating experiment...'


  // ==========================================================
  // Navigation event handlers
  // ==========================================================

  function handleBack() {
    if (
      interactionDisabled ||
      isFirstStep
    ) {
      return
    }

    onBack()
  }


  function handleCancel() {
    if (interactionDisabled) {
      return
    }

    onCancel()
  }


  function handlePrimaryAction() {
    if (interactionDisabled) {
      return
    }

    if (isLastStep) {
      onSubmit()
      return
    }

    onContinue()
  }


  // ==========================================================
  // Navigation footer
  // ==========================================================

  return (
    <nav
      aria-label="Experiment wizard navigation"
      className={cn(
        'flex min-w-0 flex-col gap-4',
        'border-t border-border pt-6',
        'sm:flex-row sm:items-center',
        'sm:justify-between',
      )}
    >
      <Button
        type="button"
        variant="secondary"
        disabled={interactionDisabled}
        onClick={handleCancel}
        className="w-full sm:w-auto"
      >
        Cancel
      </Button>

      <div
        className={cn(
          'flex min-w-0 flex-col gap-3',
          'sm:flex-row sm:items-center',
        )}
      >
        <Button
          type="button"
          variant="secondary"
          disabled={
            interactionDisabled ||
            isFirstStep
          }
          onClick={handleBack}
          leftIcon={
            <ArrowLeft className="h-4 w-4" />
          }
          className="w-full sm:w-auto"
        >
          Back
        </Button>

        <Button
          type="button"
          disabled={interactionDisabled}
          loading={submitting && isLastStep}
          loadingText={submissionLabel}
          onClick={handlePrimaryAction}
          rightIcon={
            isLastStep ? (
              <Check className="h-4 w-4" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )
          }
          className="w-full sm:w-auto"
        >
          {primaryLabel}
        </Button>
      </div>
    </nav>
  )
}
