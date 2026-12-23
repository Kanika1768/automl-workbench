
import {
  SlidersHorizontal,
  Shuffle,
  RotateCcw,
} from 'lucide-react'

import { Input } from '../../ui/Input'
import { Select } from '../../ui/Select'
import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { Alert } from '../../ui/Alert'

import {
  EXPERIMENT_LIMITS,
  NUMERICAL_IMPUTATION_OPTIONS,
  CATEGORICAL_IMPUTATION_OPTIONS,
  NUMERICAL_SCALING_OPTIONS,
  createDefaultPreprocessingConfig,
  createDefaultSplitConfig,
} from '../../../lib/experimentConfig'

import {
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'


// ==========================================================
// Validation paths
// ==========================================================

const PREPROCESSING_PATH =
  'configuration.data_preparation.preprocessing'

const SPLIT_PATH =
  'configuration.data_preparation.split'


// ==========================================================
// Strategy descriptions
// ==========================================================

const NUMERICAL_IMPUTATION_DESCRIPTIONS = {
  mean:
    'Replace missing numerical values with the arithmetic mean of the training feature.',

  median:
    'Replace missing numerical values with the median, reducing sensitivity to extreme values.',
}

const CATEGORICAL_IMPUTATION_DESCRIPTIONS = {
  most_frequent:
    'Replace missing categorical values with the most frequently occurring training category.',

  constant:
    'Replace missing categorical values with a fixed value supplied below.',
}

const SCALING_DESCRIPTIONS = {
  standard:
    'Center numerical features around zero and scale them using their standard deviation.',

  minmax:
    'Scale numerical training features into the range from zero to one.',

  robust:
    'Scale numerical features using the median and interquartile range to reduce sensitivity to outliers.',

  none:
    'Preserve the original numerical feature scales after imputation.',
}


// ==========================================================
// Numeric input helpers
// ==========================================================

function parseNumericInput(value) {
  if (value.trim() === '') {
    return null
  }

  const number = Number(value)

  return Number.isFinite(number)
    ? number
    : null
}

function getNumericInputValue(value) {
  return Number.isFinite(value)
    ? value
    : ''
}

function getTestPercentage(testSize) {
  if (!Number.isFinite(testSize)) {
    return ''
  }

  return Number(
    (testSize * 100).toPrecision(15),
  )
}

function isValidTestSize(testSize) {
  return (
    Number.isFinite(testSize) &&
    testSize >= EXPERIMENT_LIMITS.testSizeMin &&
    testSize <= EXPERIMENT_LIMITS.testSizeMax
  )
}


// ==========================================================
// Shared section heading
// ==========================================================

function PreparationSectionHeading({
  title,
  description,
  icon: Icon,
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon
          aria-hidden="true"
          className="h-5 w-5"
        />
      </div>

      <div className="min-w-0">
        <h3 className="font-semibold text-text-primary">
          {title}
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-text-secondary">
          {description}
        </p>
      </div>
    </div>
  )
}


// ==========================================================
// Reusable strategy selector
// ==========================================================

function StrategySelect({
  name,
  label,
  value,
  options,
  descriptions,
  onChange,
  error,
  disabled,
}) {
  const supported =
    options.some(
      (option) => option.value === value,
    )

  return (
    <Select
      name={name}
      label={label}
      value={supported ? value : ''}
      placeholder="Select a strategy"
      onChange={(event) => {
        onChange(event.target.value)
      }}
      required
      disabled={disabled}
      error={error}
      helperText={
        supported
          ? descriptions[value]
          : 'Select a supported preprocessing strategy.'
      }
    >
      {options.map((option) => (
        <option
          key={option.value}
          value={option.value}
        >
          {option.label}
        </option>
      ))}
    </Select>
  )
}


// ==========================================================
// Missing-value imputation
// ==========================================================

function ImputationConfiguration({
  preprocessing,
  errors,
  onFieldChange,
  disabled,
}) {
  const fillValue =
    preprocessing.categorical_fill_value

  const fillLength =
    typeof fillValue === 'string'
      ? Array.from(fillValue).length
      : 0

  const usesConstant =
    preprocessing.categorical_imputation ===
    'constant'

  return (
    <section className="space-y-5">
      <div>
        <h4 className="font-medium text-text-primary">
          Missing-value handling
        </h4>

        <p className="mt-1 text-sm leading-relaxed text-text-secondary">
          Configure how missing values in
          numerical, categorical and boolean
          input features are handled.
        </p>
      </div>

      <StrategySelect
        name="numerical_imputation"
        label="Numerical imputation"
        value={
          preprocessing.numerical_imputation
        }
        options={
          NUMERICAL_IMPUTATION_OPTIONS
        }
        descriptions={
          NUMERICAL_IMPUTATION_DESCRIPTIONS
        }
        onChange={(value) => {
          onFieldChange(
            'numerical_imputation',
            value,
          )
        }}
        error={
          errors[
            `${PREPROCESSING_PATH}.numerical_imputation`
          ]
        }
        disabled={disabled}
      />

      <StrategySelect
        name="categorical_imputation"
        label="Categorical imputation"
        value={
          preprocessing.categorical_imputation
        }
        options={
          CATEGORICAL_IMPUTATION_OPTIONS
        }
        descriptions={
          CATEGORICAL_IMPUTATION_DESCRIPTIONS
        }
        onChange={(value) => {
          onFieldChange(
            'categorical_imputation',
            value,
          )
        }}
        error={
          errors[
            `${PREPROCESSING_PATH}.categorical_imputation`
          ]
        }
        disabled={disabled}
      />

      <div className="space-y-3 rounded-lg border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-text-primary">
            Constant replacement
          </p>

          <Badge
            variant={
              usesConstant
                ? 'primary'
                : 'neutral'
            }
          >
            {usesConstant
              ? 'Active'
              : 'Inactive'}
          </Badge>
        </div>

        <Input
          name="categorical_fill_value"
          label="Categorical fill value"
          value={fillValue ?? ''}
          placeholder="__MISSING__"
          onChange={(event) => {
            onFieldChange(
              'categorical_fill_value',
              event.target.value,
            )
          }}
          required
          disabled={disabled}
          error={
            errors[
              `${PREPROCESSING_PATH}.categorical_fill_value`
            ]
          }
          helperText={
            `${fillLength}/${EXPERIMENT_LIMITS.categoricalFillMaxLength} characters. ` +
            (
              usesConstant
                ? 'Used to replace missing categorical values.'
                : 'Used only when constant imputation is selected. A valid value is required by the configuration schema.'
            )
          }
        />
      </div>

      <Alert
        variant="info"
        title="Target values are not imputed"
      >
        These strategies apply to input features.
        Classification targets containing missing
        values are rejected during data preparation.
      </Alert>
    </section>
  )
}


// ==========================================================
// Numerical scaling
// ==========================================================

function ScalingConfiguration({
  preprocessing,
  errors,
  onFieldChange,
  disabled,
}) {
  return (
    <section className="space-y-4 border-t border-border pt-6">
      <div>
        <h4 className="font-medium text-text-primary">
          Numerical feature scaling
        </h4>

        <p className="mt-1 text-sm leading-relaxed text-text-secondary">
          Configure the transformation applied
          to numerical input features after
          missing-value imputation.
        </p>
      </div>

      <StrategySelect
        name="numerical_scaling"
        label="Numerical scaling"
        value={
          preprocessing.numerical_scaling
        }
        options={
          NUMERICAL_SCALING_OPTIONS
        }
        descriptions={
          SCALING_DESCRIPTIONS
        }
        onChange={(value) => {
          onFieldChange(
            'numerical_scaling',
            value,
          )
        }}
        error={
          errors[
            `${PREPROCESSING_PATH}.numerical_scaling`
          ]
        }
        disabled={disabled}
      />

      <p className="text-sm leading-relaxed text-text-secondary">
        Scaling is particularly useful for
        distance-based and regularized models,
        including K-Nearest Neighbors,
        Support Vector Machines and
        Logistic Regression.
      </p>
    </section>
  )
}


// ==========================================================
// Automatic categorical encoding
// ==========================================================

function AutomaticEncoding() {
  return (
    <section className="space-y-3 border-t border-border pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium text-text-primary">
          Categorical encoding
        </h4>

        <Badge variant="primary">
          Automatic
        </Badge>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-background p-4">
        <p className="font-medium text-text-primary">
          One-hot encoding
        </p>

        <p className="text-sm leading-relaxed text-text-secondary">
          Categorical and boolean input features
          are automatically encoded after
          missing-value imputation.
        </p>

        <ul className="list-disc space-y-2 pl-5 text-sm text-text-secondary">
          <li>
            Sparse encoded feature representation.
          </li>

          <li>
            Maximum 100 encoded categories
            per categorical feature.
          </li>

          <li>
            Previously unseen categories are
            handled using the encoder's
            infrequent-category strategy.
          </li>
        </ul>
      </div>
    </section>
  )
}


// ==========================================================
// Preprocessing section
// ==========================================================

function PreprocessingConfiguration({
  preprocessing,
  errors,
  onFieldChange,
  disabled,
}) {
  return (
    <section className="space-y-6">
      <PreparationSectionHeading
        title="Feature preprocessing"
        description="Configure the transformations used by the machine learning pipeline."
        icon={SlidersHorizontal}
      />

      {errors[PREPROCESSING_PATH] && (
        <Alert
          variant="danger"
          title="Invalid preprocessing configuration"
        >
          {errors[PREPROCESSING_PATH]}
        </Alert>
      )}

      <ImputationConfiguration
        preprocessing={preprocessing}
        errors={errors}
        onFieldChange={onFieldChange}
        disabled={disabled}
      />

      <ScalingConfiguration
        preprocessing={preprocessing}
        errors={errors}
        onFieldChange={onFieldChange}
        disabled={disabled}
      />

      <AutomaticEncoding />
    </section>
  )
}


// ==========================================================
// Split visualization
// ==========================================================

function SplitDistribution({
  testSize,
  dataset,
}) {
  if (!isValidTestSize(testSize)) {
    return (
      <Alert
        variant="warning"
        title="Split preview unavailable"
      >
        Enter a valid test set percentage
        between 10% and 40%.
      </Alert>
    )
  }

  const trainSize = 1 - testSize

  const rowCount = dataset?.row_count

  const hasRowCount =
    Number.isSafeInteger(rowCount) &&
    rowCount > 0

  const testRows = hasRowCount
    ? Math.ceil(rowCount * testSize)
    : null

  const trainRows = hasRowCount
    ? rowCount - testRows
    : null

  return (
    <div className="space-y-4 rounded-lg border border-border bg-background p-4">
      <dl
        aria-label="Train-test distribution"
        className="grid grid-cols-2 gap-4"
      >
        <div>
          <dt className="text-sm text-text-secondary">
            Training set
          </dt>

          <dd className="mt-1 text-2xl font-semibold tabular-nums text-primary">
            {formatPercentage(trainSize)}
          </dd>

          {hasRowCount && (
            <dd className="mt-1 text-xs text-text-secondary">
              {formatNumber(trainRows)}
              {' estimated rows'}
            </dd>
          )}
        </div>

        <div>
          <dt className="text-sm text-text-secondary">
            Testing set
          </dt>

          <dd className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">
            {formatPercentage(testSize)}
          </dd>

          {hasRowCount && (
            <dd className="mt-1 text-xs text-text-secondary">
              {formatNumber(testRows)}
              {' estimated rows'}
            </dd>
          )}
        </div>
      </dl>

      <div
        role="img"
        aria-label={
          `Training set ${formatPercentage(trainSize)}, ` +
          `testing set ${formatPercentage(testSize)}`
        }
        className="flex h-5 overflow-hidden rounded-full bg-border"
      >
        <div
          className="bg-primary"
          style={{
            width: `${trainSize * 100}%`,
          }}
        />

        <div
          className="bg-primary/30"
          style={{
            width: `${testSize * 100}%`,
          }}
        />
      </div>

      {hasRowCount && (
        <p className="text-xs leading-relaxed text-text-secondary">
          Estimated partition sizes use the
          dataset row count and the backend's
          test-size rounding rule. Actual split
          feasibility depends on target class
          distribution.
        </p>
      )}
    </div>
  )
}


// ==========================================================
// Train-test split configuration
// ==========================================================

function SplitConfiguration({
  split,
  dataset,
  errors,
  onFieldChange,
  disabled,
}) {
  return (
    <section className="space-y-5 border-t border-border pt-6">
      <PreparationSectionHeading
        title="Train-test split"
        description="Reserve a holdout partition for evaluating trained classification models."
        icon={Shuffle}
      />

      {errors[SPLIT_PATH] && (
        <Alert
          variant="danger"
          title="Invalid split configuration"
        >
          {errors[SPLIT_PATH]}
        </Alert>
      )}

      <SplitDistribution
        testSize={split.test_size}
        dataset={dataset}
      />

      <div className="grid gap-5 md:grid-cols-2">
        <Input
          name="test_size"
          type="number"
          label="Test set percentage"
          value={
            getTestPercentage(split.test_size)
          }
          min={
            EXPERIMENT_LIMITS.testSizeMin * 100
          }
          max={
            EXPERIMENT_LIMITS.testSizeMax * 100
          }
          step="any"
          onChange={(event) => {
            const percentage =
              parseNumericInput(
                event.target.value,
              )

            onFieldChange(
              'test_size',
              percentage === null
                ? null
                : percentage / 100,
            )
          }}
          required
          disabled={disabled}
          error={
            errors[`${SPLIT_PATH}.test_size`]
          }
          helperText="Choose between 10% and 40% of the dataset for testing."
        />

        <Input
          name="split_random_state"
          type="number"
          label="Split random state"
          value={
            getNumericInputValue(
              split.random_state,
            )
          }
          min={
            EXPERIMENT_LIMITS.randomStateMin
          }
          max={
            EXPERIMENT_LIMITS.randomStateMax
          }
          step={1}
          onChange={(event) => {
            onFieldChange(
              'random_state',
              parseNumericInput(
                event.target.value,
              ),
            )
          }}
          required
          disabled={disabled}
          error={
            errors[`${SPLIT_PATH}.random_state`]
          }
          helperText="Integer from 0 to 4,294,967,295. A fixed seed supports reproducible splitting."
        />
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-medium text-text-primary">
            Stratified sampling
          </p>

          <Badge variant="success">
            Enabled
          </Badge>
        </div>

        <p className="text-sm leading-relaxed text-text-secondary">
          The backend shuffles and stratifies
          the dataset using the target labels
          to approximately preserve class
          proportions across both partitions.
        </p>

        <p className="text-sm leading-relaxed text-text-secondary">
          Both partitions must contain every
          target class. Datasets with insufficient
          class samples may require a different
          test size or additional data.
        </p>
      </div>
    </section>
  )
}


// ==========================================================
// Data preparation step
// ==========================================================

export function DataPreparationStep({
  form,
  errors = {},
  dataset = null,
  onPreprocessingChange,
  onSplitChange,
  disabled = false,
}) {
  const preparation =
    form.configuration.data_preparation

  const preprocessing =
    preparation.preprocessing

  const split =
    preparation.split

  const matchingDataset =
    form.dataset_id &&
    dataset?.id === form.dataset_id
      ? dataset
      : null

  const defaultPreprocessing =
    createDefaultPreprocessingConfig()

  const defaultSplit =
    createDefaultSplitConfig()

  const hasDefaultPreprocessing =
    Object.entries(defaultPreprocessing)
      .every(
        ([field, value]) =>
          preprocessing[field] === value,
      )

  const hasDefaultSplit =
    Object.entries(defaultSplit)
      .every(
        ([field, value]) =>
          split[field] === value,
      )

  const hasDefaultConfiguration =
    hasDefaultPreprocessing &&
    hasDefaultSplit

  function restoreDefaults() {
    if (disabled) {
      return
    }

    for (
      const [field, value] of
      Object.entries(defaultPreprocessing)
    ) {
      onPreprocessingChange(field, value)
    }

    for (
      const [field, value] of
      Object.entries(defaultSplit)
    ) {
      onSplitChange(field, value)
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary">
          Configure preprocessing and
          reproducible dataset partitioning.
        </p>

        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled ||
            hasDefaultConfiguration
          }
          leftIcon={
            <RotateCcw className="h-4 w-4" />
          }
          onClick={restoreDefaults}
        >
          Restore defaults
        </Button>
      </div>

      <PreprocessingConfiguration
        preprocessing={preprocessing}
        errors={errors}
        onFieldChange={onPreprocessingChange}
        disabled={disabled}
      />

      <SplitConfiguration
        split={split}
        dataset={matchingDataset}
        errors={errors}
        onFieldChange={onSplitChange}
        disabled={disabled}
      />

      <Alert
        variant="info"
        title="Preventing data leakage"
      >
        Preprocessing statistics must be learned
        from training data only, including the
        training portion of each cross-validation
        fold. The holdout test set must not
        influence preprocessing or model selection.
      </Alert>
    </div>
  )
}
