
import { useCallback, useEffect, useState } from 'react'

import { getDashboardSummary } from '../api/dashboard'

import {
  getApiErrorMessage,
  isRequestCancelled,
} from '../api/errors'


export function useDashboard() {
  const [data, setData] = useState(null)

  const [status, setStatus] = useState('loading')

  const [error, setError] = useState(null)

  const [requestVersion, setRequestVersion] = useState(0)


  const reload = useCallback(() => {
    setStatus('loading')
    setError(null)

    setRequestVersion((previous) => previous + 1)
  }, [])


  useEffect(() => {
    const controller = new AbortController()

    let active = true

    async function loadDashboard() {
      setStatus('loading')
      setError(null)
      setData(null)

      try {
        const summary = await getDashboardSummary({
          signal: controller.signal,
        })

        if (!active || controller.signal.aborted) {
          return
        }

        setData(summary)
        setStatus('success')
      } catch (requestError) {
        if (
          !active ||
          controller.signal.aborted ||
          isRequestCancelled(requestError)
        ) {
          return
        }

        setError(getApiErrorMessage(requestError))
        setStatus('error')
      }
    }

    loadDashboard()

    return () => {
      active = false
      controller.abort()
    }
  }, [requestVersion])


  return {
    data,
    status,
    error,
    reload,
    isLoading: status === 'loading',
    isSuccess: status === 'success',
    isError: status === 'error',
  }
}
