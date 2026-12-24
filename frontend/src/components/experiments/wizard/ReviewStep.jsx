
import { useId } from 'react'

import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileText,
  Pencil,
  ShieldCheck,
} from 'lucide-react'

import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../ui/Card'

import {
  ExperimentConfigurationSummary,
} from '../ExperimentConfigurationSummary'

import {
  EXPERIMENT_WIZARD_STEPS,
  WIZARD_STEP_IDS,
  validateAllWizardSteps,
} from '../../../lib/experimentWizard'

import {
  formatNumber,
} from '../../../lib/formatters'


// ============================================================
// Review step definitions
// ============================================================

const REVIEWABLE_STEPS = Object.freeze(
  EXPERIMENT_WIZARD_STEPS.filter(
    (step) => step.id !== WIZARD_STEP_IDS.REVIEW,
  ),
)


// ============================================================
// Presentation helpers
// ============================================================

function displayText(value, fallback = '—') {
  return (
    typeof value === 'string' &&
    value.trim().length > 0
  )
    ? value.trim()
    : fallback
}


function getMatchingDataset(form, dataset) {
  if (
    !dataset ||
    typeof form?.dataset_id !== 'string' ||
    typeof dataset.id !== 'string' ||
    !form.dataset_id ||
    form.dataset_id.toLowerCase() !==
      dataset.id.toLowerCase()
  ) {
    return null
  }

  return dataset
}


function getValidationGroups(errorsByStep) {
  const assignedPaths = new Set()

  const groups = REVIEWABLE_STEPS.map(
    (step) => {
      const entries = Object.entries(
        errorsByStep[step.id] ?? {},
      )

      for (const [path] of entries) {
        assignedPaths.add(path)
      }

      return {
        ...step,
        entries,
      }
    },
  )

  const remainingEntries = Object.entries(
    errorsByStep[WIZARD_STEP_IDS.REVIEW] ?? {},
  ).filter(
    ([path]) => !assignedPaths.has(path),
  )

  return {
    groups,
    remainingEntries,
  }
}


// ============================================================
// Reusable review field
// ============================================================

function ReviewField({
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
// Experiment metadata overview
// ============================================================

function ExperimentOverview({
  form,
  dataset,
  isEditMode,
  onEdit,
  disabled,
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
            >
              <FileText className="h-5 w-5" />
            </div>

            <div className="min-w-0 space-y-1">
              <CardTitle as="h3">
                Experiment overview
              </CardTitle>

              <CardDescription>
                Review the experiment identity and
                associated dataset.
              </CardDescription>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Pencil className="h-4 w-4" />}
            disabled={disabled}
            onClick={onEdit}
          >
            Edit experiment details
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary">
            Classification
          </Badge>

          <Badge variant="outline">
            {isEditMode
              ? 'Existing experiment'
              : 'New experiment'}
          </Badge>
        </div>

        <dl className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
          <ReviewField label="Experiment name">
            {displayText(
              form?.name,
              'Experiment name not provided',
            )}
          </ReviewField>

          <ReviewField label="Associated dataset">
            {displayText(
              dataset?.name,
              'Dataset metadata unavailable',
            )}
          </ReviewField>

          <ReviewField label="Dataset rows">
            {formatNumber(dataset?.row_count)}
          </ReviewField>

          <ReviewField label="Dataset columns">
            {formatNumber(dataset?.column_count)}
          </ReviewField>

          <div className="min-w-0 sm:col-span-2">
            <ReviewField label="Description">
              <span className="whitespace-pre-wrap break-words">
                {displayText(
                  form?.description,
                  'No description provided.',
                )}
              </span>
            </ReviewField>
          </div>
        </dl>

        {!dataset && (
          <Alert
            variant="warning"
            title="Dataset metadata unavailable"
          >
            Return to experiment details and ensure
            the associated dataset metadata is
            available before saving.
          </Alert>
        )}

        {dataset && (
          <div className="flex min-w-0 items-start gap-3 rounded-lg border border-border bg-background p-4">
            <Database
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-text-secondary"
            />

            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-text-secondary">
                Original dataset file
              </p>

              <p className="break-all text-sm font-medium text-text-primary">
                {displayText(
                  dataset.original_filename,
                )}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}


// ============================================================
// Validation error messages
// ============================================================

function ValidationErrorList({ entries }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm text-text-secondary">
      {entries.map(([path, message]) => (
        <li
          key={path}
          className="break-words"
        >
          {message}
        </li>
      ))}
    </ul>
  )
}


// ============================================================
// Individual step validation status
// ============================================================

function StepValidationItem({
  step,
  onEdit,
  disabled,
}) {
  const isValid = step.entries.length === 0

  const StatusIcon = isValid
    ? CheckCircle2
    : AlertCircle

  return (
    <li className="min-w-0 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <StatusIcon
            aria-hidden="true"
            className={
              isValid
                ? 'mt-0.5 h-5 w-5 shrink-0 text-primary'
                : 'mt-0.5 h-5 w-5 shrink-0 text-red-600'
            }
          />

          <div className="min-w-0 space-y-1">
            <p className="break-words text-sm font-semibold text-text-primary">
              {step.title}
            </p>

            <p className="text-xs leading-relaxed text-text-secondary">
              {step.description}
            </p>

            <Badge
              variant={
                isValid ? 'success' : 'danger'
              }
            >
              {isValid
                ? 'Valid'
                : `${step.entries.length} ${
                    step.entries.length === 1
                      ? 'error'
                      : 'errors'
                  }`}
            </Badge>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Pencil className="h-4 w-4" />}
          aria-label={`Edit ${step.title.toLowerCase()}`}
          disabled={disabled}
          onClick={onEdit}
        >
          Edit
        </Button>
      </div>

      {!isValid && (
        <div className="mt-4 border-t border-border pt-3">
          <ValidationErrorList
            entries={step.entries}
          />
        </div>
      )}
    </li>
  )
}


// ============================================================
// Complete configuration validation summary
// ============================================================

function ConfigurationValidationSummary({
  errorsByStep,
  onEditStep,
  disabled,
}) {
  const {
    groups,
    remainingEntries,
  } = getValidationGroups(errorsByStep)

  const completeErrors =
    errorsByStep[WIZARD_STEP_IDS.REVIEW] ?? {}

  const errorCount =
    Object.keys(completeErrors).length

  const validStepCount = groups.filter(
    (step) => step.entries.length === 0,
  ).length

  const isValid = errorCount === 0

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <ShieldCheck className="h-5 w-5" />
          </div>

          <div className="min-w-0 space-y-1">
            <CardTitle as="h3">
              Configuration validation
            </CardTitle>

            <CardDescription>
              Validate the complete experiment
              configuration before submission.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <dl
          aria-label="Configuration validation statistics"
          className="grid grid-cols-2 gap-3"
        >
          <div className="rounded-lg border border-border bg-background p-4">
            <dt className="text-xs font-medium text-text-secondary">
              Valid configuration steps
            </dt>

            <dd className="mt-2 text-xl font-semibold text-text-primary">
              {validStepCount}
              <span className="text-sm font-normal text-text-secondary">
                {' / '}
                {groups.length}
              </span>
            </dd>
          </div>

          <div className="rounded-lg border border-border bg-background p-4">
            <dt className="text-xs font-medium text-text-secondary">
              Validation errors
            </dt>

            <dd className="mt-2 text-xl font-semibold text-text-primary">
              {formatNumber(errorCount)}
            </dd>
          </div>
        </dl>

        {isValid ? (
          <Alert
            variant="success"
            title="Configuration is valid"
          >
            All required configuration fields have
            passed client-side validation. The
            experiment is ready for submission.
          </Alert>
        ) : (
          <Alert
            variant="danger"
            title="Configuration requires attention"
          >
            Resolve the remaining validation errors
            before saving the experiment. Use the
            edit controls to return to the relevant
            configuration step.
          </Alert>
        )}

        <ul
          aria-label="Configuration step validation"
          className="space-y-3"
        >
          {groups.map((step) => (
            <StepValidationItem
              key={step.id}
              step={step}
              disabled={disabled}
              onEdit={() => onEditStep(step.id)}
            />
          ))}
        </ul>

        {remainingEntries.length > 0 && (
          <Alert
            variant="danger"
            title="Additional configuration errors"
          >
            <ValidationErrorList
              entries={remainingEntries}
            />
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}


// ============================================================
// Public review step
// ============================================================

export function ReviewStep({
  form,
  dataset = null,
  isEditMode = false,
  onEditStep,
  disabled = false,
}) {
  const headingId = useId()

  const matchingDataset =
    getMatchingDataset(form, dataset)

  const errorsByStep =
    validateAllWizardSteps(
      form,
      matchingDataset,
    )

  function handleEditStep(stepId) {
    if (disabled) {
      return
    }

    const isReviewableStep =
      REVIEWABLE_STEPS.some(
        (step) => step.id === stepId,
      )

    if (isReviewableStep) {
      onEditStep(stepId)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-6"
    >
      <div className="flex items-start gap-3">
        <div
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
        >
          <ClipboardCheck className="h-5 w-5" />
        </div>

        <div className="min-w-0 space-y-1">
          <h2
            id={headingId}
            className="text-xl font-semibold tracking-tight text-text-primary"
          >
            Review and save
          </h2>

          <p className="text-sm leading-relaxed text-text-secondary">
            Review your complete machine learning
            experiment configuration and resolve
            any validation errors before saving.
          </p>
        </div>
      </div>

      <ExperimentOverview
        form={form}
        dataset={matchingDataset}
        isEditMode={isEditMode}
        disabled={disabled}
        onEdit={() =>
          handleEditStep(WIZARD_STEP_IDS.DETAILS)
        }
      />

      <ConfigurationValidationSummary
        errorsByStep={errorsByStep}
        onEditStep={handleEditStep}
        disabled={disabled}
      />

      <div className="min-w-0 space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold tracking-tight text-text-primary">
            Configuration summary
          </h3>

          <p className="text-sm leading-relaxed text-text-secondary">
            Review the feature selection,
            preprocessing, data split, evaluation
            strategy, model hyperparameters and
            optimization settings.
          </p>
        </div>

        <ExperimentConfigurationSummary
          configuration={form?.configuration}
          dataset={matchingDataset}
        />
      </div>

      <Alert
        variant="info"
        title="Automatic feature preprocessing"
      >
        Numerical features are processed using the
        configured imputation and scaling
        strategies. Categorical and boolean
        features are automatically encoded using
        the training pipeline. Preprocessing is
        fitted on training data to prevent
        evaluation leakage.
      </Alert>

      <Alert
        variant="info"
        title="Training feasibility"
      >
        Passing configuration validation does not
        guarantee that training will succeed.
        Target validity, class distributions,
        cross-validation feasibility and
        algorithm-specific constraints are
        checked during training.
      </Alert>

      <Alert
        variant="info"
        title={
          isEditMode
            ? 'Updating an existing experiment'
            : 'Saving a new experiment'
        }
      >
        {isEditMode
          ? 'Saving updates the experiment configuration without starting a new training run. Existing training runs retain their original configurations.'
          : 'Saving creates the experiment configuration without training any models. You can initiate model training separately after the experiment has been saved.'}
      </Alert>
    </section>
  )
}
