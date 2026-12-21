
import { FileSpreadsheet } from 'lucide-react'

import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import { LoadingState } from '../common/LoadingState'
import { ErrorState } from '../common/ErrorState'

import {
  useDatasetPreview,
} from '../../hooks/useDatasetPreview'

import {
  formatNumber,
  formatFileSize,
  formatDate,
} from '../../lib/formatters'


function MetadataItem({ label, value }) {
  return (
    <div className="min-w-0 rounded-lg bg-background p-3">
      <p className="text-xs text-text-secondary">
        {label}
      </p>

      <p className="mt-1 break-words text-lg font-semibold">
        {value}
      </p>
    </div>
  )
}


function DatasetMetadata({ metadata }) {
  return (
    <section
      aria-label="Dataset metadata"
      className="space-y-4"
    >
      <div className="flex items-center gap-3">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
        >
          <FileSpreadsheet
            aria-hidden="true"
            className="h-6 w-6"
          />
        </div>

        <div className="min-w-0">
          <h3 className="break-all font-semibold">
            {metadata.name}
          </h3>

          <p className="break-all text-sm text-text-secondary">
            {metadata.original_filename}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MetadataItem
          label="Total rows"
          value={formatNumber(metadata.row_count)}
        />

        <MetadataItem
          label="Columns"
          value={formatNumber(metadata.column_count)}
        />

        <MetadataItem
          label="File size"
          value={formatFileSize(metadata.file_size_bytes)}
        />

        <MetadataItem
          label="Uploaded"
          value={formatDate(metadata.created_at)}
        />
      </div>
    </section>
  )
}


function PreviewCell({ value }) {
  if (value === null) {
    return (
      <span className="rounded bg-warning-soft px-2 py-1 text-xs font-medium text-warning">
        Missing
      </span>
    )
  }

  if (value === '') {
    return (
      <span className="text-xs italic text-text-secondary">
        Empty string
      </span>
    )
  }

  return (
    <span
      className="block max-w-64 truncate"
      title={String(value)}
    >
      {String(value)}
    </span>
  )
}


function DatasetPreviewTable({
  metadata,
  preview,
}) {
  return (
    <section
      aria-label="Dataset sample records"
      className="min-w-0 space-y-3"
    >
      <div>
        <h3 className="font-semibold">
          Sample records
        </h3>

        <p className="mt-1 text-sm text-text-secondary">
          Showing {formatNumber(preview.preview_rows)}
          {' of '}
          {formatNumber(preview.total_rows)}
          {' rows'}
        </p>
      </div>

      <Table
        caption="Dataset preview records"
        containerClassName="max-h-[50dvh] overflow-auto"
      >
        <TableHeader className="sticky top-0 z-10">
          <TableRow>
            <TableHead>#</TableHead>

            {preview.columns.map((column) => (
              <TableHead key={column}>
                <div className="max-w-64 space-y-1">
                  <p
                    className="truncate text-text-primary"
                    title={column}
                  >
                    {column}
                  </p>

                  <p className="font-mono text-xs font-normal">
                    {metadata.column_types[column]
                      ?? 'Unknown'}
                  </p>
                </div>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>

        <TableBody>
          {preview.rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              <TableCell className="font-mono text-xs text-text-secondary">
                {rowIndex + 1}
              </TableCell>

              {preview.columns.map(
                (column, columnIndex) => (
                  <TableCell
                    key={column}
                    className="whitespace-nowrap"
                  >
                    <PreviewCell
                      value={row[columnIndex]}
                    />
                  </TableCell>
                ),
              )}
            </TableRow>
          ))}

          {preview.rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={preview.columns.length + 1}
                className="py-8 text-center text-text-secondary"
              >
                No sample records are available.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <p className="text-xs leading-relaxed text-text-secondary">
        Column types are inferred during CSV parsing.
        Missing values are highlighted.
        Scroll horizontally to inspect additional columns.
      </p>
    </section>
  )
}


function DatasetPreviewContent({ datasetId }) {
  const {
    metadata,
    preview,
    error,
    reload,
    isLoading,
    isSuccess,
    isError,
  } = useDatasetPreview(datasetId)


  if (isLoading) {
    return (
      <LoadingState
        title="Loading dataset preview..."
        description="Retrieving metadata and sample records."
      />
    )
  }


  if (isError) {
    return (
      <ErrorState
        title="Unable to load dataset preview"
        description={error}
        onRetry={reload}
      />
    )
  }


  if (!isSuccess || !metadata || !preview) {
    return null
  }


  return (
    <div className="min-w-0 space-y-6">
      <DatasetMetadata metadata={metadata} />

      <div className="border-t border-border" />

      <DatasetPreviewTable
        metadata={metadata}
        preview={preview}
      />
    </div>
  )
}


export function DatasetPreviewDialog({
  open,
  datasetId,
  onClose,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dataset preview"
      description="Inspect the structure and sample records of your uploaded dataset."
      className="max-w-6xl"
      footer={
        <Button onClick={onClose}>
          Close preview
        </Button>
      }
    >
      {open && datasetId && (
        <DatasetPreviewContent
          key={datasetId}
          datasetId={datasetId}
        />
      )}
    </Modal>
  )
}
