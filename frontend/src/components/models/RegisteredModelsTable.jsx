import {
  Download,
  Eye,
  Trash2,
} from 'lucide-react'

import { Badge } from '../ui/Badge'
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
  formatDate,
  formatFileSize,
  formatMetricName,
  formatModelName,
  formatNumber,
  formatPercentage,
} from '../../lib/formatters'


export function RegisteredModelsTable({
  models,
  onView,
  onDownload,
  onDelete,
  disabled = false,
  downloadingModelId = null,
}) {
  return (
    <Table
      caption="Registered machine learning models"
      className="min-w-[900px]"
    >
      <TableHeader>
        <TableRow>
          <TableHead>Model</TableHead>
          <TableHead>Version</TableHead>
          <TableHead>Best CV score</TableHead>
          <TableHead>Artifact size</TableHead>
          <TableHead>Created</TableHead>
          <TableHead className="text-right">
            Actions
          </TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {models.map((model) => {
          const modelName = formatModelName(
            model.model_name,
          )

          const version =
            `v${formatNumber(model.version)}`

          const modelLabel =
            `${modelName} ${version}`

          const isDownloading =
            downloadingModelId === model.id

          return (
            <TableRow key={model.id}>

              <TableCell>
                <div className="space-y-1">
                  <p className="whitespace-nowrap font-semibold">
                    {modelName}
                  </p>

                  <p className="text-xs text-text-secondary">
                    Experiment {model.experiment_id.slice(0, 8)}
                  </p>
                </div>
              </TableCell>

              <TableCell>
                <Badge variant="primary">
                  {version}
                </Badge>
              </TableCell>

              <TableCell>
                <div className="space-y-1">
                  <p className="font-semibold tabular-nums">
                    {formatPercentage(
                      model.best_cv_score,
                    )}
                  </p>

                  <p className="whitespace-nowrap text-xs text-text-secondary">
                    {formatMetricName(
                      model.selection_metric,
                    )}
                  </p>
                </div>
              </TableCell>

              <TableCell>
                <div className="space-y-1">
                  <p className="whitespace-nowrap font-medium">
                    {formatFileSize(
                      model.artifact_size_bytes,
                    )}
                  </p>

                  <p className="text-xs uppercase text-text-secondary">
                    {model.serialization_format}
                  </p>
                </div>
              </TableCell>

              <TableCell className="whitespace-nowrap">
                {formatDate(model.created_at)}
              </TableCell>

              <TableCell>
                <div className="flex items-center justify-end gap-2">

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    aria-label={`View ${modelLabel}`}
                    onClick={() => onView(model)}
                  >
                    <Eye
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                    View
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    loading={isDownloading}
                    aria-label={`Download ${modelLabel}`}
                    onClick={() => onDownload(model)}
                  >
                    <Download
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    className="text-danger"
                    aria-label={`Delete ${modelLabel}`}
                    onClick={() => onDelete(model)}
                  >
                    <Trash2
                      aria-hidden="true"
                      className="h-4 w-4"
                    />
                  </Button>

                </div>
              </TableCell>

            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}