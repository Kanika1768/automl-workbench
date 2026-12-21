
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'

import {
  DEFAULT_DATASET_PAGE_SIZE,
  DATASET_UPLOAD_TIMEOUT,
  uploadDataset,
  listDatasets,
  getDataset,
  getDatasetPreview,
  deleteDataset,
} from './datasets'


vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}))


const DATASET_ID =
  '123e4567-e89b-12d3-a456-426614174000'

const DATASET_PATH =
  `/datasets/${DATASET_ID}`

const DATASET = {
  id: DATASET_ID,
  name: 'customer_churn',
  original_filename: 'customer_churn.csv',
  row_count: 100,
  column_count: 5,
  file_size_bytes: 2048,
}

const DATASET_LIST = {
  datasets: [DATASET],
  total: 1,
  limit: 20,
  offset: 0,
}

const DATASET_PREVIEW = {
  dataset_id: DATASET_ID,
  columns: ['age', 'churn'],
  rows: [
    [25, 'yes'],
    [40, 'no'],
  ],
  total_rows: 100,
  preview_rows: 2,
}


describe('Dataset API configuration', () => {
  it('uses a default page size of 20', () => {
    expect(
      DEFAULT_DATASET_PAGE_SIZE,
    ).toBe(20)
  })

  it('allows five minutes for uploads', () => {
    expect(
      DATASET_UPLOAD_TIMEOUT,
    ).toBe(300_000)
  })
})


describe('Dataset upload API', () => {
  it('uploads a CSV using multipart form data', async () => {
    apiClient.post.mockResolvedValueOnce({
      data: DATASET,
    })

    const file = new File(
      ['age,churn\n25,yes\n'],
      'customer_churn.csv',
      { type: 'text/csv' },
    )

    const result = await uploadDataset(file)

    expect(result).toEqual(DATASET)

    expect(apiClient.post).toHaveBeenCalledTimes(1)

    const [path, body, config] =
      apiClient.post.mock.calls[0]

    expect(path).toBe('/datasets')

    expect(body).toBeInstanceOf(FormData)

    expect(body.get('file')).toEqual(file)

    expect(
      Array.from(body.keys()),
    ).toEqual(['file'])

    expect(config.timeout).toBe(300_000)

    expect(config.headers).toBeUndefined()
  })

  it('forwards cancellation and progress options', async () => {
    apiClient.post.mockResolvedValueOnce({
      data: DATASET,
    })

    const file = new File(
      ['x,y\n1,2'],
      'dataset.csv',
    )

    const controller = new AbortController()

    const onUploadProgress = vi.fn()

    await uploadDataset(file, {
      signal: controller.signal,
      onUploadProgress,
    })

    expect(apiClient.post).toHaveBeenCalledWith(
      '/datasets',
      expect.any(FormData),
      expect.objectContaining({
        signal: controller.signal,
        onUploadProgress,
        timeout: DATASET_UPLOAD_TIMEOUT,
      }),
    )
  })

  it('propagates upload failures without retrying', async () => {
    const error = new Error('Upload failed')

    apiClient.post.mockRejectedValueOnce(error)

    const file = new File(
      ['x,y\n1,2'],
      'dataset.csv',
    )

    await expect(
      uploadDataset(file),
    ).rejects.toBe(error)

    expect(apiClient.post).toHaveBeenCalledTimes(1)
  })
})


describe('Dataset listing API', () => {
  it('uses default pagination parameters', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_LIST,
    })

    expect(
      await listDatasets(),
    ).toEqual(DATASET_LIST)

    expect(apiClient.get).toHaveBeenCalledWith(
      '/datasets',
      expect.objectContaining({
        params: {
          limit: 20,
          offset: 0,
        },
      }),
    )
  })

  it('supports custom pagination', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_LIST,
    })

    await listDatasets({
      limit: 10,
      offset: 30,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/datasets',
      expect.objectContaining({
        params: {
          limit: 10,
          offset: 30,
        },
      }),
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_LIST,
    })

    const controller = new AbortController()

    await listDatasets({
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/datasets',
      expect.objectContaining({
        signal: controller.signal,
      }),
    )
  })

  it('propagates listing failures', async () => {
    const error = new Error('Listing failed')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      listDatasets(),
    ).rejects.toBe(error)
  })
})


describe('Dataset metadata API', () => {
  it('retrieves metadata using the dataset ID', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET,
    })

    expect(
      await getDataset(DATASET_ID),
    ).toEqual(DATASET)

    expect(apiClient.get).toHaveBeenCalledWith(
      DATASET_PATH,
      expect.any(Object),
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET,
    })

    const controller = new AbortController()

    await getDataset(DATASET_ID, {
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      DATASET_PATH,
      expect.objectContaining({
        signal: controller.signal,
      }),
    )
  })

  it('propagates metadata failures', async () => {
    const error = new Error('Metadata unavailable')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      getDataset(DATASET_ID),
    ).rejects.toBe(error)
  })
})


describe('Dataset preview API', () => {
  it('uses the backend default preview size', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_PREVIEW,
    })

    expect(
      await getDatasetPreview(DATASET_ID),
    ).toEqual(DATASET_PREVIEW)

    expect(apiClient.get).toHaveBeenCalledWith(
      `${DATASET_PATH}/preview`,
      expect.objectContaining({
        params: {},
      }),
    )
  })

  it('supports a custom preview row count', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_PREVIEW,
    })

    await getDatasetPreview(DATASET_ID, {
      rows: 25,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      `${DATASET_PATH}/preview`,
      expect.objectContaining({
        params: {
          rows: 25,
        },
      }),
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET_PREVIEW,
    })

    const controller = new AbortController()

    await getDatasetPreview(DATASET_ID, {
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      `${DATASET_PATH}/preview`,
      expect.objectContaining({
        signal: controller.signal,
      }),
    )
  })

  it('propagates preview failures', async () => {
    const error = new Error('Preview unavailable')

    apiClient.get.mockRejectedValueOnce(error)

    await expect(
      getDatasetPreview(DATASET_ID),
    ).rejects.toBe(error)
  })
})


describe('Dataset deletion API', () => {
  it('deletes the requested dataset', async () => {
    apiClient.delete.mockResolvedValueOnce({
      status: 204,
    })

    expect(
      await deleteDataset(DATASET_ID),
    ).toBeUndefined()

    expect(apiClient.delete).toHaveBeenCalledWith(
      DATASET_PATH,
      expect.any(Object),
    )
  })

  it('forwards the cancellation signal', async () => {
    apiClient.delete.mockResolvedValueOnce({
      status: 204,
    })

    const controller = new AbortController()

    await deleteDataset(DATASET_ID, {
      signal: controller.signal,
    })

    expect(apiClient.delete).toHaveBeenCalledWith(
      DATASET_PATH,
      expect.objectContaining({
        signal: controller.signal,
      }),
    )
  })

  it('propagates deletion failures without retrying', async () => {
    const error = new Error('Dataset is in use')

    apiClient.delete.mockRejectedValueOnce(error)

    await expect(
      deleteDataset(DATASET_ID),
    ).rejects.toBe(error)

    expect(apiClient.delete).toHaveBeenCalledTimes(1)
  })
})


describe('Dataset ID validation', () => {
  it.each([
    null,
    undefined,
    '',
    123,
    {},
    'invalid-id',
    '../models',
    '../../auth/me',
    'https://example.com',
    `${DATASET_ID}/preview`,
    `${DATASET_ID}?rows=100`,
    `${DATASET_ID}#fragment`,
  ])('rejects invalid dataset ID: %s', async (id) => {
    await expect(
      getDataset(id),
    ).rejects.toThrow('Invalid dataset ID.')

    await expect(
      getDatasetPreview(id),
    ).rejects.toThrow('Invalid dataset ID.')

    await expect(
      deleteDataset(id),
    ).rejects.toThrow('Invalid dataset ID.')

    expect(apiClient.get).not.toHaveBeenCalled()

    expect(apiClient.delete).not.toHaveBeenCalled()
  })

  it('accepts an uppercase UUID', async () => {
    apiClient.get.mockResolvedValueOnce({
      data: DATASET,
    })

    const id = DATASET_ID.toUpperCase()

    await getDataset(id)

    expect(apiClient.get).toHaveBeenCalledWith(
      `/datasets/${id}`,
      expect.any(Object),
    )
  })
})
