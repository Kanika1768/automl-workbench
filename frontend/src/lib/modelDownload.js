const SAFE_FILENAME_PATTERN =
  /^[a-zA-Z0-9_-]+\.joblib$/


/**
 * Extract a safe artifact filename from the
 * backend Content-Disposition header.
 */
export function getModelDownloadFilename(
  contentDisposition,
  modelId,
) {
  if (typeof contentDisposition === 'string') {
    const match = contentDisposition.match(
      /(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i,
    )

    const filename = match?.[1] ?? match?.[2]

    if (
      filename &&
      SAFE_FILENAME_PATTERN.test(filename)
    ) {
      return filename
    }
  }

  const safeModelId = String(modelId)
    .replace(/[^a-zA-Z0-9_-]/g, '')

  return `model_${safeModelId || 'artifact'}.joblib`
}


/**
 * Trigger a browser download for a fitted
 * machine learning pipeline artifact.
 */
export function saveModelArtifact(
  blob,
  filename,
) {
  if (!(blob instanceof Blob) || blob.size === 0) {
    throw new TypeError(
      'Invalid or empty model artifact.',
    )
  }

  if (
    typeof filename !== 'string' ||
    !SAFE_FILENAME_PATTERN.test(filename)
  ) {
    throw new TypeError(
      'Invalid model artifact filename.',
    )
  }

  const objectUrl = URL.createObjectURL(blob)

  const link = document.createElement('a')

  try {
    link.href = objectUrl
    link.download = filename
    link.style.display = 'none'

    document.body.appendChild(link)

    link.click()
  } finally {
    link.remove()

    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl)
    }, 1000)
  }
}