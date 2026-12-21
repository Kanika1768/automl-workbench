
import {
  useRef,
  useState,
} from 'react'

import {
  CloudUpload,
  FileSpreadsheet,
  X,
} from 'lucide-react'

import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'
import { formatFileSize } from '../../lib/formatters'

import {
  DATASET_FILE_ACCEPT,
  MAX_DATASET_SIZE_MIB,
} from '../../lib/datasetValidation'


export function DatasetDropzone({
  file,
  onFileSelect,
  onFileRemove,
  onError,
  disabled = false,
}) {
  const inputRef = useRef(null)

  const dragDepthRef = useRef(0)

  const [isDragging, setIsDragging] =
    useState(false)


  function selectFiles(files) {
    if (disabled || !files?.length) {
      return
    }

    if (files.length !== 1) {
      onError?.(
        'Please select only one CSV file.',
      )

      return
    }

    onFileSelect(files[0])
  }


  function handleInputChange(event) {
    selectFiles(event.target.files)

    event.target.value = ''
  }


  function handleDragEnter(event) {
    event.preventDefault()
    event.stopPropagation()

    if (disabled) {
      return
    }

    dragDepthRef.current += 1

    setIsDragging(true)
  }


  function handleDragOver(event) {
    event.preventDefault()
    event.stopPropagation()

    event.dataTransfer.dropEffect =
      disabled ? 'none' : 'copy'
  }


  function handleDragLeave(event) {
    event.preventDefault()
    event.stopPropagation()

    dragDepthRef.current = Math.max(
      0,
      dragDepthRef.current - 1,
    )

    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }


  function handleDrop(event) {
    event.preventDefault()
    event.stopPropagation()

    dragDepthRef.current = 0

    setIsDragging(false)

    if (disabled) {
      return
    }

    selectFiles(event.dataTransfer.files)
  }


  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept={DATASET_FILE_ACCEPT}
        aria-label="Select CSV file"
        disabled={disabled}
        onChange={handleInputChange}
        hidden
      />

      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center',
          'gap-3 rounded-xl border-2 border-dashed',
          'border-control-border bg-background/60',
          'px-4 py-8 text-center',
          'transition-colors',
          isDragging &&
            !disabled &&
            'border-primary bg-accent/20',
          disabled && 'opacity-60',
        )}
      >
        <div
          className={cn(
            'flex h-14 w-14 items-center',
            'justify-center rounded-xl',
            'bg-primary/10 text-primary',
          )}
        >
          <CloudUpload
            aria-hidden="true"
            className="h-7 w-7"
          />
        </div>

        <div className="space-y-1">
          <p className="font-semibold">
            Drag and drop your CSV file
          </p>

          <p className="text-sm text-text-secondary">
            or select a file from your computer
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Browse files
        </Button>

        <p className="text-xs text-text-secondary">
          CSV files · Maximum {MAX_DATASET_SIZE_MIB} MiB
        </p>
      </div>

      {file && (
        <div
          className={cn(
            'flex items-center gap-3',
            'rounded-lg border border-border',
            'bg-surface p-3',
          )}
        >
          <div
            className={cn(
              'flex h-10 w-10 shrink-0',
              'items-center justify-center',
              'rounded-lg bg-primary/10 text-primary',
            )}
          >
            <FileSpreadsheet
              aria-hidden="true"
              className="h-5 w-5"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-medium"
              title={file.name}
            >
              {file.name}
            </p>

            <p className="text-xs text-text-secondary">
              {formatFileSize(file.size)}
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label="Remove selected file"
            onClick={onFileRemove}
          >
            <X
              aria-hidden="true"
              className="h-4 w-4"
            />
          </Button>
        </div>
      )}
    </div>
  )
}
