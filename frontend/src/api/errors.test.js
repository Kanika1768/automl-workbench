
import axios from 'axios'

import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  getApiErrorStatus,
  getApiErrorMessage,
  isRequestCancelled,
} from './errors'
import {
  RequestRetryRequiredError,
} from './requestErrors'

function createHttpError(status, data = {}) {
  return new axios.AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    undefined,
    undefined,
    {
      status,
      data,
      statusText: 'Error',
      headers: {},
    }
  )
}


describe('API error status', () => {
  it.each([
    400, 401, 403, 404, 409,
    413, 422, 429, 500, 503,
  ])('extracts HTTP status %i', (status) => {
    expect(
      getApiErrorStatus(createHttpError(status))
    ).toBe(status)
  })

  it('returns null for non-Axios errors', () => {
    expect(
      getApiErrorStatus(new Error('Unknown'))
    ).toBeNull()
  })

  it('returns null for network errors', () => {
    const error = new axios.AxiosError(
      'Network error',
      'ERR_NETWORK'
    )

    expect(getApiErrorStatus(error)).toBeNull()
  })
})


describe('Request cancellation', () => {
  it('recognizes cancelled requests', () => {
    expect(
      isRequestCancelled(
        new axios.CanceledError('Cancelled')
      )
    ).toBe(true)
  })

  it('recognizes cancellation error codes', () => {
    expect(
      isRequestCancelled(
        new axios.AxiosError(
          'Cancelled',
          'ERR_CANCELED'
        )
      )
    ).toBe(true)
  })

  it('does not classify ordinary errors as cancellation', () => {
    expect(
      isRequestCancelled(new Error('Unknown'))
    ).toBe(false)
  })
})


describe('API error messages', () => {
  it('returns a backend client error message', () => {
    const error = createHttpError(400, {
      detail: 'Invalid dataset format.',
    })

    expect(getApiErrorMessage(error)).toBe(
      'Invalid dataset format.'
    )
  })

  it('returns invalid credential messages', () => {
    const error = createHttpError(401, {
      detail: 'Invalid email or password.',
    })

    expect(getApiErrorMessage(error)).toBe(
      'Invalid email or password.'
    )
  })

  it('returns duplicate registration messages', () => {
    const error = createHttpError(409, {
      detail: 'Email address is already registered.',
    })

    expect(getApiErrorMessage(error)).toBe(
      'Email address is already registered.'
    )
  })

  it.each([
    null,
    undefined,
    '',
    '   ',
    {},
    [],
    123,
    'x'.repeat(501),
  ])('ignores invalid error details: %j', (detail) => {
    const error = createHttpError(422, { detail })

    expect(getApiErrorMessage(error)).toBe(
      'Please check the information you entered.'
    )
  })

  it.each([
    [400, 'The request could not be processed.'],
    [401, 'Authentication is required.'],
    [403, 'You do not have permission to perform this action.'],
    [404, 'The requested resource was not found.'],
    [409, 'The request conflicts with the current resource state.'],
    [413, 'The uploaded file exceeds the allowed size.'],
    [422, 'Please check the information you entered.'],
    [429, 'Too many requests. Please try again later.'],
    [500, 'An unexpected server error occurred.'],
    [502, 'The server is temporarily unavailable.'],
    [503, 'The service is temporarily unavailable.'],
    [504, 'The server took too long to respond.'],
  ])('provides a fallback for status %i', (status, message) => {
    expect(
      getApiErrorMessage(createHttpError(status))
    ).toBe(message)
  })

  it.each([500, 502, 503, 504, 599])(
    'does not expose server error details for %i',
    (status) => {
      const error = createHttpError(status, {
        detail: 'Sensitive internal server information.',
      })

      expect(
        getApiErrorMessage(error)
      ).not.toContain('Sensitive')
    }
  )

  it.each(['ECONNABORTED', 'ETIMEDOUT'])(
    'handles timeout code %s',
    (code) => {
      const error = new axios.AxiosError(
        'Timeout',
        code
      )

      expect(getApiErrorMessage(error)).toBe(
        'The request timed out. Please try again.'
      )
    }
  )

  it('handles network failures', () => {
    const error = new axios.AxiosError(
      'Network error',
      'ERR_NETWORK'
    )

    expect(getApiErrorMessage(error)).toBe(
      'Unable to connect to the server. Please check your connection.'
    )
  })

  it('handles cancelled requests', () => {
    expect(
      getApiErrorMessage(
        new axios.CanceledError()
      )
    ).toBe('The request was cancelled.')
  })

  it('provides a default message for unknown errors', () => {
    expect(
      getApiErrorMessage(new Error('Internal error'))
    ).toBe('Something went wrong. Please try again.')
  })

  it('supports a custom fallback message', () => {
    expect(
      getApiErrorMessage(
        new Error('Internal error'),
        'Unable to load datasets.'
      )
    ).toBe('Unable to load datasets.')
  })

  it('handles unknown HTTP status codes', () => {
    expect(
      getApiErrorMessage(
        createHttpError(418),
        'Unexpected response.'
      )
    ).toBe('Unexpected response.')
  })
})

describe('Session renewal errors', () => {
  it('preserves the manual resubmission message', () => {
    const error = new RequestRetryRequiredError()

    expect(
      getApiErrorMessage(error),
    ).toBe(
      'Your session has been renewed. Please submit the request again.',
    )
  })

  it('does not assign an HTTP status to session renewal errors', () => {
    const error = new RequestRetryRequiredError()

    expect(
      getApiErrorStatus(error),
    ).toBeNull()
  })

  it('does not classify session renewal as cancellation', () => {
    const error = new RequestRetryRequiredError()

    expect(
      isRequestCancelled(error),
    ).toBe(false)
  })
})
