import {
  EXPERIMENT_WIZARD_STEPS,
  getWizardProgress,
  getWizardStepIndex,
} from '../../../lib/experimentWizard'

import { cn } from '../../../lib/cn'


// ============================================================
// Wizard step indicator
// ============================================================

function WizardStepIndicator({
  step,
  index,
  currentIndex,
  onStepChange,
  disabled,
}) {
  const isCurrent = index === currentIndex
  const isPrevious = index < currentIndex

  const stepNumber = index + 1

  function handleClick() {
    if (disabled || isCurrent) {
      return
    }

    onStepChange(step.id)
  }

  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-current={
          isCurrent ? 'step' : undefined
        }
        aria-label={`Step ${stepNumber}: ${step.title}`}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          'group flex w-full items-center gap-3',
          'rounded-lg border p-3 text-left',
          'transition-colors',
          'motion-reduce:transition-none',
          'disabled:cursor-not-allowed',
          'disabled:opacity-50',
          'lg:flex-col lg:items-start lg:gap-2',

          isCurrent
            ? 'border-primary bg-primary/5'
            : 'border-border bg-surface',

          !isCurrent &&
            'hover:border-primary/50 hover:bg-background',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex h-9 w-9 shrink-0',
            'items-center justify-center',
            'rounded-full border',
            'text-sm font-semibold',

            isCurrent
              ? 'border-primary bg-primary text-white'
              : isPrevious
                ? 'border-primary/30 bg-primary/10 text-primary'
                : 'border-border bg-background text-text-secondary',
          )}
        >
          {stepNumber}
        </span>

        <span className="min-w-0 flex-1">
          <span
            className={cn(
              'block text-sm font-semibold',

              isCurrent
                ? 'text-primary'
                : 'text-text-primary',
            )}
          >
            <span className="lg:hidden">
              {step.title}
            </span>

            <span className="hidden lg:inline">
              {step.shortTitle}
            </span>
          </span>

          <span className="mt-1 block text-xs text-text-secondary">
            {isCurrent
              ? 'Current step'
              : isPrevious
                ? 'Previous step'
                : 'Upcoming step'}
          </span>
        </span>
      </button>
    </li>
  )
}


// ============================================================
// Wizard position progress
// ============================================================

function WizardPositionProgress({
  progress,
}) {
  const {
    currentStep,
    totalSteps,
    percentage,
  } = progress

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-text-secondary">
            Experiment configuration
          </p>

          <p className="mt-1 text-lg font-semibold text-text-primary">
            Step {currentStep} of {totalSteps}
          </p>
        </div>

        <span className="text-sm font-semibold tabular-nums text-primary">
          {percentage}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Wizard progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
        aria-valuetext={`Step ${currentStep} of ${totalSteps}`}
        className="h-2 overflow-hidden rounded-full bg-background"
      >
        <div
          aria-hidden="true"
          className={cn(
            'h-full rounded-full bg-primary',
            'transition-all duration-300',
            'motion-reduce:transition-none',
          )}
          style={{
            width: `${percentage}%`,
          }}
        />
      </div>
    </div>
  )
}


// ============================================================
// Public wizard progress component
// ============================================================

export function WizardProgress({
  currentStep,
  onStepChange,
  disabled = false,
}) {
  const currentIndex =
    getWizardStepIndex(currentStep)

  const progress =
    getWizardProgress(currentStep)

  if (!progress || currentIndex === -1) {
    return null
  }

  return (
    <nav
      aria-label="Experiment wizard steps"
      className={cn(
        'min-w-0 space-y-5',
        'rounded-xl border border-border',
        'bg-surface p-4 shadow-sm sm:p-6',
      )}
    >
      <WizardPositionProgress
        progress={progress}
      />

      <ol
        className={cn(
          'grid grid-cols-1 gap-2',
          'sm:grid-cols-2',
          'lg:grid-cols-6',
        )}
      >
        {EXPERIMENT_WIZARD_STEPS.map(
          (step, index) => (
            <WizardStepIndicator
              key={step.id}
              step={step}
              index={index}
              currentIndex={currentIndex}
              onStepChange={onStepChange}
              disabled={disabled}
            />
          ),
        )}
      </ol>

      <p className="text-xs leading-relaxed text-text-secondary">
        Complete the required configuration
        in each step before proceeding.
        You can return to previous steps
        to make changes.
      </p>
    </nav>
  )
}