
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
  getExperiment,
} from '../api/experiments'

import {
  useExperiment,
} from './useExperiment'

import {
  EXPERIMENT_ID,
  SECOND_EXPERIMENT_ID,
  THIRD_EXPERIMENT_ID,
  makeExperiment,
} from '../test/experimentFixtures'

import {
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'


vi.mock('../api/experiments', () => ({
  getExperiment: vi.fn(),
}))


beforeEach(() => {
  vi.resetAllMocks()
})


function renderExperiment(
  experimentId = EXPERIMENT_ID,
) {
  return renderHook(
    ({ id }) => useExperiment(id),
    {
      initialProps: {
        id: experimentId,
      },
    },
  )
}


async function waitForSuccess(result) {
  await waitFor(() => {
    expect(
      result.current.isSuccess,
    ).toBe(true)
  })
}


async function waitForError(result) {
  await waitFor(() => {
    expect(
      result.current.isError,
    ).toBe(true)
  })
}


async function waitForRequest(count) {
  await waitFor(() => {
    expect(
      getExperiment,
    ).toHaveBeenCalledTimes(count)
  })
}


function getRequestSignal(index = 0) {
  return getExperiment.mock.calls[index][1].signal
}


async function renderLoadedExperiment(
  experiment = makeExperiment(),
) {
  getExperiment.mockResolvedValueOnce(
    experiment,
  )

  const rendered = renderExperiment(
    experiment.id,
  )

  await waitForSuccess(rendered.result)

  return rendered
}


// ============================================================
// Idle state
// ============================================================

describe('Individual experiment idle state', () => {
  it.each([
    null,
    undefined,
    '',
  ])(
    'remains idle without an experiment ID: %s',
    (id) => {
      const { result } = renderHook(
        () => useExperiment(id),
      )

      expect(result.current.status).toBe('idle')
      expect(result.current.isIdle).toBe(true)
      expect(result.current.isLoading).toBe(false)
      expect(result.current.isSuccess).toBe(false)
      expect(result.current.isError).toBe(false)

      expect(result.current.experiment).toBeNull()
      expect(result.current.error).toBeNull()

      expect(getExperiment).not.toHaveBeenCalled()
    },
  )


  it('does not request an experiment when reloading while idle', () => {
    const { result } = renderExperiment(null)

    act(() => {
      result.current.reload()
    })

    expect(result.current.isIdle).toBe(true)

    expect(getExperiment).not.toHaveBeenCalled()
  })


  it('loads an experiment when an ID becomes available', async () => {
    const experiment = makeExperiment()

    getExperiment.mockResolvedValueOnce(
      experiment,
    )

    const { result, rerender } =
      renderExperiment(null)

    expect(result.current.isIdle).toBe(true)

    rerender({
      id: EXPERIMENT_ID,
    })

    await waitForSuccess(result)

    expect(result.current.experiment).toEqual(
      experiment,
    )

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Loading and successful retrieval
// ============================================================

describe('Individual experiment loading', () => {
  it('starts in the loading state', async () => {
    getExperiment.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result } = renderExperiment()

    await waitForRequest(1)

    expect(result.current.status).toBe('loading')
    expect(result.current.isLoading).toBe(true)
    expect(result.current.isIdle).toBe(false)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.isError).toBe(false)

    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()
  })


  it('requests the selected experiment with an abort signal', async () => {
    await renderLoadedExperiment()

    expect(getExperiment).toHaveBeenCalledWith(
      EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })


  it('loads the complete experiment response', async () => {
    const experiment = makeExperiment()

    const { result } =
      await renderLoadedExperiment(experiment)

    expect(result.current.experiment).toEqual(
      experiment,
    )

    expect(result.current.status).toBe('success')
    expect(result.current.isSuccess).toBe(true)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isIdle).toBe(false)
    expect(result.current.isError).toBe(false)
    expect(result.current.error).toBeNull()
  })


  it('preserves the dataset association', async () => {
    const experiment = makeExperiment()

    const { result } =
      await renderLoadedExperiment(experiment)

    expect(
      result.current.experiment.dataset_id,
    ).toBe(experiment.dataset_id)
  })


  it('preserves the complete ML configuration', async () => {
    const experiment = makeExperiment()

    const { result } =
      await renderLoadedExperiment(experiment)

    expect(
      result.current.experiment.configuration,
    ).toEqual(experiment.configuration)

    expect(
      result.current.experiment.configuration
        .data_preparation,
    ).toEqual(
      experiment.configuration.data_preparation,
    )

    expect(
      result.current.experiment.configuration
        .training,
    ).toEqual(
      experiment.configuration.training,
    )
  })


  it('supports experiments without a description', async () => {
    const experiment = makeExperiment({
      description: null,
    })

    const { result } =
      await renderLoadedExperiment(experiment)

    expect(
      result.current.experiment.description,
    ).toBeNull()
  })


  it('does not refetch when rerendering with the same ID', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    rerender({
      id: EXPERIMENT_ID,
    })

    expect(result.current.isSuccess).toBe(true)

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Error handling
// ============================================================

describe('Individual experiment request errors', () => {
  it('handles unexpected request failures', async () => {
    getExperiment.mockRejectedValueOnce(
      new Error('Request failed'),
    )

    const { result } = renderExperiment()

    await waitForError(result)

    expect(result.current.status).toBe('error')
    expect(result.current.isError).toBe(true)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.isIdle).toBe(false)

    expect(result.current.experiment).toBeNull()

    expect(result.current.error).toBe(
      'Something went wrong. Please try again.',
    )
  })


  it.each([
    [
      400,
      'Invalid experiment request.',
      'Invalid experiment request.',
    ],
    [
      401,
      undefined,
      'Authentication is required.',
    ],
    [
      403,
      undefined,
      'You do not have permission to perform this action.',
    ],
    [
      404,
      'Experiment not found.',
      'Experiment not found.',
    ],
    [
      404,
      undefined,
      'The requested resource was not found.',
    ],
    [
      422,
      undefined,
      'Please check the information you entered.',
    ],
    [
      429,
      undefined,
      'Too many requests. Please try again later.',
    ],
    [
      500,
      'Internal database details',
      'An unexpected server error occurred.',
    ],
    [
      503,
      undefined,
      'The service is temporarily unavailable.',
    ],
  ])(
    'handles HTTP %i with detail %s',
    async (status, detail, expectedMessage) => {
      getExperiment.mockRejectedValueOnce(
        makeApiError(status, detail),
      )

      const { result } = renderExperiment()

      await waitForError(result)

      expect(result.current.error).toBe(
        expectedMessage,
      )

      expect(result.current.experiment).toBeNull()
    },
  )


  it('handles network failures', async () => {
    getExperiment.mockRejectedValueOnce({
      isAxiosError: true,
      code: 'ERR_NETWORK',
    })

    const { result } = renderExperiment()

    await waitForError(result)

    expect(result.current.error).toBe(
      'Unable to connect to the server. Please check your connection.',
    )
  })


  it.each([
    'ECONNABORTED',
    'ETIMEDOUT',
  ])(
    'handles timeout error %s',
    async (code) => {
      getExperiment.mockRejectedValueOnce({
        isAxiosError: true,
        code,
      })

      const { result } = renderExperiment()

      await waitForError(result)

      expect(result.current.error).toBe(
        'The request timed out. Please try again.',
      )
    },
  )


  it('handles API-layer validation failures', async () => {
    getExperiment.mockRejectedValueOnce(
      new TypeError('Invalid experiment ID.'),
    )

    const { result } =
      renderExperiment('invalid-id')

    await waitForError(result)

    expect(result.current.experiment).toBeNull()

    expect(result.current.error).toBe(
      'Something went wrong. Please try again.',
    )
  })
})


// ============================================================
// Refresh and recovery
// ============================================================

describe('Individual experiment refresh', () => {
  it('retrieves the updated experiment on reload', async () => {
    const { result } =
      await renderLoadedExperiment()

    const updated = makeExperiment({
      name: 'Updated classification experiment',
      updated_at: '2026-12-23T11:00:00Z',
    })

    getExperiment.mockResolvedValueOnce(updated)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.experiment).toEqual(
      updated,
    )

    expect(getExperiment).toHaveBeenCalledTimes(2)
  })


  it('clears the previous experiment while refreshing', async () => {
    const { result } =
      await renderLoadedExperiment()

    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()

    await act(async () => {
      pending.resolve(makeExperiment())
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('recovers after a failed request', async () => {
    getExperiment
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(
        makeExperiment(),
      )

    const { result } = renderExperiment()

    await waitForError(result)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.error).toBeNull()
    expect(result.current.experiment).not.toBeNull()

    expect(getExperiment).toHaveBeenCalledTimes(2)
  })


  it('clears previous errors while retrying', async () => {
    getExperiment.mockRejectedValueOnce(
      new Error('Request failed'),
    )

    const { result } = renderExperiment()

    await waitForError(result)

    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.experiment).toBeNull()

    await act(async () => {
      pending.resolve(makeExperiment())
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('handles a failed refresh without exposing outdated data', async () => {
    const { result } =
      await renderLoadedExperiment()

    getExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    act(() => {
      result.current.reload()
    })

    await waitForError(result)

    expect(result.current.experiment).toBeNull()

    expect(result.current.error).toBe(
      'The requested resource was not found.',
    )
  })


  it('supports repeated successful refreshes', async () => {
    const { result } =
      await renderLoadedExperiment()

    for (let index = 1; index <= 3; index += 1) {
      const updated = makeExperiment({
        name: `Experiment revision ${index}`,
      })

      getExperiment.mockResolvedValueOnce(
        updated,
      )

      act(() => {
        result.current.reload()
      })

      await waitForSuccess(result)

      expect(result.current.experiment).toEqual(
        updated,
      )
    }

    expect(getExperiment).toHaveBeenCalledTimes(4)
  })
})


// ============================================================
// Experiment switching
// ============================================================

describe('Individual experiment switching', () => {
  it('retrieves the newly selected experiment', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    const secondExperiment = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
      name: 'Second experiment',
    })

    getExperiment.mockResolvedValueOnce(
      secondExperiment,
    )

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForSuccess(result)

    expect(result.current.experiment).toEqual(
      secondExperiment,
    )

    expect(getExperiment).toHaveBeenLastCalledWith(
      SECOND_EXPERIMENT_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(getExperiment).toHaveBeenCalledTimes(2)
  })


  it('does not display the previous experiment while switching', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()

    const secondExperiment = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
    })

    await act(async () => {
      pending.resolve(secondExperiment)
    })

    expect(result.current.experiment).toEqual(
      secondExperiment,
    )
  })


  it('clears the previous error when switching experiments', async () => {
    getExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    const { result, rerender } =
      renderExperiment()

    await waitForError(result)

    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.experiment).toBeNull()

    await act(async () => {
      pending.resolve(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
        }),
      )
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('returns to idle when the experiment ID is removed', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    rerender({
      id: null,
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })


  it('starts a fresh request when returning to an earlier experiment', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    const secondRequest = createDeferred()
    const returningRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(
        secondRequest.promise,
      )
      .mockReturnValueOnce(
        returningRequest.promise,
      )

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    rerender({
      id: EXPERIMENT_ID,
    })

    await waitForRequest(3)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()

    const updatedExperiment = makeExperiment({
      name: 'Freshly retrieved experiment',
    })

    await act(async () => {
      returningRequest.resolve(
        updatedExperiment,
      )
    })

    await act(async () => {
      secondRequest.resolve(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
        }),
      )
    })

    expect(result.current.experiment).toEqual(
      updatedExperiment,
    )

    expect(result.current.isSuccess).toBe(true)
  })


  it('does not reuse a previous error when returning to an experiment', async () => {
    getExperiment.mockRejectedValueOnce(
      makeApiError(404),
    )

    const { result, rerender } =
      renderExperiment()

    await waitForError(result)

    getExperiment.mockReturnValueOnce(
      new Promise(() => {}),
    )

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    const returningRequest = createDeferred()

    getExperiment.mockReturnValueOnce(
      returningRequest.promise,
    )

    rerender({
      id: EXPERIMENT_ID,
    })

    await waitForRequest(3)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.experiment).toBeNull()

    await act(async () => {
      returningRequest.resolve(
        makeExperiment(),
      )
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('starts fresh when reselecting an experiment after idle', async () => {
    const { result, rerender } =
      await renderLoadedExperiment()

    rerender({
      id: null,
    })

    expect(result.current.isIdle).toBe(true)

    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    rerender({
      id: EXPERIMENT_ID,
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiment).toBeNull()

    await act(async () => {
      pending.resolve(makeExperiment())
    })

    expect(result.current.isSuccess).toBe(true)
  })
})


// ============================================================
// Request cancellation and stale responses
// ============================================================

describe('Individual experiment cancellation', () => {
  it('aborts a pending request on unmount', async () => {
    getExperiment.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderExperiment()

    await waitForRequest(1)

    const signal = getRequestSignal()

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })


  it('aborts the previous request on reload', async () => {
    getExperiment
      .mockReturnValueOnce(
        new Promise(() => {}),
      )
      .mockResolvedValueOnce(
        makeExperiment(),
      )

    const { result } = renderExperiment()

    await waitForRequest(1)

    const oldSignal = getRequestSignal()

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(oldSignal.aborted).toBe(true)

    expect(
      getRequestSignal(1).aborted,
    ).toBe(false)

    expect(
      getRequestSignal(1),
    ).not.toBe(oldSignal)
  })


  it('aborts a pending request when switching IDs', async () => {
    getExperiment
      .mockReturnValueOnce(
        new Promise(() => {}),
      )
      .mockResolvedValueOnce(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
        }),
      )

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    const oldSignal = getRequestSignal()

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForSuccess(result)

    expect(oldSignal.aborted).toBe(true)

    expect(
      getRequestSignal(1).aborted,
    ).toBe(false)

    expect(result.current.experiment.id).toBe(
      SECOND_EXPERIMENT_ID,
    )
  })


  it('aborts the request when returning to idle', async () => {
    getExperiment.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    const signal = getRequestSignal()

    rerender({
      id: null,
    })

    expect(signal.aborted).toBe(true)
    expect(result.current.isIdle).toBe(true)

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })


  it('ignores obsolete successful responses after reload', async () => {
    const oldRequest = createDeferred()
    const newRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise)

    const { result } = renderExperiment()

    await waitForRequest(1)

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    const updated = makeExperiment({
      name: 'Updated experiment',
    })

    await act(async () => {
      newRequest.resolve(updated)
    })

    await act(async () => {
      oldRequest.resolve(
        makeExperiment({
          name: 'Obsolete experiment',
        }),
      )
    })

    expect(result.current.experiment).toEqual(
      updated,
    )

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })


  it('ignores obsolete errors after reload', async () => {
    const oldRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce(makeExperiment())

    const { result } = renderExperiment()

    await waitForRequest(1)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    await act(async () => {
      oldRequest.reject(
        new Error('Obsolete request failed'),
      )
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })


  it('ignores obsolete responses after switching experiments', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    const secondExperiment = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
    })

    await act(async () => {
      secondRequest.resolve(secondExperiment)
    })

    await act(async () => {
      firstRequest.resolve(makeExperiment())
    })

    expect(result.current.experiment).toEqual(
      secondExperiment,
    )

    expect(result.current.isSuccess).toBe(true)
  })


  it('ignores obsolete errors after switching experiments', async () => {
    const firstRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(firstRequest.promise)
      .mockResolvedValueOnce(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
        }),
      )

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForSuccess(result)

    await act(async () => {
      firstRequest.reject(
        makeApiError(500),
      )
    })

    expect(result.current.experiment.id).toBe(
      SECOND_EXPERIMENT_ID,
    )

    expect(result.current.error).toBeNull()
    expect(result.current.isSuccess).toBe(true)
  })


  it('preserves the latest experiment during rapid switching', async () => {
    const firstRequest = createDeferred()
    const secondRequest = createDeferred()
    const thirdRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise)
      .mockReturnValueOnce(thirdRequest.promise)

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    rerender({
      id: SECOND_EXPERIMENT_ID,
    })

    await waitForRequest(2)

    rerender({
      id: THIRD_EXPERIMENT_ID,
    })

    await waitForRequest(3)

    const thirdExperiment = makeExperiment({
      id: THIRD_EXPERIMENT_ID,
    })

    await act(async () => {
      thirdRequest.resolve(thirdExperiment)
    })

    await act(async () => {
      secondRequest.resolve(
        makeExperiment({
          id: SECOND_EXPERIMENT_ID,
        }),
      )

      firstRequest.resolve(makeExperiment())
    })

    expect(result.current.experiment).toEqual(
      thirdExperiment,
    )

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()

    expect(getRequestSignal(0).aborted).toBe(true)
    expect(getRequestSignal(1).aborted).toBe(true)
    expect(getRequestSignal(2).aborted).toBe(false)
  })


  it('does not expose obsolete cancellation errors', async () => {
    const oldRequest = createDeferred()

    getExperiment
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce(makeExperiment())

    const { result } = renderExperiment()

    await waitForRequest(1)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    await act(async () => {
      oldRequest.reject({
        isAxiosError: true,
        code: 'ERR_CANCELED',
      })
    })

    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })


  it('ignores late responses after returning to idle', async () => {
    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    const { result, rerender } =
      renderExperiment()

    await waitForRequest(1)

    rerender({
      id: null,
    })

    await act(async () => {
      pending.resolve(makeExperiment())
    })

    expect(result.current.isIdle).toBe(true)
    expect(result.current.experiment).toBeNull()
    expect(result.current.error).toBeNull()
  })


  it('does not start another request after unmount', async () => {
    const pending = createDeferred()

    getExperiment.mockReturnValueOnce(
      pending.promise,
    )

    const { unmount } = renderExperiment()

    await waitForRequest(1)

    const signal = getRequestSignal()

    unmount()

    await act(async () => {
      pending.resolve(makeExperiment())
    })

    expect(signal.aborted).toBe(true)

    expect(getExperiment).toHaveBeenCalledTimes(1)
  })
})
