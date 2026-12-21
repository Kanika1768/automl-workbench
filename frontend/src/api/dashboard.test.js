
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { apiClient } from './client'
import { getDashboardSummary } from './dashboard'


vi.mock('./client', () => ({
  apiClient: {
    get: vi.fn(),
  },
}))


describe('Dashboard API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('requests the dashboard summary endpoint', async () => {
    apiClient.get.mockResolvedValue({
      data: {},
    })

    await getDashboardSummary()

    expect(apiClient.get).toHaveBeenCalledTimes(1)

    expect(apiClient.get).toHaveBeenCalledWith(
      '/dashboard/summary',
      {
        signal: undefined,
      },
    )
  })

  it('returns the response data', async () => {
    const summary = {
      statistics: {
        total_datasets: 1,
        total_experiments: 1,
        total_training_runs: 1,
        total_registered_models: 1,
      },
      training_run_counts: {
        pending: 0,
        running: 0,
        succeeded: 1,
        failed: 0,
      },
      recent_datasets: [],
      recent_experiments: [],
      recent_models: [],
    }

    apiClient.get.mockResolvedValue({
      data: summary,
    })

    await expect(
      getDashboardSummary(),
    ).resolves.toEqual(summary)
  })

  it('forwards the abort signal', async () => {
    const controller = new AbortController()

    apiClient.get.mockResolvedValue({
      data: {},
    })

    await getDashboardSummary({
      signal: controller.signal,
    })

    expect(apiClient.get).toHaveBeenCalledWith(
      '/dashboard/summary',
      {
        signal: controller.signal,
      },
    )
  })

  it('propagates request failures', async () => {
    const error = new Error('Request failed')

    apiClient.get.mockRejectedValue(error)

    await expect(
      getDashboardSummary(),
    ).rejects.toBe(error)
  })
})
