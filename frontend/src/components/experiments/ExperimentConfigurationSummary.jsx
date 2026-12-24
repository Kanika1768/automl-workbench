
import {
  Database,
  SlidersHorizontal,
  ChartPie,
  BrainCircuit,
  Target,
} from 'lucide-react'

import { Badge } from '../ui/Badge'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  EXPERIMENT_LIMITS,
  createDefaultOptimizationConfig,
  HYPERPARAMETER_DEFINITIONS,
  NUMERICAL_IMPUTATION_OPTIONS,
  CATEGORICAL_IMPUTATION_OPTIONS,
  NUMERICAL_SCALING_OPTIONS,
  getModelLabel,
  getSelectionMetricLabel,
} from '../../lib/experimentConfig'

import {
  formatNumber,
  formatPercentage,
} from '../../lib/formatters'


// ============================================================
// Presentation helpers
// ============================================================

function displayValue(value) {
  if (typeof value === 'string') {
    return value.trim() ? value : '—'
  }

  if (
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return String(value)
  }

  return '—'
}


function getOptionLabel(options, value) {
  return options.find(
    (option) => option.value === value,
  )?.label ?? '—'
}


function formatHyperparameterValue(name, value) {
  if (value === null) {
    if (name === 'max_depth') {
      return 'Unlimited'
    }

    if (name === 'class_weight') {
      return 'None'
    }
  }

  return displayValue(value)
}


function ConfigurationField({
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


function SummaryCard({
  title,
  description,
  icon: Icon,
  children,
  className,
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
          >
            <Icon className="h-5 w-5" />
          </div>

          <div className="min-w-0 space-y-1">
            <CardTitle as="h3">
              {title}
            </CardTitle>

            <CardDescription>
              {description}
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        {children}
      </CardContent>
    </Card>
  )
}


// ============================================================
// Feature selection summary
// ============================================================

function FeatureSelectionSummary({
  featureSelection,
  dataset,
}) {
  const targetColumn =
    featureSelection?.target_column

  const excludedColumns =
    Array.isArray(
      featureSelection?.excluded_columns,
    )
      ? featureSelection.excluded_columns
      : null

  const columnNames =
    Array.isArray(dataset?.column_names)
      ? dataset.column_names
      : null

  const canCalculateFeatures =
    columnNames !== null &&
    excludedColumns !== null &&
    columnNames.includes(targetColumn) &&
    excludedColumns.every(
      (column) => columnNames.includes(column),
    ) &&
    !excludedColumns.includes(targetColumn) &&
    new Set(excludedColumns).size ===
      excludedColumns.length

  const featureCount = canCalculateFeatures
    ? columnNames.filter(
        (column) =>
          column !== targetColumn &&
          !excludedColumns.includes(column),
      ).length
    : null

  return (
    <SummaryCard
      title="Feature selection"
      description="Target variable and input features used for classification."
      icon={Database}
      className="min-w-0"
    >
      <dl className="space-y-5">
        <ConfigurationField label="Dataset">
          {displayValue(dataset?.name)}
        </ConfigurationField>

        <ConfigurationField label="Target column">
          {displayValue(targetColumn)}
        </ConfigurationField>

        <ConfigurationField label="Input features">
          {featureCount === null
            ? '—'
            : formatNumber(featureCount)}
        </ConfigurationField>

        <ConfigurationField label="Excluded columns">
          {excludedColumns === null ? (
            '—'
          ) : excludedColumns.length === 0 ? (
            'None'
          ) : (
            <ul
              aria-label="Excluded columns"
              className="flex flex-wrap gap-2"
            >
              {excludedColumns.map(
                (column, index) => (
                  <li
                    key={`${column}-${index}`}
                    className="min-w-0 max-w-full"
                  >
                    <Badge
                      variant="outline"
                      className="max-w-full break-all"
                    >
                      {displayValue(column)}
                    </Badge>
                  </li>
                ),
              )}
            </ul>
          )}
        </ConfigurationField>
      </dl>
    </SummaryCard>
  )
}


// ============================================================
// Preprocessing summary
// ============================================================

function PreprocessingSummary({
  preprocessing,
}) {
  return (
    <SummaryCard
      title="Preprocessing"
      description="Missing-value handling and numerical feature transformation."
      icon={SlidersHorizontal}
      className="min-w-0"
    >
      <dl className="space-y-5">
        <ConfigurationField label="Numerical imputation">
          {getOptionLabel(
            NUMERICAL_IMPUTATION_OPTIONS,
            preprocessing?.numerical_imputation,
          )}
        </ConfigurationField>

        <ConfigurationField label="Categorical imputation">
          {getOptionLabel(
            CATEGORICAL_IMPUTATION_OPTIONS,
            preprocessing?.categorical_imputation,
          )}
        </ConfigurationField>

        <ConfigurationField label="Numerical scaling">
          {getOptionLabel(
            NUMERICAL_SCALING_OPTIONS,
            preprocessing?.numerical_scaling,
          )}
        </ConfigurationField>

        {preprocessing?.categorical_imputation ===
          'constant' && (
          <ConfigurationField label="Categorical fill value">
            <span className="whitespace-pre-wrap break-all font-mono">
              {displayValue(
                preprocessing.categorical_fill_value,
              )}
            </span>
          </ConfigurationField>
        )}
      </dl>
    </SummaryCard>
  )
}


// ============================================================
// Train-test split summary
// ============================================================

function DataSplitSummary({ split }) {
  const testSize = split?.test_size

  const validSplit =
    typeof testSize === 'number' &&
    Number.isFinite(testSize) &&
    testSize >= EXPERIMENT_LIMITS.testSizeMin &&
    testSize <= EXPERIMENT_LIMITS.testSizeMax

  const trainingSize = validSplit
    ? 1 - testSize
    : null

  return (
    <SummaryCard
      title="Data splitting"
      description="Configured training and held-out testing proportions."
      icon={ChartPie}
      className="min-w-0"
    >
      <div className="space-y-5">
        {validSplit ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-xs text-text-secondary">
                  Training set
                </p>

                <p className="text-xl font-semibold text-text-primary">
                  {formatPercentage(trainingSize)}
                </p>
              </div>

              <div className="space-y-1 text-right">
                <p className="text-xs text-text-secondary">
                  Testing set
                </p>

                <p className="text-xl font-semibold text-text-primary">
                  {formatPercentage(testSize)}
                </p>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="flex h-3 overflow-hidden rounded-full bg-background"
            >
              <div
                className="bg-primary"
                style={{
                  width: `${trainingSize * 100}%`,
                }}
              />

              <div
                className="bg-primary/25"
                style={{
                  width: `${testSize * 100}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-text-secondary">
            Split configuration unavailable.
          </p>
        )}

        <dl>
          <ConfigurationField label="Split random state">
            {displayValue(split?.random_state)}
          </ConfigurationField>
        </dl>
      </div>
    </SummaryCard>
  )
}


// ============================================================
// Individual model hyperparameters
// ============================================================

function ModelHyperparameterSummary({
  modelName,
  hyperparameters,
}) {
  const definitions =
    typeof modelName === 'string' &&
    Object.hasOwn(
      HYPERPARAMETER_DEFINITIONS,
      modelName,
    )
      ? HYPERPARAMETER_DEFINITIONS[modelName]
      : null

  return (
    <div className="min-w-0 space-y-4 rounded-lg border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="break-words text-sm font-semibold text-text-primary">
          {getModelLabel(modelName)}
        </h4>

        <Badge variant="primary">
          Selected
        </Badge>
      </div>

      {definitions === null ? (
        <p className="text-sm text-text-secondary">
          Hyperparameter definitions unavailable.
        </p>
      ) : (
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Object.entries(definitions).map(
            ([name, definition]) => (
              <ConfigurationField
                key={name}
                label={definition.label}
              >
                {formatHyperparameterValue(
                  name,
                  hyperparameters?.[name],
                )}
              </ConfigurationField>
            ),
          )}
        </dl>
      )}
    </div>
  )
}


// ============================================================
// Optimization configuration summary
// ============================================================

function OptimizationSummary({
  training,
  selectedModels,
}) {
  const optimization =
    training?.optimization === undefined && training
      ? createDefaultOptimizationConfig()
      : training?.optimization

  const enabled = optimization?.enabled

  const trials = optimization?.n_trials

  const timeout = optimization?.timeout_seconds

  const validTrials =
    Number.isInteger(trials) &&
    trials >= EXPERIMENT_LIMITS.optimizationTrialsMin &&
    trials <= EXPERIMENT_LIMITS.optimizationTrialsMax

  const validTimeout =
    Number.isInteger(timeout) &&
    timeout >= EXPERIMENT_LIMITS.optimizationTimeoutMin &&
    timeout <= EXPERIMENT_LIMITS.optimizationTimeoutMax

  const validModels =
    Array.isArray(training?.selected_models) &&
    selectedModels.length >= EXPERIMENT_LIMITS.selectedModelsMin &&
    selectedModels.length <= EXPERIMENT_LIMITS.selectedModelsMax &&
    new Set(selectedModels).size ===
      selectedModels.length &&
    selectedModels.every(
      (modelName) =>
        typeof modelName === 'string' &&
        Object.hasOwn(
          HYPERPARAMETER_DEFINITIONS,
          modelName,
        ),
    )

  const maximumTrials =
    enabled === false
      ? 0
      : enabled === true &&
          validTrials &&
          validModels
        ? selectedModels.length * trials
        : null

  return (
    <div className="min-w-0 space-y-4 rounded-lg border border-border bg-background p-4">
      <dl
        aria-label="Optimization configuration summary"
        className="grid grid-cols-1 gap-5 sm:grid-cols-2"
      >
        <ConfigurationField label="Training strategy">
          {enabled === true
            ? 'Optimized'
            : enabled === false
              ? 'Standard'
              : '—'}
        </ConfigurationField>

        <ConfigurationField label="Trials per algorithm">
          {validTrials
            ? formatNumber(trials)
            : '—'}
        </ConfigurationField>

        <ConfigurationField label="Search timeout per algorithm">
          {validTimeout
            ? `${formatNumber(timeout)} seconds`
            : '—'}
        </ConfigurationField>

        <ConfigurationField label="Maximum additional trials">
          {maximumTrials === null
            ? '—'
            : formatNumber(maximumTrials)}
        </ConfigurationField>
      </dl>

      {enabled === true && (
        <p className="border-t border-border pt-3 text-xs leading-relaxed text-text-secondary">
          Search timeouts are soft limits checked
          between trials. Baseline evaluation and
          final model fitting are not included in
          the search timeout.
        </p>
      )}

      {enabled === false && (
        <p className="border-t border-border pt-3 text-xs leading-relaxed text-text-secondary">
          Automatic hyperparameter optimization is
          disabled. Each selected algorithm uses
          its configured hyperparameters.
        </p>
      )}
    </div>
  )
}


// ============================================================
// Model configuration summary
// ============================================================

function ModelConfigurationSummary({
  training,
}) {
  const selectedModels =
    Array.isArray(training?.selected_models)
      ? training.selected_models
      : []

  return (
    <SummaryCard
      title="Model configuration"
      description="Selected classification algorithms, configured hyperparameters and optimization settings."
      icon={BrainCircuit}
      className="min-w-0 xl:col-span-2"
    >
      <div className="space-y-5">
        <OptimizationSummary
          training={training}
          selectedModels={selectedModels}
        />

        {selectedModels.length === 0 ? (
          <p className="text-sm text-text-secondary">
            No selected algorithms available.
          </p>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {formatNumber(selectedModels.length)}
              {selectedModels.length === 1
                ? ' algorithm selected'
                : ' algorithms selected'}
            </p>

            {training?.optimization?.enabled === true && (
              <p className="text-sm font-medium text-text-primary">
                Configured baseline hyperparameters
              </p>
            )}

            <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
              {selectedModels.map(
                (modelName, index) => (
                  <ModelHyperparameterSummary
                    key={`${modelName}-${index}`}
                    modelName={modelName}
                    hyperparameters={
                      training.hyperparameters?.[
                        modelName
                      ]
                    }
                  />
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </SummaryCard>
  )
}


// ============================================================
// Evaluation strategy summary
// ============================================================

function EvaluationStrategySummary({
  training,
}) {
  const crossValidation =
    training?.cross_validation

  return (
    <SummaryCard
      title="Evaluation strategy"
      description="Model selection metric and cross-validation configuration."
      icon={Target}
      className="min-w-0"
    >
      <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <ConfigurationField label="Selection metric">
          {getSelectionMetricLabel(
            training?.selection_metric,
          )}
        </ConfigurationField>

        <ConfigurationField label="Cross-validation folds">
          {displayValue(
            crossValidation?.n_splits,
          )}
        </ConfigurationField>

        <ConfigurationField label="Training random state">
          {displayValue(
            training?.random_state,
          )}
        </ConfigurationField>

        <ConfigurationField label="Cross-validation random state">
          {displayValue(
            crossValidation?.random_state,
          )}
        </ConfigurationField>
      </dl>
    </SummaryCard>
  )
}


// ============================================================
// Public configuration summary component
// ============================================================

export function ExperimentConfigurationSummary({
  configuration,
  dataset,
}) {
  const dataPreparation =
    configuration?.data_preparation

  const training =
    configuration?.training

  return (
    <section
      aria-label="Experiment configuration"
      className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2"
    >
      <FeatureSelectionSummary
        featureSelection={
          dataPreparation?.feature_selection
        }
        dataset={dataset}
      />

      <PreprocessingSummary
        preprocessing={
          dataPreparation?.preprocessing
        }
      />

      <DataSplitSummary
        split={dataPreparation?.split}
      />

      <EvaluationStrategySummary
        training={training}
      />

      <ModelConfigurationSummary
        training={training}
      />
    </section>
  )
}
