
import { useId } from 'react'
import {
  Database,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  LockKeyhole,
} from 'lucide-react'

import { Button } from '../../ui/Button'
import { Badge } from '../../ui/Badge'
import { Alert } from '../../ui/Alert'
import { LoadingState } from '../../common/LoadingState'
import { ErrorState } from '../../common/ErrorState'
import { EmptyState } from '../../common/EmptyState'

import { useDatasets } from '../../../hooks/useDatasets'
import { cn } from '../../../lib/cn'

import {
  formatNumber,
  formatFileSize,
} from '../../../lib/formatters'


// ==========================================================
// Dataset metadata
// ==========================================================

function DatasetMetadata({ dataset }) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="break-words text-sm font-semibold text-text-primary">
        {dataset.name}
      </p>

      <p className="break-all text-xs text-text-secondary">
        {dataset.original_filename}
      </p>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
        <span>
          {formatNumber(dataset.row_count)} rows
        </span>

        <span>
          {formatNumber(dataset.column_count)} columns
        </span>

        <span>
          {formatFileSize(dataset.file_size_bytes)}
        </span>
      </div>
    </div>
  )
}


// ==========================================================
// Individual selectable dataset
// ==========================================================

function DatasetOption({
  dataset,
  selected,
  groupName,
  onSelect,
  disabled,
}) {
  return (
    <label
      className={cn(
        'flex items-start gap-3 rounded-xl border p-4',
        'transition-colors',
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border bg-surface',
        disabled
          ? 'cursor-not-allowed opacity-60'
          : 'cursor-pointer hover:border-primary/50',
      )}
    >
      <input
        type="radio"
        name={groupName}
        value={dataset.id}
        checked={selected}
        disabled={disabled}
        onChange={() => onSelect(dataset.id)}
        className="mt-1 h-4 w-4 shrink-0 accent-primary"
      />

      <Database
        aria-hidden="true"
        className="mt-0.5 h-5 w-5 shrink-0 text-primary"
      />

      <div className="min-w-0 flex-1">
        <DatasetMetadata dataset={dataset} />
      </div>

      {selected && (
        <Badge variant="primary">
          Selected
        </Badge>
      )}
    </label>
  )
}


// ==========================================================
// Selected dataset metadata
// ==========================================================

function SelectedDataset({
  dataset,
  datasetId,
  locked = false,
}) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
      <div className="flex items-start gap-3">
        {locked ? (
          <LockKeyhole
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          />
        ) : (
          <Database
            aria-hidden="true"
            className="mt-0.5 h-5 w-5 shrink-0 text-primary"
          />
        )}

        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs font-medium text-primary">
            {locked
              ? 'Associated dataset'
              : 'Selected dataset'}
          </p>

          {dataset ? (
            <DatasetMetadata dataset={dataset} />
          ) : (
            <p className="break-all text-xs text-text-secondary">
              Dataset ID: {datasetId}
            </p>
          )}

          {locked && (
            <p className="text-xs leading-relaxed text-text-secondary">
              The dataset association cannot be changed
              after an experiment has been created.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}


// ==========================================================
// Paginated dataset collection
// ==========================================================

function DatasetCollection({
  selectedDatasetId,
  onSelect,
  disabled,
  errorId,
  hasError,
}) {
  const groupName = useId()

  const {
    datasets,
    total,
    page,
    totalPages,
    isLoading,
    isSuccess,
    isError,
    error,
    reload,
    goToPage,
    hasPreviousPage,
    hasNextPage,
  } = useDatasets()

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-secondary">
          {isSuccess
            ? `${formatNumber(total)} ${total === 1 ? 'dataset' : 'datasets'} available`
            : 'Available datasets'}
        </p>

        <Button
          variant="secondary"
          size="sm"
          disabled={disabled || isLoading}
          onClick={() => reload()}
          leftIcon={<RefreshCw className="h-4 w-4" />}
        >
          Refresh datasets
        </Button>
      </div>

      {isLoading && (
        <LoadingState
          title="Loading datasets..."
          description="Retrieving your available datasets."
        />
      )}

      {isError && (
        <ErrorState
          title="Unable to load datasets"
          description={error}
          onRetry={disabled ? undefined : () => reload()}
        />
      )}

      {isSuccess && datasets.length === 0 && (
        <EmptyState
          icon={Database}
          title="No datasets available"
          description="Upload a dataset in the Datasets workspace before configuring an experiment."
        />
      )}

      {isSuccess && datasets.length > 0 && (
        <>
          <fieldset
            disabled={disabled}
            aria-describedby={hasError ? errorId : undefined}
            aria-invalid={hasError || undefined}
            className="min-w-0 space-y-3"
          >
            <legend className="sr-only">
              Available datasets
            </legend>

            {datasets.map((dataset) => (
              <DatasetOption
                key={dataset.id}
                dataset={dataset}
                selected={dataset.id === selectedDatasetId}
                groupName={groupName}
                onSelect={onSelect}
                disabled={disabled}
              />
            ))}
          </fieldset>

          {totalPages > 1 && (
            <nav
              aria-label="Dataset picker pagination"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
            >
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || !hasPreviousPage}
                onClick={() => goToPage(page - 1)}
                aria-label="Previous dataset page"
                leftIcon={<ChevronLeft className="h-4 w-4" />}
              >
                Previous
              </Button>

              <span className="text-xs text-text-secondary">
                Page {formatNumber(page)} of{' '}
                {formatNumber(totalPages)}
              </span>

              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || !hasNextPage}
                onClick={() => goToPage(page + 1)}
                aria-label="Next dataset page"
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}


// ==========================================================
// Public dataset picker
// ==========================================================

export function DatasetPicker({
  selectedDatasetId = '',
  selectedDataset = null,
  onSelect,
  locked = false,
  disabled = false,
  error,
  metadataLoading = false,
  metadataError = null,
  onRetryMetadata,
}) {
  const errorId = useId()
  const headingId = useId()

  const matchingDataset =
    selectedDatasetId &&
    selectedDataset?.id === selectedDatasetId
      ? selectedDataset
      : null

  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-4"
    >
      <div className="space-y-1">
        <h3
          id={headingId}
          className="text-sm font-semibold text-text-primary"
        >
          Dataset

          {!locked && (
            <span
              aria-hidden="true"
              className="ml-1 text-danger"
            >
              *
            </span>
          )}
        </h3>

        <p className="text-xs leading-relaxed text-text-secondary">
          {locked
            ? 'Review the dataset associated with this experiment.'
            : 'Choose the dataset that will be used to train and evaluate your classification models.'}
        </p>
      </div>

      {selectedDatasetId && (
        <SelectedDataset
          dataset={matchingDataset}
          datasetId={selectedDatasetId}
          locked={locked}
        />
      )}

      {selectedDatasetId && metadataLoading && (
        <p
          role="status"
          className="text-xs text-text-secondary"
        >
          Loading selected dataset metadata...
        </p>
      )}

      {selectedDatasetId && metadataError && (
        <Alert
          variant="warning"
          title="Dataset metadata unavailable"
        >
          <div className="space-y-3">
            <p>{metadataError}</p>

            {onRetryMetadata && (
              <Button
                variant="secondary"
                size="sm"
                disabled={disabled || metadataLoading}
                onClick={onRetryMetadata}
              >
                Retry dataset metadata
              </Button>
            )}
          </div>
        </Alert>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-danger"
        >
          {error}
        </p>
      )}

      {!locked && (
        <DatasetCollection
          selectedDatasetId={selectedDatasetId}
          onSelect={onSelect}
          disabled={disabled}
          errorId={errorId}
          hasError={Boolean(error)}
        />
      )}
    </section>
  )
}
