
import { apiClient } from './client'


export const DEFAULT_DATASET_PAGE_SIZE = 20

export const DATASET_UPLOAD_TIMEOUT = 300_000


function getDatasetPath(datasetId) {
  if (
    typeof datasetId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      datasetId,
    )
  ) {
    throw new TypeError('Invalid dataset ID.')
  }

  return `/datasets/${datasetId}`
}


export async function uploadDataset(
  file,
  {
    signal,
    onUploadProgress,
  } = {},
) {
  const formData = new FormData()

  formData.append('file', file)

  const response = await apiClient.post(
    '/datasets',
    formData,
    {
      signal,
      onUploadProgress,
      timeout: DATASET_UPLOAD_TIMEOUT,
    },
  )

  return response.data
}


export async function listDatasets({
  limit = DEFAULT_DATASET_PAGE_SIZE,
  offset = 0,
  signal,
} = {}) {
  const response = await apiClient.get(
    '/datasets',
    {
      params: {
        limit,
        offset,
      },
      signal,
    },
  )

  return response.data
}


export async function getDataset(
  datasetId,
  { signal } = {},
) {
  const response = await apiClient.get(
    getDatasetPath(datasetId),
    {
      signal,
    },
  )

  return response.data
}


export async function getDatasetPreview(
  datasetId,
  {
    rows,
    signal,
  } = {},
) {
  const response = await apiClient.get(
    `${getDatasetPath(datasetId)}/preview`,
    {
      params: rows === undefined
        ? {}
        : { rows },

      signal,
    },
  )

  return response.data
}


export async function deleteDataset(
  datasetId,
  { signal } = {},
) {
  await apiClient.delete(
    getDatasetPath(datasetId),
    {
      signal,
    },
  )
}
