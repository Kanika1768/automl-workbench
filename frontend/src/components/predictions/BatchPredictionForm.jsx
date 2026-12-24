
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  FileSpreadsheet,
  FileUp,
  Play,
  Trash2,
} from 'lucide-react'

import { Button } from '../ui/Button'
import { Alert } from '../ui/Alert'
import { Badge } from '../ui/Badge'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  readPredictionCsvFile,
} from '../../lib/predictionCsv'

import {
  formatNumber,
  formatFileSize,
} from '../../lib/formatters'


const MAX_VISIBLE_ERRORS = 10


export function BatchPredictionForm({
  schema,
  onPredict,
  onCancel,
  onReset,
  isSubmitting = false,
}) {
  const [file, setFile] = useState(null)

  const [validation, setValidation] =
    useState(null)

  const [isReading, setIsReading] =
    useState(false)

  const fileInputRef = useRef(null)
  const readVersionRef = useRef(0)

  useEffect(() => {
    return () => {
      readVersionRef.current += 1
    }
  }, [])

  async function handleFileChange(event) {
    const selectedFile =
      event.target.files?.[0]

    event.target.value = ''

    if (!selectedFile || isSubmitting) {
      return
    }

    const readVersion =
      ++readVersionRef.current

    onReset?.()

    setFile(selectedFile)
    setValidation(null)
    setIsReading(true)

    try {
      const result =
        await readPredictionCsvFile(
          selectedFile,
          schema.features,
          schema.max_batch_size,
        )

      if (
        readVersion !==
        readVersionRef.current
      ) {
        return
      }

      setValidation(result)
    } catch {
      if (
        readVersion !==
        readVersionRef.current
      ) {
        return
      }

      setValidation({
        isValid: false,
        records: [],
        recordCount: 0,
        errors: [
          'Unable to process the CSV file.',
        ],
      })
    } finally {
      if (
        readVersion ===
        readVersionRef.current
      ) {
        setIsReading(false)
      }
    }
  }

  function handleRemoveFile() {
    if (isSubmitting) {
      return
    }

    readVersionRef.current += 1

    setFile(null)
    setValidation(null)
    setIsReading(false)

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }

    onReset?.()
  }

  function handleSubmit(event) {
    event.preventDefault()

    if (
      isReading ||
      isSubmitting ||
      !validation?.isValid
    ) {
      return
    }

    onPredict(validation.records)
  }

  const visibleErrors =
    validation?.errors.slice(
      0,
      MAX_VISIBLE_ERRORS,
    ) ?? []

  const remainingErrorCount =
    (validation?.errors.length ?? 0) -
    visibleErrors.length

  const canSubmit =
    validation?.isValid === true &&
    !isReading &&
    !isSubmitting

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Upload prediction dataset
        </CardTitle>

        <CardDescription>
          Generate predictions for multiple
          records using a CSV file containing
          the selected model's input features.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <Alert variant="info">
          CSV column names must exactly match
          the required model features.
          Column order may differ.
          Do not include the target column
          or additional columns.
        </Alert>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">
            Required CSV columns
          </h3>

          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
            {schema.features.map(
              (feature) => (
                <Badge
                  key={feature.name}
                  variant="neutral"
                  className="max-w-full whitespace-normal break-all"
                >
                  {feature.name}
                </Badge>
              ),
            )}
          </div>

          <p className="text-xs leading-relaxed text-text-secondary">
            Empty numerical and boolean cells
            are treated as missing values.
            Empty categorical cells remain
            empty strings. Boolean values
            must be true or false.
          </p>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Upload prediction CSV"
            className="sr-only"
            tabIndex={-1}
            disabled={isSubmitting}
            onChange={handleFileChange}
          />

          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-control-border px-6 py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FileUp
                aria-hidden="true"
                className="h-6 w-6"
              />
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-text-primary">
                Choose a CSV file
              </p>

              <p className="text-xs text-text-secondary">
                Maximum 5 MiB ·{' '}
                {formatNumber(
                  schema.max_batch_size,
                )}{' '}
                records
              </p>
            </div>

            <Button
              variant="secondary"
              disabled={isSubmitting}
              loading={isReading}
              loadingText="Validating CSV..."
              onClick={() =>
                fileInputRef.current?.click()
              }
            >
              {file
                ? 'Replace file'
                : 'Browse files'}
            </Button>
          </div>

          {file && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <FileSpreadsheet
                  aria-hidden="true"
                  className="h-5 w-5"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <p className="break-all text-sm font-semibold text-text-primary">
                  {file.name}
                </p>

                <p className="text-xs text-text-secondary">
                  {formatFileSize(file.size)}
                </p>
              </div>

              <Button
                variant="ghost"
                size="sm"
                disabled={isSubmitting}
                onClick={handleRemoveFile}
                leftIcon={
                  <Trash2 className="h-4 w-4" />
                }
              >
                Remove file
              </Button>
            </div>
          )}

          {isReading && (
            <Alert variant="info">
              Reading and validating the CSV
              against the model input schema.
            </Alert>
          )}

          {validation?.isValid && (
            <div className="space-y-4">
              <Alert
                variant="success"
                title="CSV validation successful"
              >
                All records match the model
                input requirements.
              </Alert>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border p-4">
                  <p className="text-sm text-text-secondary">
                    Records
                  </p>

                  <p className="mt-1 text-xl font-semibold">
                    {formatNumber(
                      validation.recordCount,
                    )}
                  </p>
                </div>

                <div className="rounded-xl border border-border p-4">
                  <p className="text-sm text-text-secondary">
                    Features
                  </p>

                  <p className="mt-1 text-xl font-semibold">
                    {formatNumber(
                      schema.features.length,
                    )}
                  </p>
                </div>

                <div className="rounded-xl border border-border p-4">
                  <p className="text-sm text-text-secondary">
                    Validation errors
                  </p>

                  <p className="mt-1 text-xl font-semibold text-success">
                    0
                  </p>
                </div>
              </div>
            </div>
          )}

          {validation &&
            !validation.isValid && (
              <Alert
                variant="danger"
                title="CSV validation failed"
              >
                <div className="space-y-3">
                  <p>
                    Correct the following
                    issues and upload the
                    file again.
                  </p>

                  <ul className="list-disc space-y-1 break-words pl-5">
                    {visibleErrors.map(
                      (error, index) => (
                        <li key={index}>
                          {error}
                        </li>
                      ),
                    )}
                  </ul>

                  {remainingErrorCount > 0 && (
                    <p className="font-medium">
                      {formatNumber(
                        remainingErrorCount,
                      )}{' '}
                      additional validation
                      errors not displayed.
                    </p>
                  )}

                  <p>
                    No records will be
                    submitted until the
                    entire CSV is valid.
                  </p>
                </div>
              </Alert>
            )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {isSubmitting && (
              <Button
                variant="secondary"
                onClick={onCancel}
              >
                Cancel
              </Button>
            )}

            <Button
              type="submit"
              disabled={!canSubmit}
              loading={isSubmitting}
              loadingText="Generating batch predictions..."
              leftIcon={
                <Play className="h-4 w-4" />
              }
            >
              Generate batch predictions
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
