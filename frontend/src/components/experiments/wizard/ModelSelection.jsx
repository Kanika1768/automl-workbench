
import { useId } from 'react'

import {
  BrainCircuit,
  CheckCheck,
  Info,
  ListX,
} from 'lucide-react'

import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { Checkbox } from '../../ui/Checkbox'
import { Alert } from '../../ui/Alert'

import { cn } from '../../../lib/cn'

import {
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
  EXPERIMENT_LIMITS,
} from '../../../lib/experimentConfig'


// ============================================================
// Algorithm-specific guidance
// ============================================================

const MODEL_GUIDANCE = Object.freeze({
  logistic_regression: {
    family: 'Linear model',
    guidance:
      'Provides a regularized linear classification baseline.',
  },

  knn: {
    family: 'Instance-based model',
    guidance:
      'Sensitive to feature scales and the number of neighbors.',
    constraint:
      'Supports up to 50,000 training samples. The number of neighbors must not exceed the smallest cross-validation training fold.',
  },

  decision_tree: {
    family: 'Tree-based model',
    guidance:
      'Captures nonlinear relationships through hierarchical decision rules. Depth and leaf constraints help control overfitting.',
  },

  random_forest: {
    family: 'Ensemble model',
    guidance:
      'Combines multiple decision trees. Increasing the number of estimators generally increases computational cost.',
  },

  svm: {
    family: 'Maximum-margin model',
    guidance:
      'Feature scaling and kernel configuration can substantially influence model performance.',
    constraint:
      'Supports up to 20,000 training samples.',
  },
})


// ============================================================
// Selection helpers
// ============================================================

function getSelectedModelCount(selectedModels) {
  return SUPPORTED_MODELS.filter(
    (modelName) =>
      selectedModels.includes(modelName),
  ).length
}


function hasCompleteSelection(selectedModels) {
  return (
    selectedModels.length ===
      SUPPORTED_MODELS.length &&

    SUPPORTED_MODELS.every(
      (modelName) =>
        selectedModels.includes(modelName),
    )
  )
}


// ============================================================
// Individual algorithm option
// ============================================================

function ModelOption({
  model,
  selected,
  onToggle,
  disabled,
}) {
  const guidance = MODEL_GUIDANCE[model.value]

  const parameterCount = Object.keys(
    HYPERPARAMETER_DEFINITIONS[model.value],
  ).length

  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border p-4',
        'transition-colors',

        selected
          ? 'border-primary/40 bg-primary/5'
          : 'border-border bg-surface',

        !disabled &&
          'hover:border-primary/60',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Checkbox
          name="selected_models"
          value={model.value}
          label={model.label}
          helperText={model.description}
          checked={selected}
          disabled={disabled}
          onChange={() =>{
            if (!disabled) {
            onToggle(model.value)
          }
        }}
          containerClassName="min-w-0 flex-1"
        />

        <Badge
          variant={
            selected
              ? 'primary'
              : 'neutral'
          }
        >
          {selected
            ? 'Selected'
            : 'Not selected'}
        </Badge>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge variant="outline">
          {guidance.family}
        </Badge>

        <span className="text-xs text-text-secondary">
          {parameterCount} configurable hyperparameters
        </span>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-text-secondary">
        {guidance.guidance}
      </p>

      {guidance.constraint && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-border bg-surface p-3">
          <Info
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary"
          />

          <p className="text-xs leading-relaxed text-text-secondary">
            {guidance.constraint}
          </p>
        </div>
      )}
    </div>
  )
}


// ============================================================
// Selection summary and bulk actions
// ============================================================

function ModelSelectionHeader({
  selectedModels,
  onSelectionChange,
  disabled,
  headingId,
}) {
  const selectedCount =
    getSelectedModelCount(selectedModels)

  const allSelected =
    hasCompleteSelection(selectedModels)

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <BrainCircuit
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>

        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-base font-semibold text-text-primary"
          >
            Classification algorithms
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            Select the algorithms to train and compare
            using the same cross-validation strategy.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3">
        <div>
          <p
            aria-live="polite"
            aria-atomic="true"
            className="text-sm font-semibold text-text-primary"
          >
            {selectedCount} of {SUPPORTED_MODELS.length} algorithms selected
          </p>

          <p className="mt-1 text-xs text-text-secondary">
            Select at least {EXPERIMENT_LIMITS.selectedModelsMin} algorithm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={disabled || allSelected}
            leftIcon={
              <CheckCheck className="h-4 w-4" />
            }
            onClick={() =>
              onSelectionChange([
                ...SUPPORTED_MODELS,
              ])
            }
          >
            Select all
          </Button>

          <Button
            variant="ghost"
            size="sm"
            disabled={
              disabled ||
              selectedModels.length === 0
            }
            leftIcon={
              <ListX className="h-4 w-4" />
            }
            onClick={() =>
              onSelectionChange([])
            }
          >
            Clear selection
          </Button>
        </div>
      </div>
    </div>
  )
}


// ============================================================
// Main model selection component
// ============================================================

export function ModelSelection({
  selectedModels = [],
  onToggleModel,
  onSelectedModelsChange,
  error,
  disabled = false,
}) {
  const headingId = useId()
  const errorId = useId()

  const selection =
    Array.isArray(selectedModels)
      ? selectedModels
      : []

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-5"
    >
      <ModelSelectionHeader
        headingId={headingId}
        selectedModels={selection}
        onSelectionChange={
          onSelectedModelsChange
        }
        disabled={disabled}
      />

      <fieldset
        disabled={disabled}
        aria-invalid={
          error ? true : undefined
        }
        aria-describedby={
          error ? errorId : undefined
        }
        className="min-w-0"
      >
        <legend className="sr-only">
          Available classification algorithms
        </legend>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {MODEL_OPTIONS.map((model) => (
            <ModelOption
              key={model.value}
              model={model}
              selected={
                selection.includes(
                  model.value,
                )
              }
              onToggle={onToggleModel}
              disabled={disabled}
            />
          ))}
        </div>
      </fieldset>

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-sm text-danger"
        >
          {error}
        </p>
      )}

      <Alert
        variant="info"
        title="Automated model comparison"
      >
        Selected algorithms are evaluated using
        shared cross-validation splits and the
        configured selection metric. Algorithms
        may be skipped or fail if dataset-specific
        training requirements are not satisfied.
      </Alert>

      <p className="text-xs leading-relaxed text-text-secondary">
        Deselecting an algorithm preserves its
        hyperparameter configuration. Only selected
        algorithms participate in model comparison.
      </p>
    </section>
  )
}
