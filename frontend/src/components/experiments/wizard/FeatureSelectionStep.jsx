
import { useId } from 'react'

import {
  Database,
  Target,
  Layers3,
  ListFilter,
} from 'lucide-react'

import { Select } from '../../ui/Select'
import { Checkbox } from '../../ui/Checkbox'
import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { Alert } from '../../ui/Alert'

import { LoadingState } from '../../common/LoadingState'
import { ErrorState } from '../../common/ErrorState'
import { EmptyState } from '../../common/EmptyState'

import { cn } from '../../../lib/cn'
import { formatNumber } from '../../../lib/formatters'


// ==========================================================
// Validation paths
// ==========================================================

const FEATURE_SELECTION_PATH =
  'configuration.data_preparation.feature_selection'

const TARGET_COLUMN_PATH =
  `${FEATURE_SELECTION_PATH}.target_column`

const EXCLUDED_COLUMNS_PATH =
  `${FEATURE_SELECTION_PATH}.excluded_columns`


// ==========================================================
// Dataset metadata helpers
// ==========================================================

function hasValidColumnMetadata(dataset) {
  const columns = dataset?.column_names

  return (
    Array.isArray(columns) &&
    columns.length > 0 &&
    Array.from(columns).every(
      (column) =>
        typeof column === 'string' &&
        column.trim().length > 0,
    ) &&
    new Set(columns).size === columns.length
  )
}

function getColumnType(dataset, column) {
  const columnTypes = dataset?.column_types

  if (
    !columnTypes ||
    !Object.hasOwn(columnTypes, column)
  ) {
    return 'Unknown type'
  }

  const dtype = columnTypes[column]

  return (
    typeof dtype === 'string' &&
    dtype.trim().length > 0
  )
    ? dtype
    : 'Unknown type'
}


// ==========================================================
// Dataset information
// ==========================================================

function DatasetContext({ dataset }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-background p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Database
          aria-hidden="true"
          className="h-5 w-5"
        />
      </div>

      <div className="min-w-0">
        <p className="text-xs text-text-secondary">
          Selected dataset
        </p>

        <p className="mt-1 break-words font-semibold text-text-primary">
          {dataset.name}
        </p>

        <p className="mt-1 text-sm text-text-secondary">
          {formatNumber(dataset.row_count)}
          {' rows · '}
          {formatNumber(dataset.column_names.length)}
          {' columns'}
        </p>
      </div>
    </div>
  )
}


// ==========================================================
// Feature selection statistics
// ==========================================================

function FeatureStatistic({
  label,
  value,
  icon: Icon,
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center gap-2 text-text-secondary">
        <Icon
          aria-hidden="true"
          className="h-4 w-4 shrink-0"
        />

        <dt className="text-xs">
          {label}
        </dt>
      </div>

      <dd className="mt-2 text-2xl font-semibold tabular-nums text-text-primary">
        {formatNumber(value)}
      </dd>
    </div>
  )
}

function FeatureStatistics({
  totalColumns,
  targetCount,
  includedCount,
  excludedCount,
}) {
  return (
    <dl
      aria-label="Feature selection statistics"
      className="grid grid-cols-2 gap-3 xl:grid-cols-4"
    >
      <FeatureStatistic
        label="Total columns"
        value={totalColumns}
        icon={Database}
      />

      <FeatureStatistic
        label="Target columns"
        value={targetCount}
        icon={Target}
      />

      <FeatureStatistic
        label="Input features"
        value={includedCount}
        icon={Layers3}
      />

      <FeatureStatistic
        label="Excluded columns"
        value={excludedCount}
        icon={ListFilter}
      />
    </dl>
  )
}


// ==========================================================
// Target column selector
// ==========================================================

function TargetColumnSelector({
  dataset,
  columns,
  targetColumn,
  onTargetChange,
  error,
  disabled,
}) {
  const targetExists =
    columns.includes(targetColumn)

  return (
    <section className="space-y-3">
      <div>
        <h3 className="font-semibold text-text-primary">
          Prediction target
        </h3>

        <p className="mt-1 text-sm leading-relaxed text-text-secondary">
          Select the variable that your
          classification models will learn to
          predict.
        </p>
      </div>

      <Select
        name="target_column"
        label="Target column"
        placeholder="Select a target column"
        value={
          targetExists
            ? targetColumn
            : ''
        }
        onChange={(event) => {
          onTargetChange(event.target.value)
        }}
        required
        disabled={disabled}
        error={error}
        helperText="The target column is automatically excluded from the model inputs."
      >
        {columns.map((column) => (
          <option
            key={column}
            value={column}
          >
            {column}
            {' — '}
            {getColumnType(dataset, column)}
          </option>
        ))}
      </Select>

      {targetColumn && !targetExists && (
        <Alert
          variant="warning"
          title="Saved target unavailable"
        >
          The configured target column no longer
          exists in the available dataset metadata.
          Select a valid target column.
        </Alert>
      )}
    </section>
  )
}


// ==========================================================
// Individual feature option
// ==========================================================

function FeatureColumnOption({
  column,
  dtype,
  isTarget,
  isExcluded,
  disabled,
  onToggle,
}) {
  const included =
    !isTarget && !isExcluded

  return (
    <li
      className={cn(
        'flex min-w-0 flex-wrap items-center justify-between',
        'gap-3 border-b border-border px-4 py-3',
        'last:border-b-0',
        isTarget && 'bg-primary/5',
      )}
    >
      <Checkbox
        label={column}
        aria-label={`Include ${column} as an input feature`}
        helperText={dtype}
        checked={included}
        disabled={disabled || isTarget}
        onChange={() => {
          if (!disabled && !isTarget) {
            onToggle(column)
          }
        }}
        containerClassName="min-w-0 flex-1 break-all"
      />

      <div className="shrink-0">
        {isTarget ? (
          <Badge variant="primary">
            Target
          </Badge>
        ) : isExcluded ? (
          <Badge variant="neutral">
            Excluded
          </Badge>
        ) : (
          <Badge variant="success">
            Feature
          </Badge>
        )}
      </div>
    </li>
  )
}


// ==========================================================
// Input feature collection
// ==========================================================

function InputFeatureSelector({
  dataset,
  columns,
  targetColumn,
  excludedColumns,
  onToggleExcludedColumn,
  onExcludedColumnsChange,
  error,
  disabled,
}) {
  const errorId = useId()
  const descriptionId = useId()

  const excludedSet =
    new Set(excludedColumns)

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-text-primary">
            Input features
          </h3>

          <p
            id={descriptionId}
            className="mt-1 text-sm leading-relaxed text-text-secondary"
          >
            Uncheck columns that should not be
            used during model training.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={
            disabled ||
            excludedColumns.length === 0
          }
          onClick={() => {
            onExcludedColumnsChange([])
          }}
        >
          Include all input features
        </Button>
      </div>

      <fieldset
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error
            ? `${descriptionId} ${errorId}`
            : descriptionId
        }
        className={cn(
          'min-w-0 overflow-hidden rounded-lg border',
          error
            ? 'border-danger'
            : 'border-border',
        )}
      >
        <legend className="sr-only">
          Available input features
        </legend>

        <div className="flex items-center justify-between gap-3 border-b border-border bg-background px-4 py-3 text-xs font-medium text-text-secondary">
          <span>
            Include column
          </span>

          <span>
            Column role
          </span>
        </div>

        <ul className="max-h-96 overflow-y-auto">
          {columns.map((column) => (
            <FeatureColumnOption
              key={column}
              column={column}
              dtype={getColumnType(
                dataset,
                column,
              )}
              isTarget={
                column === targetColumn
              }
              isExcluded={
                excludedSet.has(column)
              }
              disabled={disabled}
              onToggle={
                onToggleExcludedColumn
              }
            />
          ))}
        </ul>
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
    </section>
  )
}


// ==========================================================
// Machine learning guidance
// ==========================================================

function FeatureSelectionGuidance() {
  return (
    <Alert
      variant="info"
      title="Choosing meaningful features"
    >
      <ul className="mt-2 list-disc space-y-2 pl-5">
        <li>
          Exclude identifiers that do not
          provide meaningful predictive
          information.
        </li>

        <li>
          Exclude columns containing information
          derived from the target or information
          unavailable at prediction time.
        </li>

        <li>
          Keep at least one input feature
          in addition to the target column.
        </li>

        <li>
          Review classification target suitability
          in the dataset analysis workspace.
          Column selection alone does not guarantee
          successful model training.
        </li>
      </ul>
    </Alert>
  )
}


// ==========================================================
// Feature selection step
// ==========================================================

export function FeatureSelectionStep({
  form,
  errors = {},
  dataset = null,
  datasetLoading = false,
  datasetError = null,
  onRetryDataset,
  onTargetChange,
  onToggleExcludedColumn,
  onExcludedColumnsChange,
  disabled = false,
}) {
  const selection =
    form.configuration
      .data_preparation
      .feature_selection

  const targetColumn =
    selection.target_column

  const excludedColumns =
    selection.excluded_columns

  const matchingDataset =
    form.dataset_id &&
    dataset?.id === form.dataset_id
      ? dataset
      : null

  const metadataValid =
    hasValidColumnMetadata(matchingDataset)

  if (datasetLoading) {
    return (
      <LoadingState
        title="Loading dataset columns..."
        description="Retrieving the metadata required for feature selection."
      />
    )
  }

  if (datasetError) {
    return (
      <ErrorState
        title="Unable to load dataset metadata"
        description={datasetError}
        onRetry={
          disabled
            ? undefined
            : onRetryDataset
        }
      />
    )
  }

  if (!matchingDataset) {
    return (
      <EmptyState
        icon={Database}
        title="Dataset metadata unavailable"
        description="Select a dataset in the experiment details step before configuring input features."
      />
    )
  }

  if (!metadataValid) {
    return (
      <Alert
        variant="danger"
        title="Invalid dataset column metadata"
      >
        Valid dataset column metadata is required
        before feature selection can be configured.

        {onRetryDataset && (
          <div className="mt-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={onRetryDataset}
            >
              Retry dataset metadata
            </Button>
          </div>
        )}
      </Alert>
    )
  }

  const columns =
    matchingDataset.column_names

  const excludedSet =
    new Set(excludedColumns)

  const targetCount =
    columns.includes(targetColumn)
      ? 1
      : 0

  const includedCount =
    columns.filter(
      (column) =>
        column !== targetColumn &&
        !excludedSet.has(column),
    ).length

  const excludedCount =
    columns.filter(
      (column) =>
        column !== targetColumn &&
        excludedSet.has(column),
    ).length

  const targetError =
    errors[TARGET_COLUMN_PATH]

  const excludedError =
    errors[EXCLUDED_COLUMNS_PATH]

  const selectionError =
    errors[FEATURE_SELECTION_PATH]

  const noInputFeatures =
    targetCount === 1 &&
    includedCount === 0

  return (
    <div className="min-w-0 space-y-6">
      <DatasetContext
        dataset={matchingDataset}
      />

      {selectionError && (
        <Alert
          variant="danger"
          title="Invalid feature selection"
        >
          {selectionError}
        </Alert>
      )}

      <TargetColumnSelector
        dataset={matchingDataset}
        columns={columns}
        targetColumn={targetColumn}
        onTargetChange={onTargetChange}
        error={targetError}
        disabled={disabled}
      />

      <FeatureStatistics
        totalColumns={columns.length}
        targetCount={targetCount}
        includedCount={includedCount}
        excludedCount={excludedCount}
      />

      {columns.length === 1 && (
        <Alert
          variant="warning"
          title="Insufficient dataset columns"
        >
          Classification requires at least two
          columns: one prediction target and
          at least one input feature.
        </Alert>
      )}

      <InputFeatureSelector
        dataset={matchingDataset}
        columns={columns}
        targetColumn={targetColumn}
        excludedColumns={excludedColumns}
        onToggleExcludedColumn={
          onToggleExcludedColumn
        }
        onExcludedColumnsChange={
          onExcludedColumnsChange
        }
        error={
          excludedError ||
          (
            noInputFeatures
              ? 'At least one input feature must remain selected.'
              : undefined
          )
        }
        disabled={disabled}
      />

      <FeatureSelectionGuidance />
    </div>
  )
}
