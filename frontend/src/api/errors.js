
import axios from 'axios'

import {
  RequestRetryRequiredError,
} from './requestErrors'


const STATUS_MESSAGES = {
  400: 'The request could not be processed.',

  401: 'Authentication is required.',

  403: 'You do not have permission to perform this action.',

  404: 'The requested resource was not found.',

  409: 'The request conflicts with the current resource state.',

  413: 'The uploaded file exceeds the allowed size.',

  422: 'Please check the information you entered.',

  429: 'Too many requests. Please try again later.',

  500: 'An unexpected server error occurred.',

  502: 'The server is temporarily unavailable.',

  503: 'The service is temporarily unavailable.',

  504: 'The server took too long to respond.',
}


export function getApiErrorStatus(error) {
  if (!axios.isAxiosError(error)) {
    return null
  }

  return error.response?.status ?? null
}


export function isRequestCancelled(error) {
  return (
    axios.isCancel(error) ||
    (
      axios.isAxiosError(error) &&
      error.code === 'ERR_CANCELED'
    )
  )
}


export function getApiErrorMessage(
  error,
  fallback = 'Something went wrong. Please try again.',
) {
  if (isRequestCancelled(error)) {
    return 'The request was cancelled.'
  }

  if (error instanceof RequestRetryRequiredError) {
    return error.message
  }

  if (!axios.isAxiosError(error)) {
    return fallback
  }

  if (
    error.code === 'ECONNABORTED' ||
    error.code === 'ETIMEDOUT'
  ) {
    return 'The request timed out. Please try again.'
  }

  if (!error.response) {
    return 'Unable to connect to the server. Please check your connection.'
  }

  const status = error.response.status

  if (status >= 500) {
    return (
      STATUS_MESSAGES[status] ||
      'An unexpected server error occurred.'
    )
  }

  const detail = error.response.data?.detail

  if (
    typeof detail === 'string' &&
    detail.trim().length > 0 &&
    detail.length <= 500
  ) {
    return detail
  }

  return STATUS_MESSAGES[status] || fallback
}
