
import { useId, useState } from 'react'

import {
  Settings2,
  RotateCcw,
} from 'lucide-react'

import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { Input } from '../../ui/Input'
import { Select } from '../../ui/Select'
import { Alert } from '../../ui/Alert'

import { cn } from '../../../lib/cn'

import {
  MODEL_OPTIONS,
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
} from '../../../lib/experimentConfig'


// ============================================================
// Configuration paths
// ============================================================

const HYPERPARAMETER_PATH =
  'configuration.training.hyperparameters'


// ============================================================
// Hyperparameter explanations
// ============================================================

const PARAMETER_GUIDANCE = Object.freeze({
  C:
    'Smaller values apply stronger regularization.',

  max_iter:
    'Maximum number of optimization iterations.',

  class_weight:
    'Balanced weighting adjusts class weights inversely to class frequencies.',

  n_neighbors:
    'Number of nearby training observations used for classification.',

  weights:
    'Controls how neighboring observations contribute to predictions.',

  p:
    'Use 1 for Manhattan distance or 2 for Euclidean distance.',

  criterion:
    'Measures the quality of candidate decision-tree splits.',

  max_depth:
    'Limits tree growth and helps control model complexity.',

  min_samples_split:
    'Minimum number of samples required to split an internal node.',

  min_samples_leaf:
    'Minimum number of samples required in a leaf node.',

  n_estimators:
    'Number of decision trees in the forest.',

  kernel:
    'Defines the transformation used to construct the decision boundary.',

  gamma:
    'Controls the influence of individual samples for RBF, polynomial and sigmoid kernels.',

  degree:
    'Polynomial degree. Used only when the polynomial kernel is selected.',
})


const OPTION_LABELS = Object.freeze({
  balanced: 'Balanced',
  uniform: 'Uniform',
  distance: 'Distance',
  gini: 'Gini impurity',
  entropy: 'Entropy',
  log_loss: 'Log loss',
  linear: 'Linear',
  rbf: 'Radial basis function (RBF)',
  poly: 'Polynomial',
  sigmoid: 'Sigmoid',
  scale: 'Scale',
  auto: 'Auto',
})


// ============================================================
// Value conversion helpers
// ============================================================

function getNumericInputValue(value) {
  if (
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return value
  }

  return ''
}


function parseNumericInput(rawValue) {
  if (rawValue.trim() === '') {
    return ''
  }

  const value = Number(rawValue)

  return Number.isFinite(value)
    ? value
    : ''
}


function getOptionLabel(value) {
  if (value === null) {
    return 'None'
  }

  return Object.hasOwn(OPTION_LABELS, value)
    ? OPTION_LABELS[value]
    : String(value)
}


function formatDefaultValue(value, field) {
  if (value === null) {
    return field === 'max_depth'
      ? 'Unlimited'
      : 'None'
  }

  return String(value)
}


function getNumericHelperText(
  definition,
  field,
) {
  return [
    PARAMETER_GUIDANCE[field],
    `Allowed range: ${definition.min}–${definition.max}.`,
    `Default: ${formatDefaultValue(
      definition.defaultValue,
      field,
    )}.`,
  ]
    .filter(Boolean)
    .join(' ')
}


// ============================================================
// Validation helpers
// ============================================================

function getModelErrorCount(
  errors,
  modelName,
) {
  const path =
    `${HYPERPARAMETER_PATH}.${modelName}`

  return Object.keys(errors).filter(
    (key) =>
      key === path ||
      key.startsWith(`${path}.`),
  ).length
}


// ============================================================
// Numerical hyperparameter control
// ============================================================

function NumericParameter({
  field,
  definition,
  value,
  onChange,
  error,
  disabled,
  label = definition.label,
}) {
  return (
    <Input
      name={field}
      label={label}
      type="number"
      min={definition.min}
      max={definition.max}
      step={
        definition.type === 'integer'
          ? 1
          : 'any'
      }
      value={getNumericInputValue(value)}
      onChange={(event) =>
        onChange(
          parseNumericInput(
            event.target.value,
          ),
        )
      }
      helperText={getNumericHelperText(
        definition,
        field,
      )}
      error={error}
      required
      disabled={disabled}
    />
  )
}


// ============================================================
// Enumerated hyperparameter control
// ============================================================

function OptionParameter({
  field,
  definition,
  value,
  onChange,
  error,
  disabled,
}) {
  const selectedIndex =
    definition.options.findIndex(
      (option) => option === value,
    )

  return (
    <Select
      name={field}
      label={definition.label}
      value={
        selectedIndex === -1
          ? ''
          : String(selectedIndex)
      }
      placeholder="Select an option"
      onChange={(event) => {
        const index = Number(
          event.target.value,
        )

        if (
          event.target.value !== '' &&
          Number.isInteger(index) &&
          index >= 0 &&
          index < definition.options.length
        ) {
          onChange(
            definition.options[index],
          )
        }
      }}
      helperText={[
        PARAMETER_GUIDANCE[field],
        `Default: ${formatDefaultValue(
          definition.defaultValue,
          field,
        )}.`,
      ]
        .filter(Boolean)
        .join(' ')}
      error={error}
      required
      disabled={disabled}
    >
      {definition.options.map(
        (option, index) => (
          <option
            key={index}
            value={String(index)}
          >
            {getOptionLabel(option)}
          </option>
        ),
      )}
    </Select>
  )
}


// ============================================================
// Nullable numerical hyperparameter control
// ============================================================

function NullableNumericParameter({
  field,
  definition,
  value,
  onChange,
  error,
  disabled,
}) {
  const unlimited = value === null

  return (
    <div className="space-y-3">
      <Select
        name={`${field}_mode`}
        label={`${definition.label} mode`}
        value={
          unlimited
            ? 'unlimited'
            : 'custom'
        }
        onChange={(event) => {
          if (
            event.target.value ===
            'unlimited'
          ) {
            onChange(null)
          } else if (
            event.target.value ===
            'custom'
          ) {
            onChange(definition.min)
          }
        }}
        helperText={
          PARAMETER_GUIDANCE[field]
        }
        error={
          unlimited
            ? error
            : undefined
        }
        disabled={disabled}
      >
        <option value="unlimited">
          Unlimited
        </option>

        <option value="custom">
          Custom limit
        </option>
      </Select>

      {unlimited ? (
        <p className="rounded-lg border border-border bg-surface p-3 text-xs leading-relaxed text-text-secondary">
          No explicit maximum depth is
          configured. Other stopping criteria
          still apply.
        </p>
      ) : (
        <NumericParameter
          field={field}
          definition={definition}
          value={value}
          onChange={onChange}
          error={error}
          disabled={disabled}
        />
      )}
    </div>
  )
}


// ============================================================
// Mixed numerical and enumerated control
// ============================================================

function MixedParameter({
  field,
  definition,
  value,
  onChange,
  error,
  disabled,
}) {
  const mode =
    definition.options.includes(value)
      ? value
      : 'custom'

  return (
    <div className="space-y-3">
      <Select
        name={`${field}_mode`}
        label={`${definition.label} mode`}
        value={mode}
        onChange={(event) => {
          const nextMode =
            event.target.value

          if (nextMode === 'custom') {
            onChange('')
          } else if (
            definition.options.includes(
              nextMode,
            )
          ) {
            onChange(nextMode)
          }
        }}
        helperText={
          PARAMETER_GUIDANCE[field]
        }
        error={
          mode === 'custom'
            ? undefined
            : error
        }
        disabled={disabled}
      >
        {definition.options.map(
          (option) => (
            <option
              key={option}
              value={option}
            >
              {getOptionLabel(option)}
            </option>
          ),
        )}

        <option value="custom">
          Custom numerical value
        </option>
      </Select>

      {mode === 'custom' && (
        <NumericParameter
          field={field}
          definition={definition}
          value={value}
          onChange={onChange}
          error={error}
          disabled={disabled}
        />
      )}

      {field === 'gamma' &&
        mode !== 'custom' && (
          <p className="rounded-lg border border-border bg-surface p-3 text-xs leading-relaxed text-text-secondary">
            {mode === 'scale'
              ? 'Scale calculates gamma from the number of transformed input features and their variance.'
              : 'Auto calculates gamma as the inverse of the number of transformed input features.'}
          </p>
        )}
    </div>
  )
}


// ============================================================
// Schema-driven parameter dispatcher
// ============================================================

function HyperparameterField(props) {
  const { definition } = props

  if (definition.type === 'select') {
    return <OptionParameter {...props} />
  }

  if (
    definition.type ===
    'number-or-select'
  ) {
    return <MixedParameter {...props} />
  }

  if (
    definition.type === 'integer' ||
    definition.type === 'number'
  ) {
    if (definition.nullable) {
      return (
        <NullableNumericParameter
          {...props}
        />
      )
    }

    return <NumericParameter {...props} />
  }

  return (
    <Alert
      variant="danger"
      title="Unsupported hyperparameter"
    >
      This hyperparameter definition
      cannot be displayed.
    </Alert>
  )
}


// ============================================================
// Algorithm navigation
// ============================================================

function AlgorithmSelector({
  activeModel,
  selectedModels,
  errors,
  onModelChange,
  disabled,
}) {
  return (
    <Select
      label="Algorithm to configure"
      name="active_model"
      value={activeModel}
      onChange={(event) =>
        onModelChange(event.target.value)
      }
      disabled={disabled}
      helperText="Configurations remain editable even when an algorithm is not selected for training."
    >
      {MODEL_OPTIONS.map((model) => {
        const selected =
          selectedModels.includes(
            model.value,
          )

        const errorCount =
          getModelErrorCount(
            errors,
            model.value,
          )

        return (
          <option
            key={model.value}
            value={model.value}
          >
            {model.label}
            {selected
              ? ' — Selected'
              : ' — Not selected'}
            {errorCount > 0
              ? ` (${errorCount} ${errorCount === 1 ? 'error' : 'errors'})`
              : ''}
          </option>
        )
      })}
    </Select>
  )
}


// ============================================================
// Individual model configuration panel
// ============================================================

function ModelParameterPanel({
  model,
  values,
  selected,
  errors,
  onParameterChange,
  onResetModel,
  disabled,
}) {
  const headingId = useId()

  const definitions =
    HYPERPARAMETER_DEFINITIONS[
      model.value
    ]

  const path =
    `${HYPERPARAMETER_PATH}.${model.value}`

  const errorCount =
    getModelErrorCount(
      errors,
      model.value,
    )

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-5 rounded-xl border border-border bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h4
            id={headingId}
            className="font-semibold text-text-primary"
          >
            {model.label}
          </h4>

          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                selected
                  ? 'primary'
                  : 'neutral'
              }
            >
              {selected
                ? 'Selected for training'
                : 'Not selected for training'}
            </Badge>

            <Badge variant="outline">
              {Object.keys(definitions).length} hyperparameters
            </Badge>

            {errorCount > 0 && (
              <Badge variant="danger">
                {errorCount} {errorCount === 1
                  ? 'error'
                  : 'errors'}
              </Badge>
            )}
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          leftIcon={
            <RotateCcw className="h-4 w-4" />
          }
          onClick={() => {
            if (!disabled) {
                onResetModel(model.value)
            }
        }}
        >
          Reset defaults
        </Button>
      </div>

      {!selected && (
        <Alert
          variant="info"
          title="Algorithm not selected"
        >
          This configuration is preserved
          but will not be used for training
          unless the algorithm is selected.
          Its hyperparameters must still
          satisfy configuration validation.
        </Alert>
      )}

      {errors[path] && (
        <Alert
          variant="danger"
          title="Invalid model configuration"
        >
          {errors[path]}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {Object.entries(definitions).map(
          ([field, definition]) => (
            <HyperparameterField
              key={`${model.value}.${field}`}
              field={field}
              definition={definition}
              value={values?.[field]}
              error={
                errors[`${path}.${field}`]
              }
              disabled={disabled}
              onChange={(value) => {
                if (!disabled) {
                    onParameterChange(
                        model.value,
                        field,
                        value,
                    )
                }
            }}            
            />
          ),
        )}
      </div>

      {model.value === 'svm' && (
        <p className="text-xs leading-relaxed text-text-secondary">
          Gamma is relevant to RBF,
          polynomial and sigmoid kernels.
          Polynomial degree is relevant
          only to the polynomial kernel.
          All configured values are
          preserved when switching kernels.
        </p>
      )}
    </section>
  )
}


// ============================================================
// Hyperparameter validation summary
// ============================================================

function HyperparameterErrorSummary({
  errors,
  selectedModels,
  onModelChange,
  disabled,
}) {
  const invalidModels =
    MODEL_OPTIONS.filter(
      (model) =>
        getModelErrorCount(
          errors,
          model.value,
        ) > 0,
    )

  if (
    invalidModels.length === 0 &&
    !errors[HYPERPARAMETER_PATH]
  ) {
    return null
  }

  return (
    <Alert
      variant="danger"
      title="Review hyperparameter configuration"
    >
      <div className="space-y-3">
        {errors[HYPERPARAMETER_PATH] && (
          <p>
            {errors[HYPERPARAMETER_PATH]}
          </p>
        )}

        {invalidModels.length > 0 && (
          <>
            <p>
              Correct the following model
              configurations before continuing.
            </p>

            <div className="flex flex-wrap gap-2">
              {invalidModels.map(
                (model) => (
                  <Button
                    key={model.value}
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    onClick={() =>
                      onModelChange(
                        model.value,
                      )
                    }
                  >
                    {model.label}
                    {' · '}
                    {getModelErrorCount(
                      errors,
                      model.value,
                    )}
                    {!selectedModels.includes(
                      model.value,
                    ) && ' · Not selected'}
                  </Button>
                ),
              )}
            </div>
          </>
        )}
      </div>
    </Alert>
  )
}


// ============================================================
// Main hyperparameter configuration component
// ============================================================

export function ModelHyperparameters({
  hyperparameters,
  selectedModels = [],
  errors = {},
  onParameterChange,
  onResetModel,
  disabled = false,
}) {
  const headingId = useId()

  const selection =
    Array.isArray(selectedModels)
      ? selectedModels
      : []

  const [activeModel, setActiveModel] =
    useState(
      () =>
        SUPPORTED_MODELS.find(
          (modelName) =>
            selection.includes(modelName),
        ) ?? SUPPORTED_MODELS[0],
    )

  const model = MODEL_OPTIONS.find(
    (option) =>
      option.value === activeModel,
  )

  function handleModelChange(modelName) {
    if (
      !disabled &&
      SUPPORTED_MODELS.includes(modelName)
    ) {
      setActiveModel(modelName)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        'min-w-0 space-y-5',
        'border-t border-border pt-6',
      )}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Settings2
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>

        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-base font-semibold text-text-primary"
          >
            Algorithm hyperparameters
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            Customize algorithm-specific
            settings or use the default
            configuration as a starting point.
          </p>
        </div>
      </div>

      <HyperparameterErrorSummary
        errors={errors}
        selectedModels={selection}
        onModelChange={handleModelChange}
        disabled={disabled}
      />

      <AlgorithmSelector
        activeModel={activeModel}
        selectedModels={selection}
        errors={errors}
        onModelChange={handleModelChange}
        disabled={disabled}
      />

      <ModelParameterPanel
        key={activeModel}
        model={model}
        values={
          hyperparameters?.[activeModel]
        }
        selected={
          selection.includes(activeModel)
        }
        errors={errors}
        onParameterChange={
          onParameterChange
        }
        onResetModel={onResetModel}
        disabled={disabled}
      />

      <Alert
        variant="info"
        title="Configuration and training feasibility"
      >
        Valid hyperparameter values do not
        guarantee successful training.
        Dataset size, class distribution,
        cross-validation folds and algorithm
        resource requirements are checked
        during training.
      </Alert>
    </section>
  )
}
