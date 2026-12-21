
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

import { listDatasets } from '../api/datasets'
import { useDatasets } from './useDatasets'


vi.mock('../api/datasets', () => ({
  DEFAULT_DATASET_PAGE_SIZE: 20,
  listDatasets: vi.fn(),
}))


function makeDataset(id = 'dataset-1') {
  return {
    id,
    name: id,
    row_count: 100,
    column_count: 5,
    file_size_bytes: 2048,
  }
}


function makeResponse({
  datasets = [makeDataset()],
  total = datasets.length,
  offset = 0,
} = {}) {
  return {
    datasets,
    total,
    limit: 20,
    offset,
  }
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


describe('Dataset list loading', () => {
  it('starts in the loading state', () => {
    listDatasets.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    expect(result.current.isLoading).toBe(true)
    expect(result.current.datasets).toEqual([])
    expect(result.current.page).toBe(1)
  })

  it('loads datasets successfully', async () => {
    const response = makeResponse()

    listDatasets.mockResolvedValueOnce(response)

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.datasets).toEqual(
      response.datasets,
    )

    expect(result.current.total).toBe(1)
    expect(result.current.error).toBeNull()
  })

  it('requests the first page by default', async () => {
    listDatasets.mockResolvedValueOnce(
      makeResponse(),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(listDatasets).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })
  })

  it('supports an empty dataset workspace', async () => {
    listDatasets.mockResolvedValueOnce(
      makeResponse({ datasets: [] }),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.datasets).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.totalPages).toBe(1)
    expect(result.current.hasNextPage).toBe(false)
    expect(result.current.hasPreviousPage).toBe(false)
  })

  it('handles request failures', async () => {
    listDatasets.mockRejectedValueOnce(
      new Error('Request failed'),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Something went wrong. Please try again.',
    )

    expect(result.current.datasets).toEqual([])
  })
})


describe('Dataset pagination', () => {
  it('calculates the total number of pages', async () => {
    listDatasets.mockResolvedValueOnce(
      makeResponse({ total: 45 }),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.totalPages).toBe(3)
    expect(result.current.hasNextPage).toBe(true)
    expect(result.current.hasPreviousPage).toBe(false)
  })

  it('loads the requested page', async () => {
    listDatasets
      .mockResolvedValueOnce(
        makeResponse({ total: 45 }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          datasets: [makeDataset('page-2')],
          total: 45,
          offset: 20,
        }),
      )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
      expect(result.current.page).toBe(2)
    })

    expect(listDatasets).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })

    expect(result.current.datasets[0].id).toBe(
      'page-2',
    )

    expect(result.current.hasPreviousPage).toBe(true)
  })

  it.each([0, -1, 1.5, 4, '2', NaN])(
    'ignores invalid page number %s',
    async (page) => {
      listDatasets.mockResolvedValueOnce(
        makeResponse({ total: 45 }),
      )

      const { result } = renderHook(
        () => useDatasets(),
      )

      await waitFor(() => {
        expect(result.current.isSuccess).toBe(true)
      })

      act(() => {
        result.current.goToPage(page)
      })

      expect(result.current.page).toBe(1)
      expect(listDatasets).toHaveBeenCalledTimes(1)
    },
  )

  it('does not refetch the current page', async () => {
    listDatasets.mockResolvedValueOnce(
      makeResponse({ total: 45 }),
    )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(1)
    })

    expect(listDatasets).toHaveBeenCalledTimes(1)
  })

  it('corrects the page after deleting the last item', async () => {
    listDatasets
      .mockResolvedValueOnce(
        makeResponse({ total: 21 }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          total: 21,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          datasets: [],
          total: 20,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({ total: 20 }),
      )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.page).toBe(2)
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.page).toBe(1)
      expect(result.current.total).toBe(20)
      expect(result.current.isSuccess).toBe(true)
    })

    expect(listDatasets).toHaveBeenCalledTimes(4)
  })
})


describe('Dataset refresh', () => {
  it('refreshes the dataset list', async () => {
    listDatasets
      .mockResolvedValueOnce(makeResponse())
      .mockResolvedValueOnce(
        makeResponse({
          datasets: [makeDataset('new-dataset')],
        }),
      )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.datasets[0]?.id).toBe(
        'new-dataset',
      )
    })

    expect(listDatasets).toHaveBeenCalledTimes(2)
  })

  it('recovers after a failed request', async () => {
    listDatasets
      .mockRejectedValueOnce(new Error('Failed'))
      .mockResolvedValueOnce(makeResponse())

    const { result } = renderHook(
      () => useDatasets(),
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

  it('returns to the first page after upload', async () => {
    listDatasets
      .mockResolvedValueOnce(
        makeResponse({ total: 45 }),
      )
      .mockResolvedValueOnce(
        makeResponse({ total: 45, offset: 20 }),
      )
      .mockResolvedValueOnce(
        makeResponse({ total: 46 }),
      )

    const { result } = renderHook(
      () => useDatasets(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.page).toBe(2)
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload({ resetPage: true })
    })

    await waitFor(() => {
      expect(result.current.page).toBe(1)
      expect(result.current.total).toBe(46)
      expect(result.current.isSuccess).toBe(true)
    })
  })
})


describe('Dataset request cancellation', () => {
  it('aborts requests when the hook unmounts', () => {
    listDatasets.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderHook(
      () => useDatasets(),
    )

    const signal =
      listDatasets.mock.calls[0][0].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it('ignores stale responses after refresh', async () => {
    const oldRequest = deferred()
    const newRequest = deferred()

    listDatasets
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise)

    const { result } = renderHook(
      () => useDatasets(),
    )

    const oldSignal =
      listDatasets.mock.calls[0][0].signal

    act(() => {
      result.current.reload()
    })

    expect(oldSignal.aborted).toBe(true)

    await act(async () => {
      newRequest.resolve(
        makeResponse({
          datasets: [makeDataset('new')],
        }),
      )
    })

    await act(async () => {
      oldRequest.resolve(
        makeResponse({
          datasets: [makeDataset('old')],
        }),
      )
    })

    expect(result.current.datasets[0].id).toBe('new')
    expect(result.current.isSuccess).toBe(true)
  })

  it('ignores failures from obsolete requests', async () => {
    const oldRequest = deferred()

    listDatasets
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce(makeResponse())

    const { result } = renderHook(
      () => useDatasets(),
    )

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    await act(async () => {
      oldRequest.reject(new Error('Old failure'))
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })
})
