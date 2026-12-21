
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  renderHook,
  waitFor,
} from '@testing-library/react'

import {
  getDataset,
  getDatasetPreview,
} from '../api/datasets'

import { useDatasetPreview } from './useDatasetPreview'


vi.mock('../api/datasets', () => ({
  getDataset: vi.fn(),
  getDatasetPreview: vi.fn(),
}))


const DATASET_A =
  '123e4567-e89b-12d3-a456-426614174000'

const DATASET_B =
  '123e4567-e89b-12d3-a456-426614174001'


function makeMetadata(id = DATASET_A) {
  return {
    id,
    name: 'customer_churn',
    row_count: 100,
    column_count: 2,
    column_names: ['age', 'churn'],
    column_types: {
      age: 'int64',
      churn: 'object',
    },
  }
}


function makePreview(id = DATASET_A) {
  return {
    dataset_id: id,
    columns: ['age', 'churn'],
    rows: [
      [25, 'yes'],
      [40, 'no'],
    ],
    total_rows: 100,
    preview_rows: 2,
  }
}


function mockSuccessfulPreview(id = DATASET_A) {
  getDataset.mockResolvedValueOnce(
    makeMetadata(id),
  )

  getDatasetPreview.mockResolvedValueOnce(
    makePreview(id),
  )
}


function deferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}


describe('Dataset preview loading', () => {
  it('remains idle without a dataset ID', () => {
    const { result } = renderHook(
      () => useDatasetPreview(null),
    )

    expect(result.current.status).toBe('idle')
    expect(result.current.metadata).toBeNull()
    expect(result.current.preview).toBeNull()

    expect(getDataset).not.toHaveBeenCalled()
    expect(getDatasetPreview).not.toHaveBeenCalled()
  })

  it('starts loading when a dataset is selected', () => {
    getDataset.mockReturnValueOnce(
      new Promise(() => {}),
    )

    getDatasetPreview.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    expect(result.current.isLoading).toBe(true)
  })

  it('loads metadata and preview successfully', async () => {
    mockSuccessfulPreview()

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.metadata).toEqual(
      makeMetadata(),
    )

    expect(result.current.preview).toEqual(
      makePreview(),
    )

    expect(result.current.error).toBeNull()
  })

  it('uses the same cancellation signal for both requests', async () => {
    mockSuccessfulPreview()

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    const metadataSignal =
      getDataset.mock.calls[0][1].signal

    const previewSignal =
      getDatasetPreview.mock.calls[0][1].signal

    expect(metadataSignal).toBeInstanceOf(
      AbortSignal,
    )

    expect(previewSignal).toBe(metadataSignal)

    expect(getDataset).toHaveBeenCalledWith(
      DATASET_A,
      expect.objectContaining({
        signal: metadataSignal,
      }),
    )

    expect(getDatasetPreview).toHaveBeenCalledWith(
      DATASET_A,
      expect.objectContaining({
        signal: metadataSignal,
      }),
    )
  })

  it('waits for both requests before reporting success', async () => {
    const previewRequest = deferred()

    getDataset.mockResolvedValueOnce(
      makeMetadata(),
    )

    getDatasetPreview.mockReturnValueOnce(
      previewRequest.promise,
    )

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      previewRequest.resolve(makePreview())
    })

    expect(result.current.isSuccess).toBe(true)
  })
})


describe('Dataset preview failures', () => {
  it('handles metadata retrieval failure', async () => {
    getDataset.mockRejectedValueOnce(
      new Error('Metadata failed'),
    )

    getDatasetPreview.mockResolvedValueOnce(
      makePreview(),
    )

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.metadata).toBeNull()
    expect(result.current.preview).toBeNull()
    expect(result.current.error).toBeTruthy()
  })

  it('handles sample record retrieval failure', async () => {
    getDataset.mockResolvedValueOnce(
      makeMetadata(),
    )

    getDatasetPreview.mockRejectedValueOnce(
      new Error('Preview failed'),
    )

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.metadata).toBeNull()
    expect(result.current.preview).toBeNull()
  })

  it('aborts the sibling request after failure', async () => {
    getDataset.mockRejectedValueOnce(
      new Error('Metadata failed'),
    )

    getDatasetPreview.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    const signal =
      getDatasetPreview.mock.calls[0][1].signal

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(signal.aborted).toBe(true)
  })

  it('recovers after an explicit retry', async () => {
    getDataset.mockRejectedValueOnce(
      new Error('Metadata failed'),
    )

    getDatasetPreview.mockResolvedValueOnce(
      makePreview(),
    )

    mockSuccessfulPreview()

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.error).toBeNull()
  })
})


describe('Dataset preview request lifecycle', () => {
  it('loads a newly selected dataset', async () => {
    mockSuccessfulPreview(DATASET_A)
    mockSuccessfulPreview(DATASET_B)

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetPreview(id),
      {
        initialProps: { id: DATASET_A },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({ id: DATASET_B })

    await waitFor(() => {
      expect(result.current.metadata?.id).toBe(
        DATASET_B,
      )
    })

    expect(
      result.current.preview.dataset_id,
    ).toBe(DATASET_B)
  })

  it('ignores results from the previously selected dataset', async () => {
    const oldMetadata = deferred()
    const oldPreview = deferred()

    getDataset.mockReturnValueOnce(
      oldMetadata.promise,
    )

    getDatasetPreview.mockReturnValueOnce(
      oldPreview.promise,
    )

    mockSuccessfulPreview(DATASET_B)

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetPreview(id),
      {
        initialProps: { id: DATASET_A },
      },
    )

    const oldSignal =
      getDataset.mock.calls[0][1].signal

    rerender({ id: DATASET_B })

    expect(oldSignal.aborted).toBe(true)

    await waitFor(() => {
      expect(result.current.metadata?.id).toBe(
        DATASET_B,
      )
    })

    await act(async () => {
      oldMetadata.resolve(makeMetadata(DATASET_A))
      oldPreview.resolve(makePreview(DATASET_A))
    })

    expect(result.current.metadata.id).toBe(
      DATASET_B,
    )

    expect(
      result.current.preview.dataset_id,
    ).toBe(DATASET_B)
  })

  it('aborts pending requests on unmount', () => {
    getDataset.mockReturnValueOnce(
      new Promise(() => {}),
    )

    getDatasetPreview.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    const signal =
      getDataset.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it('clears visible results when no dataset is selected', async () => {
    mockSuccessfulPreview()

    const { result, rerender } = renderHook(
      ({ id }) => useDatasetPreview(id),
      {
        initialProps: { id: DATASET_A },
      },
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    rerender({ id: null })

    expect(result.current.status).toBe('idle')
    expect(result.current.metadata).toBeNull()
    expect(result.current.preview).toBeNull()
  })

  it('refreshes the currently selected dataset', async () => {
    mockSuccessfulPreview()

    getDataset.mockResolvedValueOnce({
      ...makeMetadata(),
      row_count: 200,
    })

    getDatasetPreview.mockResolvedValueOnce({
      ...makePreview(),
      total_rows: 200,
    })

    const { result } = renderHook(
      () => useDatasetPreview(DATASET_A),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(
        result.current.metadata?.row_count,
      ).toBe(200)
    })

    expect(
      result.current.preview.total_rows,
    ).toBe(200)
  })
})
