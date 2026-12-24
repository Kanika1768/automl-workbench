
import { useState } from 'react'

import {
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react'

import { Alert } from '../ui/Alert'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import {
  formatModelName,
  formatNumber,
  formatPercentage,
} from '../../lib/formatters'

import {
  downloadPredictionResultsCsv,
} from '../../lib/predictionExport'


const PAGE_SIZE = 20


export function BatchPredictionResults({
  schema,
  records,
  response,
}) {
  const [page, setPage] = useState(1)

  const [exportError, setExportError] =
    useState(null)

  const predictions = response.predictions

  const total = predictions.length

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE_SIZE),
  )

  const currentPage = Math.min(
    page,
    totalPages,
  )

  const startIndex =
    (currentPage - 1) * PAGE_SIZE

  const endIndex = Math.min(
    startIndex + PAGE_SIZE,
    total,
  )

  const visiblePredictions =
    predictions.slice(
      startIndex,
      endIndex,
    )

  const hasProbabilities =
    schema.supports_probabilities

  function handleExport() {
    setExportError(null)

    try {
      downloadPredictionResultsCsv(
        schema,
        records,
        response,
      )
    } catch {
      setExportError(
        'Unable to export prediction results. Please try again.',
      )
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle>
              Batch prediction results
            </CardTitle>

            <CardDescription>
              Predictions are displayed in
              the original CSV record order.
            </CardDescription>
          </div>

          <Badge variant="success">
            Completed
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border p-4">
            <p className="text-sm text-text-secondary">
              Predictions generated
            </p>

            <p className="mt-1 text-xl font-semibold">
              {formatNumber(
                response.prediction_count,
              )}
            </p>
          </div>

          <div className="min-w-0 rounded-xl border border-border p-4">
            <p className="text-sm text-text-secondary">
              Registered model
            </p>

            <p className="mt-1 break-words text-base font-semibold">
              {formatModelName(
                response.model_name,
              )}{' '}
              v{response.version}
            </p>
          </div>

          <div className="rounded-xl border border-border p-4">
            <p className="text-sm text-text-secondary">
              Inference duration
            </p>

            <p className="mt-1 text-xl font-semibold">
              {(
                response.prediction_duration_seconds *
                1000
              ).toFixed(2)}{' '}
              ms
            </p>
          </div>
        </div>

        {!hasProbabilities && (
          <Alert variant="info">
            Probability estimates are
            unavailable for this model.
            Predicted classes are still
            provided for every record.
          </Alert>
        )}

        {hasProbabilities && (
          <Alert variant="info">
            Probability estimates represent
            the model's estimated class
            probabilities. They do not
            guarantee prediction correctness.
          </Alert>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-text-primary">
            Prediction records
          </h3>

          <Button
            variant="secondary"
            onClick={handleExport}
            leftIcon={
              <Download className="h-4 w-4" />
            }
          >
            Export CSV
          </Button>
        </div>

        {exportError && (
          <Alert
            variant="danger"
            title="Export failed"
          >
            {exportError}
          </Alert>
        )}

        <Table
          caption="Batch prediction results in original record order"
        >
          <TableHeader>
            <TableRow>
              <TableHead>
                Record
              </TableHead>

              <TableHead>
                Predicted class
              </TableHead>

              {hasProbabilities &&
                schema.class_labels.map(
                  (label, index) => (
                    <TableHead key={index}>
                      P({JSON.stringify(label)})
                    </TableHead>
                  ),
                )}
            </TableRow>
          </TableHeader>

          <TableBody>
            {visiblePredictions.map(
              (result, index) => {
                const recordNumber =
                  startIndex + index + 1

                return (
                  <TableRow key={recordNumber}>
                    <TableCell>
                      {formatNumber(
                        recordNumber,
                      )}
                    </TableCell>

                    <TableCell>
                      <Badge variant="primary">
                        {JSON.stringify(
                          result.prediction,
                        )}
                      </Badge>
                    </TableCell>

                    {hasProbabilities &&
                      schema.class_labels.map(
                        (label, classIndex) => {
                          const probability =
                            result.probabilities?.find(
                              (item) =>
                                item.label === label,
                            )

                          return (
                            <TableCell
                              key={classIndex}
                            >
                              {probability
                                ? formatPercentage(
                                    probability.probability,
                                  )
                                : '—'}
                            </TableCell>
                          )
                        },
                      )}
                  </TableRow>
                )
              },
            )}
          </TableBody>
        </Table>

        <nav
          aria-label="Batch prediction pagination"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-sm text-text-secondary">
            Showing{' '}
            {formatNumber(
              total === 0
                ? 0
                : startIndex + 1,
            )}
            –
            {formatNumber(endIndex)} of{' '}
            {formatNumber(total)} predictions
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                aria-label="Previous prediction page"
                disabled={currentPage <= 1}
                onClick={() =>
                  setPage(currentPage - 1)
                }
                leftIcon={
                  <ChevronLeft className="h-4 w-4" />
                }
              >
                Previous
              </Button>

              <span className="text-sm text-text-secondary">
                {currentPage} / {totalPages}
              </span>

              <Button
                variant="secondary"
                size="sm"
                aria-label="Next prediction page"
                disabled={
                  currentPage >= totalPages
                }
                onClick={() =>
                  setPage(currentPage + 1)
                }
                rightIcon={
                  <ChevronRight className="h-4 w-4" />
                }
              >
                Next
              </Button>
            </div>
          )}
        </nav>

        <p className="text-xs leading-relaxed text-text-secondary">
          The exported CSV contains all
          validated input records, their
          predicted classes and available
          class probabilities, regardless
          of the current page.
        </p>
      </CardContent>
    </Card>
  )
}
