
import {
  Eye,
  FileSpreadsheet,
  Trash2,
  ChartNoAxesColumn,
} from 'lucide-react'

import { Button } from '../ui/Button'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import {
  formatNumber,
  formatFileSize,
  formatDate,
} from '../../lib/formatters'


export function DatasetList({
  datasets,
  onPreview,
  onAnalyze,
  onDelete,
  disabled = false,
}) {
  return (
    <Table caption="Uploaded datasets">
      <TableHeader>
        <TableRow>
          <TableHead>Dataset</TableHead>

          <TableHead>Rows</TableHead>

          <TableHead>Columns</TableHead>

          <TableHead>Size</TableHead>

          <TableHead>Uploaded</TableHead>

          <TableHead>Actions</TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {datasets.map((dataset) => (
          <TableRow key={dataset.id}>
            <TableCell>
              <div className="flex items-center gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                >
                  <FileSpreadsheet
                    aria-hidden="true"
                    className="h-5 w-5"
                  />
                </div>

                <div className="min-w-0 max-w-56">
                  <p
                    className="truncate font-medium"
                    title={dataset.name}
                  >
                    {dataset.name}
                  </p>

                  <p
                    className="truncate text-xs text-text-secondary"
                    title={dataset.original_filename}
                  >
                    {dataset.original_filename}
                  </p>
                </div>
              </div>
            </TableCell>

            <TableCell className="whitespace-nowrap">
              {formatNumber(dataset.row_count)}
            </TableCell>

            <TableCell className="whitespace-nowrap">
              {formatNumber(dataset.column_count)}
            </TableCell>

            <TableCell className="whitespace-nowrap">
              {formatFileSize(dataset.file_size_bytes)}
            </TableCell>

            <TableCell className="whitespace-nowrap">
              {formatDate(dataset.created_at)}
            </TableCell>

            <TableCell>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  aria-label={`Preview ${dataset.name}`}
                  title="Preview dataset"
                  onClick={() => onPreview(dataset)}
                >
                  <Eye
                    aria-hidden="true"
                    className="h-4 w-4"
                  />
                </Button>
                <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                aria-label={`Analyze ${dataset.name}`}
                title="Analyze dataset"
                className="text-primary hover:text-primary"
                onClick={() => onAnalyze(dataset)}
                >
                  <ChartNoAxesColumn
                  aria-hidden="true"
                  className="h-4 w-4"
                  />
                  </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  aria-label={`Delete ${dataset.name}`}
                  title="Delete dataset"
                  className="text-danger hover:text-danger"
                  onClick={() => onDelete(dataset)}
                >
                  <Trash2
                    aria-hidden="true"
                    className="h-4 w-4"
                  />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
