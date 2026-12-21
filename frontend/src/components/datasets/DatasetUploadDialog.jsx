
import {
  useEffect,
  useRef,
  useState,
} from 'react'

import {
  Info,
  Upload,
} from 'lucide-react'

import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Alert } from '../ui/Alert'

import { DatasetDropzone } from './DatasetDropzone'

import { uploadDataset } from '../../api/datasets'

import {
  getApiErrorMessage,
  getApiErrorStatus,
} from '../../api/errors'

import {
  validateDatasetFile,
} from '../../lib/datasetValidation'

import {
  formatFileSize,
} from '../../lib/formatters'
import {
  RequestRetryRequiredError,
} from '../../api/requestErrors'

function UploadProgress({ progress }) {
  const percentage = progress?.percentage ?? null

  const transferComplete = percentage === 100

  return (
    <div
      className="space-y-2 rounded-lg bg-background p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <p
          role="status"
          className="text-sm font-medium"
        >
          {transferComplete
            ? 'Processing dataset...'
            : 'Uploading dataset...'}
        </p>

        {percentage !== null && (
          <span className="font-mono text-sm">
            {percentage}%
          </span>
        )}
      </div>

      <progress
        aria-label="Dataset upload progress"
        max={100}
        value={percentage ?? undefined}
        className="h-2 w-full accent-primary"
      />

      {progress?.total > 0 && (
        <p className="text-xs text-text-secondary">
          {formatFileSize(progress.loaded)}
          {' of '}
          {formatFileSize(progress.total)}
          {' transferred'}
        </p>
      )}

      {transferComplete && (
        <p className="text-xs text-text-secondary">
          File transfer complete. Waiting for server
          validation and storage.
        </p>
      )}
    </div>
  )
}


export function DatasetUploadDialog({
  open,
  onClose,
  onUploaded,
}) {
  const [file, setFile] = useState(null)

  const [error, setError] = useState(null)

  const [uploading, setUploading] =
    useState(false)

  const [progress, setProgress] =
    useState(null)

  const controllerRef = useRef(null)

  const busyRef = useRef(false)


  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
    }
  }, [])


  function handleFileSelect(selectedFile) {
    if (busyRef.current) {
      return
    }

    const validationError =
      validateDatasetFile(selectedFile)

    if (validationError) {
      setFile(null)
      setError(validationError)
      return
    }

    setFile(selectedFile)
    setError(null)
    setProgress(null)
  }


  function handleFileRemove() {
    if (busyRef.current) {
      return
    }

    setFile(null)
    setError(null)
    setProgress(null)
  }


  function handleClose() {
    if (busyRef.current) {
      return
    }

    setFile(null)
    setError(null)
    setProgress(null)

    onClose?.()
  }


  async function handleUpload() {
    if (busyRef.current) {
      return
    }

    const validationError =
      validateDatasetFile(file)

    if (validationError) {
      setError(validationError)
      return
    }

    busyRef.current = true

    const controller = new AbortController()

    controllerRef.current = controller

    setUploading(true)
    setError(null)
    setProgress(null)

    let uploadedDataset

    try {
      uploadedDataset = await uploadDataset(
        file,
        {
          signal: controller.signal,

          onUploadProgress(event) {
            if (controller.signal.aborted) {
              return
            }

            const loaded =
              Number.isFinite(event.loaded)
                ? Math.max(0, event.loaded)
                : 0

            const total =
              Number.isFinite(event.total) &&
              event.total > 0
                ? event.total
                : null

            const percentage = total === null
              ? null
              : loaded >= total
                ? 100
                : Math.min(
                    99,
                    Math.floor(
                      (loaded / total) * 100,
                    ),
                  )

            setProgress({
              loaded,
              total,
              percentage,
            })
          },
        },
      )

      if (controller.signal.aborted) {
        return
      }
    } catch (requestError) {
      if (controller.signal.aborted) {
        return
      }

      const status =
        getApiErrorStatus(requestError)

      const message =
        getApiErrorMessage(requestError)
      if (
        requestError instanceof RequestRetryRequiredError
    ) {
        setError(message)
        return
    }

      if (status === null || status >= 500) {
        setError(
          `${message} Upload completion could not be confirmed. Check your dataset list before uploading again.`,
        )
      } else {
        setError(message)
      }

      return
    } finally {
      if (
        controllerRef.current === controller
      ) {
        controllerRef.current = null
        busyRef.current = false

        if (!controller.signal.aborted) {
          setUploading(false)
        }
      }
    }

    setFile(null)
    setProgress(null)
    setError(null)

    onUploaded?.(uploadedDataset)
    onClose?.()
  }


  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Upload dataset"
      description="Add a CSV file to your machine learning workspace."
      closeDisabled={uploading}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={uploading}
            onClick={handleClose}
          >
            Cancel
          </Button>

          <Button
            disabled={!file}
            loading={uploading}
            loadingText="Uploading..."
            leftIcon={<Upload className="h-4 w-4" />}
            onClick={handleUpload}
          >
            Upload dataset
          </Button>
        </>
      }
    >
      <DatasetDropzone
        file={file}
        disabled={uploading}
        onFileSelect={handleFileSelect}
        onFileRemove={handleFileRemove}
        onError={setError}
      />

      <div className="flex items-start gap-2">
        <Info
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary"
        />

        <p className="text-xs leading-relaxed text-text-secondary">
          Your CSV must contain a header row.
          Up to 100,000 rows and 200 columns
          are supported.
        </p>
      </div>

      {error && (
        <Alert variant="danger">
          {error}
        </Alert>
      )}

      {uploading && (
        <UploadProgress progress={progress} />
      )}
    </Modal>
  )
}
