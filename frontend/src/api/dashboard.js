
import { apiClient } from './client'

/**
 * Retrieve the authenticated user's workspace summary.
 *
 * @param {object} options
 * @param {AbortSignal} options.signal
 * @returns {Promise<object>}
 */
export async function getDashboardSummary({ signal } = {}) {
  const response = await apiClient.get('/dashboard/summary', {
    signal,
  })

  return response.data
}
