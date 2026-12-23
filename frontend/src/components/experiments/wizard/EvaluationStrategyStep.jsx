
import { useId } from 'react'

import {
  ChartNoAxesCombined,
  RotateCcw,
} from 'lucide-react'

import { Alert } from '../../ui/Alert'
import { Badge } from '../../ui/Badge'
import { Button } from '../../ui/Button'
import { Input } from '../../ui/Input'
import { Select } from '../../ui/Select'

import {
  EXPERIMENT_LIMITS,
  SELECTION_METRIC_OPTIONS,
  SUPPORTED_MODELS,
  createDefaultTrainingConfig,
} from '../../../lib/experimentConfig'

import {
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'


// ============================================================
// Evaluation configuration
// ============================================================

const TRAINING_PATH = 'configuration.training'

const CV_PATH =
  `${TRAINING_PATH}.cross_validation`

const DEFAULTS =
  createDefaultTrainingConfig()

const METRIC_GUIDANCE = Object.freeze({
  accuracy:
    'Useful when classes have similar importance and representation. It can be misleading for highly imbalanced datasets.',

  precision_macro:
    'Useful when incorrect positive predictions are particularly costly and each class deserves equal importance.',

  recall_macro:
    'Useful when missing examples of any class is particularly costly.',

  f1_macro:
    'Balances precision and recall while giving equal importance to every class. A useful starting point for imbalanced classification.',

  f1_weighted:
    'Accounts for class support when averaging F1 scores. Performance on majority classes can have a greater influence.',

  balanced_accuracy:
    'Measures average class recall, reducing the influence of majority-class dominance.',
})


// ============================================================
// Configuration helpers
// ============================================================

function isValidFoldCount(value) {
  return (
    Number.isInteger(value) &&
    value >= EXPERIMENT_LIMITS.crossValidationMin &&
    value <= EXPERIMENT_LIMITS.crossValidationMax
  )
}


function isValidRandomState(value) {
  return (
    Number.isInteger(value) &&
    value >= EXPERIMENT_LIMITS.randomStateMin &&
    value <= EXPERIMENT_LIMITS.randomStateMax
  )
}


function getNumericInputValue(value) {
  return Number.isFinite(value)
    ? value
    : ''
}


function parseNumericInput(value) {
  if (value.trim() === '') {
    return null
  }

  const number = Number(value)

  return Number.isFinite(number)
    ? number
    : null
}


function getSelectedModelCount(selectedModels) {
  if (!Array.isArray(selectedModels)) {
    return 0
  }

  return SUPPORTED_MODELS.filter(
    (model) => selectedModels.includes(model),
  ).length
}


function getEstimatedTrainingRows(form, dataset) {
  if (
    !dataset ||
    dataset.id !== form?.dataset_id ||
    !Number.isSafeInteger(dataset.row_count) ||
    dataset.row_count <= 0
  ) {
    return null
  }

  const testSize =
    form?.configuration?.data_preparation
      ?.split?.test_size

  if (
    !Number.isFinite(testSize) ||
    testSize < EXPERIMENT_LIMITS.testSizeMin ||
    testSize > EXPERIMENT_LIMITS.testSizeMax
  ) {
    return null
  }

  return (
    dataset.row_count -
    Math.ceil(dataset.row_count * testSize)
  )
}


// ============================================================
// Model selection metric
// ============================================================

function MetricSelection({
  value,
  error,
  onChange,
  disabled,
}) {
  const headingId = useId()

  const selectedMetric =
    SELECTION_METRIC_OPTIONS.find(
      (metric) => metric.value === value,
    )

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4"
    >
      <div className="space-y-1">
        <h3
          id={headingId}
          className="text-base font-semibold text-text-primary"
        >
          Model selection metric
        </h3>

        <p className="text-sm text-text-secondary">
          Choose the metric used to rank successful
          classification algorithms.
        </p>
      </div>

      <Select
        name="selection_metric"
        label="Selection metric"
        placeholder="Select a metric"
        value={selectedMetric ? value : ''}
        error={error}
        required
        disabled={disabled}
        onChange={(event) => {
          if (
            !disabled &&
            SELECTION_METRIC_OPTIONS.some(
              (metric) =>
                metric.value === event.target.value,
            )
          ) {
            onChange(event.target.value)
          }
        }}
      >
        {SELECTION_METRIC_OPTIONS.map((metric) => (
          <option
            key={metric.value}
            value={metric.value}
          >
            {metric.label}
          </option>
        ))}
      </Select>

      {selectedMetric && (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-text-primary">
              {selectedMetric.label}
            </p>

            {value === DEFAULTS.selection_metric && (
              <Badge variant="primary">
                Default metric
              </Badge>
            )}
          </div>

          <p className="text-sm text-text-secondary">
            {selectedMetric.description}
          </p>

          <p className="text-sm leading-relaxed text-text-secondary">
            {METRIC_GUIDANCE[value]}
          </p>
        </div>
      )}

      <Alert
        variant="info"
        title="How models are ranked"
      >
        Successful algorithms are ranked by their
        mean cross-validation score. Higher scores
        are preferred, followed by lower standard
        deviation. Exact ties preserve the configured
        algorithm order.
      </Alert>
    </section>
  )
}


// ============================================================
// Cross-validation visualization
// ============================================================

function CrossValidationPreview({
  folds,
  selectedModelCount,
  estimatedTrainingRows,
}) {
  if (!isValidFoldCount(folds)) {
    return (
      <Alert
        variant="warning"
        title="Cross-validation preview unavailable"
      >
        Enter a valid fold count to preview the
        evaluation strategy.
      </Alert>
    )
  }

  const foldIndices =
    Array.from(
      { length: folds },
      (_, index) => index,
    )

  const plannedFits =
    selectedModelCount * folds

  const minimumClassSamples =
    folds * 2

  const insufficientRows =
    estimatedTrainingRows !== null &&
    estimatedTrainingRows < minimumClassSamples

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
      <div className="space-y-1">
        <h4 className="font-semibold text-text-primary">
          Cross-validation preview
        </h4>

        <p className="text-sm text-text-secondary">
          Each fold uses a different validation
          partition from the training dataset.
        </p>
      </div>

      <div
        role="img"
        aria-label={`${folds}-fold cross-validation with one validation partition per fold`}
        className="space-y-2"
      >
        {foldIndices.map((validationIndex) => (
          <div
            key={validationIndex}
            className="flex items-center gap-3"
          >
            <span className="w-14 shrink-0 text-xs text-text-secondary">
              Fold {validationIndex + 1}
            </span>

            <div className="flex min-w-0 flex-1 gap-1">
              {foldIndices.map((partitionIndex) => (
                <div
                  key={partitionIndex}
                  aria-hidden="true"
                  className={
                    partitionIndex === validationIndex
                      ? 'h-5 flex-1 rounded-sm bg-amber-400'
                      : 'h-5 flex-1 rounded-sm bg-primary'
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-text-secondary">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm bg-primary"
          />
          Training partition
        </div>

        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-3 rounded-sm bg-amber-400"
          />
          Validation partition
        </div>
      </div>

      <dl
        aria-label="Cross-validation statistics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      >
        <div className="rounded-lg border border-border p-3">
          <dt className="text-xs text-text-secondary">
            Approximate training fraction per fold
          </dt>

          <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatPercentage((folds - 1) / folds)}
          </dd>
        </div>

        <div className="rounded-lg border border-border p-3">
          <dt className="text-xs text-text-secondary">
            Approximate validation fraction per fold
          </dt>

          <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatPercentage(1 / folds)}
          </dd>
        </div>

        <div className="rounded-lg border border-border p-3">
          <dt className="text-xs text-text-secondary">
            Selected algorithms
          </dt>

          <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatNumber(selectedModelCount)}
          </dd>
        </div>

        <div className="rounded-lg border border-border p-3">
          <dt className="text-xs text-text-secondary">
            Planned cross-validation fits
          </dt>

          <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
            {formatNumber(plannedFits)}
          </dd>
        </div>

        {estimatedTrainingRows !== null && (
          <div className="rounded-lg border border-border p-3 sm:col-span-2">
            <dt className="text-xs text-text-secondary">
              Estimated training rows
            </dt>

            <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">
              {formatNumber(estimatedTrainingRows)}
            </dd>
          </div>
        )}
      </dl>

      <p className="text-xs leading-relaxed text-text-secondary">
        Planned fits assume that all selected
        algorithms are eligible and complete every
        fold. Skipped or failed candidates can reduce
        this count. Final model fitting is not included.
      </p>

      {insufficientRows && (
        <Alert
          variant="warning"
          title="Insufficient estimated training rows"
        >
          At least {minimumClassSamples} training
          samples are necessary for {folds}-fold
          stratified cross-validation with two classes.
          Consider reducing the fold count or using
          a larger dataset.
        </Alert>
      )}

      <Alert
        variant="info"
        title="Cross-validation feasibility"
      >
        Every class in the training partition must
        contain at least {folds} samples. Dataset
        size alone cannot guarantee feasibility.
        The backend checks the actual training class
        distribution before model comparison.
      </Alert>
    </div>
  )
}


// ============================================================
// Cross-validation configuration
// ============================================================

function CrossValidationSettings({
  config,
  errors,
  selectedModelCount,
  estimatedTrainingRows,
  onChange,
  disabled,
}) {
  const headingId = useId()

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4"
    >
      <div className="space-y-1">
        <h3
          id={headingId}
          className="text-base font-semibold text-text-primary"
        >
          Stratified cross-validation
        </h3>

        <p className="text-sm text-text-secondary">
          Compare algorithms using shared,
          reproducible folds from the training
          partition.
        </p>
      </div>

      {errors[CV_PATH] && (
        <Alert
          variant="danger"
          title="Invalid cross-validation configuration"
        >
          {errors[CV_PATH]}
        </Alert>
      )}

      <Input
        name="n_splits"
        label="Cross-validation folds"
        type="number"
        min={EXPERIMENT_LIMITS.crossValidationMin}
        max={EXPERIMENT_LIMITS.crossValidationMax}
        step={1}
        value={getNumericInputValue(config?.n_splits)}
        error={errors[`${CV_PATH}.n_splits`]}
        helperText="Choose between 2 and 10 folds. More folds generally increase computational cost."
        required
        disabled={disabled}
        onChange={(event) => {
          if (!disabled) {
            onChange(
              'n_splits',
              parseNumericInput(event.target.value),
            )
          }
        }}
      />

      <CrossValidationPreview
        folds={config?.n_splits}
        selectedModelCount={selectedModelCount}
        estimatedTrainingRows={estimatedTrainingRows}
      />
    </section>
  )
}


// ============================================================
// Reproducibility settings
// ============================================================

function RandomStateField({
  name,
  label,
  value,
  error,
  helperText,
  onChange,
  disabled,
}) {
  return (
    <Input
      name={name}
      label={label}
      type="number"
      min={EXPERIMENT_LIMITS.randomStateMin}
      max={EXPERIMENT_LIMITS.randomStateMax}
      step={1}
      value={getNumericInputValue(value)}
      error={error}
      helperText={helperText}
      required
      disabled={disabled}
      onChange={(event) => {
        if (!disabled) {
          onChange(
            parseNumericInput(event.target.value),
          )
        }
      }}
    />
  )
}


function ReproducibilitySettings({
  training,
  errors,
  onEvaluationChange,
  onCrossValidationChange,
  disabled,
}) {
  const headingId = useId()

  const validSeeds =
    isValidRandomState(training?.random_state) &&
    isValidRandomState(
      training?.cross_validation?.random_state,
    )

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4"
    >
      <div className="space-y-1">
        <h3
          id={headingId}
          className="text-base font-semibold text-text-primary"
        >
          Reproducibility
        </h3>

        <p className="text-sm text-text-secondary">
          Configure independent random seeds for
          estimator training and cross-validation.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RandomStateField
          name="training_random_state"
          label="Training random state"
          value={training?.random_state}
          error={errors[`${TRAINING_PATH}.random_state`]}
          helperText="Controls randomness for estimators that support a random state."
          disabled={disabled}
          onChange={(value) =>
            onEvaluationChange('random_state', value)
          }
        />

        <RandomStateField
          name="cv_random_state"
          label="Cross-validation random state"
          value={training?.cross_validation?.random_state}
          error={errors[`${CV_PATH}.random_state`]}
          helperText="Controls shuffled stratified fold generation."
          disabled={disabled}
          onChange={(value) =>
            onCrossValidationChange('random_state', value)
          }
        />
      </div>

      <div className="space-y-2 rounded-lg border border-border bg-surface p-4">
        <Badge variant={validSeeds ? 'success' : 'warning'}>
          {validSeeds
            ? 'Valid random seeds'
            : 'Review random seeds'}
        </Badge>

        <p className="text-sm leading-relaxed text-text-secondary">
          Fixed random seeds improve repeatability
          when the dataset, configuration, software
          versions and execution environment remain
          consistent. They do not guarantee identical
          results across all environments.
        </p>

        <p className="text-sm text-text-secondary">
          The train-test split has a separate random
          state configured in Data preparation.
        </p>
      </div>
    </section>
  )
}


// ============================================================
// Evaluation strategy wizard step
// ============================================================

export function EvaluationStrategyStep({
  form,
  errors = {},
  dataset = null,
  onEvaluationChange,
  onCrossValidationChange,
  disabled = false,
}) {
  const training =
    form?.configuration?.training

  const crossValidation =
    training?.cross_validation

  const selectedModelCount =
    getSelectedModelCount(
      training?.selected_models,
    )

  const estimatedTrainingRows =
    getEstimatedTrainingRows(form, dataset)

  const isDefaultConfiguration =
    training?.selection_metric ===
      DEFAULTS.selection_metric &&
    training?.random_state ===
      DEFAULTS.random_state &&
    crossValidation?.n_splits ===
      DEFAULTS.cross_validation.n_splits &&
    crossValidation?.random_state ===
      DEFAULTS.cross_validation.random_state

  function handleRestoreDefaults() {
    if (disabled || isDefaultConfiguration) {
      return
    }

    onEvaluationChange(
      'selection_metric',
      DEFAULTS.selection_metric,
    )

    onEvaluationChange(
      'random_state',
      DEFAULTS.random_state,
    )

    onCrossValidationChange(
      'n_splits',
      DEFAULTS.cross_validation.n_splits,
    )

    onCrossValidationChange(
      'random_state',
      DEFAULTS.cross_validation.random_state,
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-3 text-primary">
            <ChartNoAxesCombined
              aria-hidden="true"
              className="size-5"
            />
          </div>

          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-text-primary">
              Evaluation strategy
            </h2>

            <p className="text-sm leading-relaxed text-text-secondary">
              Configure model ranking,
              cross-validation and reproducibility.
            </p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          leftIcon={<RotateCcw className="size-4" />}
          disabled={disabled || isDefaultConfiguration}
          onClick={handleRestoreDefaults}
        >
          Restore defaults
        </Button>
      </div>

      {errors[TRAINING_PATH] && (
        <Alert
          variant="danger"
          title="Invalid training configuration"
        >
          {errors[TRAINING_PATH]}
        </Alert>
      )}

      <MetricSelection
        value={training?.selection_metric}
        error={errors[`${TRAINING_PATH}.selection_metric`]}
        disabled={disabled}
        onChange={(value) =>
          onEvaluationChange('selection_metric', value)
        }
      />

      <div className="border-t border-border" />

      <CrossValidationSettings
        config={crossValidation}
        errors={errors}
        selectedModelCount={selectedModelCount}
        estimatedTrainingRows={estimatedTrainingRows}
        onChange={onCrossValidationChange}
        disabled={disabled}
      />

      <div className="border-t border-border" />

      <ReproducibilitySettings
        training={training}
        errors={errors}
        onEvaluationChange={onEvaluationChange}
        onCrossValidationChange={onCrossValidationChange}
        disabled={disabled}
      />

      <Alert
        variant="info"
        title="Leakage-safe model evaluation"
      >
        Model comparison uses only the training
        partition. Preprocessing is fitted within
        each cross-validation training fold.
        The held-out test partition is reserved
        for final evaluation and does not participate
        in candidate ranking.
      </Alert>
    </div>
  )
}
