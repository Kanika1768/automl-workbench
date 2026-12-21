
import {
  beforeEach,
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
  AxiosError,
  CanceledError,
} from 'axios'

import { getDashboardSummary } from '../api/dashboard'
import { useDashboard } from './useDashboard'

import {
  makeEmptyDashboard,
  makePopulatedDashboard,
  createDeferred,
} from '../test/dashboardFixtures'


vi.mock('../api/dashboard', () => ({
  getDashboardSummary: vi.fn(),
}))


describe('useDashboard', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('starts in the loading state', () => {
    const request = createDeferred()

    getDashboardSummary.mockReturnValue(
      request.promise,
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    expect(result.current.status).toBe('loading')
    expect(result.current.isLoading).toBe(true)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.isError).toBe(false)
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()
  })

  it('fetches the dashboard on mount', async () => {
    getDashboardSummary.mockResolvedValue(
      makeEmptyDashboard(),
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(getDashboardSummary).toHaveBeenCalledTimes(1)

    const options =
      getDashboardSummary.mock.calls[0][0]

    expect(options.signal).toBeInstanceOf(AbortSignal)
    expect(options.signal.aborted).toBe(false)
  })

  it('stores a successful dashboard response', async () => {
    const summary = makePopulatedDashboard()

    getDashboardSummary.mockResolvedValue(summary)

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.status).toBe('success')
    })

    expect(result.current.data).toEqual(summary)
    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isError).toBe(false)
  })

  it('handles an empty dashboard response', async () => {
    const summary = makeEmptyDashboard()

    getDashboardSummary.mockResolvedValue(summary)

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.data).toEqual(summary)
  })

  it('handles network failures', async () => {
    getDashboardSummary.mockRejectedValue(
      new AxiosError(
        'Network Error',
        'ERR_NETWORK',
      ),
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Unable to connect to the server. Please check your connection.',
    )

    expect(result.current.data).toBeNull()
    expect(result.current.isLoading).toBe(false)
  })

  it('handles request timeouts', async () => {
    getDashboardSummary.mockRejectedValue(
      new AxiosError(
        'Request timeout',
        'ECONNABORTED',
      ),
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'The request timed out. Please try again.',
    )
  })

  it('sanitizes unexpected errors', async () => {
    getDashboardSummary.mockRejectedValue(
      new Error('Private internal error'),
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Something went wrong. Please try again.',
    )
  })

  it('retries successfully after an error', async () => {
    const summary = makePopulatedDashboard()

    getDashboardSummary
      .mockRejectedValueOnce(
        new Error('Initial failure'),
      )
      .mockResolvedValueOnce(summary)

    const { result } = renderHook(
      () => useDashboard(),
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

    expect(result.current.data).toEqual(summary)
    expect(result.current.error).toBeNull()
    expect(getDashboardSummary).toHaveBeenCalledTimes(2)
  })

  it('clears previous data while reloading', async () => {
    const request = createDeferred()

    getDashboardSummary
      .mockResolvedValueOnce(
        makePopulatedDashboard(),
      )
      .mockReturnValueOnce(request.promise)

    const { result } = renderHook(
      () => useDashboard(),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()

    await act(async () => {
      request.resolve(makeEmptyDashboard())
    })

    expect(result.current.isSuccess).toBe(true)

    expect(
      result.current.data.statistics.total_datasets,
    ).toBe(0)
  })

  it('aborts an outstanding request on unmount', () => {
    const request = createDeferred()

    getDashboardSummary.mockReturnValue(
      request.promise,
    )

    const { unmount } = renderHook(
      () => useDashboard(),
    )

    const signal =
      getDashboardSummary.mock.calls[0][0].signal

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })

  it('aborts the previous request when reloading', () => {
    const first = createDeferred()
    const second = createDeferred()

    getDashboardSummary
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } = renderHook(
      () => useDashboard(),
    )

    const firstSignal =
      getDashboardSummary.mock.calls[0][0].signal

    act(() => {
      result.current.reload()
    })

    const secondSignal =
      getDashboardSummary.mock.calls[1][0].signal

    expect(firstSignal.aborted).toBe(true)
    expect(secondSignal.aborted).toBe(false)
  })

  it('ignores stale successful responses', async () => {
    const first = createDeferred()
    const second = createDeferred()

    getDashboardSummary
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } = renderHook(
      () => useDashboard(),
    )

    act(() => {
      result.current.reload()
    })

    await act(async () => {
      second.resolve(makePopulatedDashboard())
    })

    await act(async () => {
      first.resolve(makeEmptyDashboard())
    })

    expect(result.current.isSuccess).toBe(true)

    expect(
      result.current.data.statistics.total_datasets,
    ).toBe(1)
  })

  it('ignores stale failed responses', async () => {
    const first = createDeferred()
    const second = createDeferred()

    getDashboardSummary
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const { result } = renderHook(
      () => useDashboard(),
    )

    act(() => {
      result.current.reload()
    })

    await act(async () => {
      second.resolve(makePopulatedDashboard())
    })

    await act(async () => {
      first.reject(new Error('Stale failure'))
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })

  it('does not expose obsolete cancellation errors', async () => {
    const first = createDeferred()

    getDashboardSummary
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(
        makePopulatedDashboard(),
      )

    const { result } = renderHook(
      () => useDashboard(),
    )

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    await act(async () => {
      first.reject(new CanceledError())
    })

    expect(result.current.isError).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('provides a stable reload function', async () => {
    getDashboardSummary.mockResolvedValue(
      makeEmptyDashboard(),
    )

    const { result } = renderHook(
      () => useDashboard(),
    )

    const initialReload = result.current.reload

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.reload).toBe(initialReload)
  })
})
