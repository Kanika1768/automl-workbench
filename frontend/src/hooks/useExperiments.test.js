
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
  listExperiments,
  DEFAULT_EXPERIMENT_PAGE_SIZE,
  MAX_EXPERIMENT_OFFSET,
} from '../api/experiments'

import {
  useExperiments,
} from './useExperiments'

import {
  makeExperiment,
  makeExperimentList,
  EXPERIMENT_ID,
  SECOND_EXPERIMENT_ID,
  THIRD_EXPERIMENT_ID,
} from '../test/experimentFixtures'

import {
  createDeferred,
  makeApiError,
} from '../test/datasetFixtures'


vi.mock('../api/experiments', () => ({
  DEFAULT_EXPERIMENT_PAGE_SIZE: 20,

  MAX_EXPERIMENT_OFFSET: 2_147_483_647,

  listExperiments: vi.fn(),
}))


beforeEach(() => {
  vi.resetAllMocks()
})


function renderExperiments() {
  return renderHook(
    () => useExperiments(),
  )
}


async function waitForSuccess(result) {
  await waitFor(() => {
    expect(
      result.current.isSuccess,
    ).toBe(true)
  })
}


async function waitForRequest(count) {
  await waitFor(() => {
    expect(
      listExperiments,
    ).toHaveBeenCalledTimes(count)
  })
}


function getRequestSignal(index = 0) {
  return listExperiments.mock.calls[index][0].signal
}


function makeResponse({
  experiments = [makeExperiment()],
  total = experiments.length,
  offset = 0,
} = {}) {
  return makeExperimentList(
    experiments,
    {
      total,
      offset,
    },
  )
}


async function renderLoadedExperiments(
  response = makeResponse(),
) {
  listExperiments.mockResolvedValueOnce(
    response,
  )

  const rendered = renderExperiments()

  await waitForSuccess(rendered.result)

  return rendered
}


// ============================================================
// Initial state and successful loading
// ============================================================

describe('Experiment list loading', () => {
  it('starts with an empty loading state', async () => {
    listExperiments.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { result } = renderExperiments()

    await waitForRequest(1)

    expect(result.current.status).toBe('loading')
    expect(result.current.isLoading).toBe(true)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.isError).toBe(false)

    expect(result.current.experiments).toEqual([])
    expect(result.current.error).toBeNull()
    expect(result.current.total).toBe(0)
    expect(result.current.page).toBe(1)

    expect(result.current.pageSize).toBe(
      DEFAULT_EXPERIMENT_PAGE_SIZE,
    )

    expect(result.current.totalPages).toBe(1)

    expect(
      result.current.hasPreviousPage,
    ).toBe(false)

    expect(
      result.current.hasNextPage,
    ).toBe(false)
  })


  it('requests the first page using default pagination', async () => {
    await renderLoadedExperiments()

    expect(listExperiments).toHaveBeenCalledTimes(1)

    expect(listExperiments).toHaveBeenCalledWith({
      limit: DEFAULT_EXPERIMENT_PAGE_SIZE,

      offset: 0,

      signal: expect.any(AbortSignal),
    })
  })


  it('loads experiments successfully', async () => {
    const response = makeResponse()

    const { result } =
      await renderLoadedExperiments(response)

    expect(result.current.experiments).toEqual(
      response.experiments,
    )

    expect(result.current.total).toBe(1)
    expect(result.current.status).toBe('success')
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isError).toBe(false)
    expect(result.current.error).toBeNull()
  })


  it('preserves complete experiment configurations', async () => {
    const experiment = makeExperiment()

    const { result } =
      await renderLoadedExperiments(
        makeResponse({
          experiments: [experiment],
        }),
      )

    expect(
      result.current.experiments[0].configuration,
    ).toEqual(experiment.configuration)

    expect(
      result.current.experiments[0].dataset_id,
    ).toBe(experiment.dataset_id)
  })


  it('supports an empty experiment workspace', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({
          experiments: [],
          total: 0,
        }),
      )

    expect(result.current.experiments).toEqual([])
    expect(result.current.total).toBe(0)
    expect(result.current.page).toBe(1)
    expect(result.current.totalPages).toBe(1)

    expect(
      result.current.hasPreviousPage,
    ).toBe(false)

    expect(
      result.current.hasNextPage,
    ).toBe(false)
  })


  it('preserves the order returned by the backend', async () => {
    const experiments = [
      makeExperiment({
        id: THIRD_EXPERIMENT_ID,
      }),

      makeExperiment({
        id: EXPERIMENT_ID,
      }),

      makeExperiment({
        id: SECOND_EXPERIMENT_ID,
      }),
    ]

    const { result } =
      await renderLoadedExperiments(
        makeResponse({ experiments }),
      )

    expect(
      result.current.experiments.map(
        (experiment) => experiment.id,
      ),
    ).toEqual([
      THIRD_EXPERIMENT_ID,
      EXPERIMENT_ID,
      SECOND_EXPERIMENT_ID,
    ])
  })
})


// ============================================================
// Pagination
// ============================================================

describe('Experiment pagination', () => {
  it.each([
    [0, 1],
    [1, 1],
    [19, 1],
    [20, 1],
    [21, 2],
    [40, 2],
    [41, 3],
    [100, 5],
  ])(
    'calculates pages for %i experiments',
    async (total, expectedPages) => {
      const { result } =
        await renderLoadedExperiments(
          makeResponse({
            experiments:
              total === 0 ? [] : [makeExperiment()],

            total,
          }),
        )

      expect(result.current.totalPages).toBe(
        expectedPages,
      )

      expect(
        result.current.hasNextPage,
      ).toBe(expectedPages > 1)

      expect(
        result.current.hasPreviousPage,
      ).toBe(false)
    },
  )


  it('navigates to the requested page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    const experiment = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
    })

    listExperiments.mockResolvedValueOnce(
      makeResponse({
        experiments: [experiment],
        total: 45,
        offset: 20,
      }),
    )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)

    expect(result.current.experiments).toEqual([
      experiment,
    ])

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })

    expect(
      result.current.hasPreviousPage,
    ).toBe(true)

    expect(
      result.current.hasNextPage,
    ).toBe(true)
  })


  it('supports navigation to the final page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 41 }),
      )

    listExperiments.mockResolvedValueOnce(
      makeResponse({
        experiments: [
          makeExperiment({
            id: THIRD_EXPERIMENT_ID,
          }),
        ],
        total: 41,
        offset: 40,
      }),
    )

    act(() => {
      result.current.goToPage(3)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(3)

    expect(
      result.current.hasPreviousPage,
    ).toBe(true)

    expect(
      result.current.hasNextPage,
    ).toBe(false)

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 40,
      signal: expect.any(AbortSignal),
    })
  })


  it('supports backward navigation', async () => {
    const firstPage = makeResponse({
      total: 45,
    })

    const { result } =
      await renderLoadedExperiments(firstPage)

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 45,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(firstPage)

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)

    act(() => {
      result.current.goToPage(1)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(1)

    expect(result.current.experiments).toEqual(
      firstPage.experiments,
    )

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })

    expect(listExperiments).toHaveBeenCalledTimes(3)
  })


  it.each(
    [
      0,
      -1,
      -100,
      1.5,
      4,
      100,
      '2',
      '',
      NaN,
      Infinity,
      -Infinity,
      null,
      undefined,
      true,
      false,
      {},
      [],
    ].map((value) => [value]),
  )(
    'rejects invalid page value %s',
    async (page) => {
      const { result } =
        await renderLoadedExperiments(
          makeResponse({ total: 45 }),
        )

      const signal = getRequestSignal()

      act(() => {
        result.current.goToPage(page)
      })

      expect(result.current.page).toBe(1)
      expect(result.current.isSuccess).toBe(true)

      expect(
        listExperiments,
      ).toHaveBeenCalledTimes(1)

      expect(signal.aborted).toBe(false)
    },
  )


  it('does not refetch the current page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    act(() => {
      result.current.goToPage(1)
    })

    expect(listExperiments).toHaveBeenCalledTimes(1)
    expect(result.current.isSuccess).toBe(true)
  })


  it('clears previous experiments while loading another page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    const pending = createDeferred()

    listExperiments.mockReturnValueOnce(
      pending.promise,
    )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForRequest(2)

    expect(result.current.page).toBe(2)
    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiments).toEqual([])
    expect(result.current.error).toBeNull()

    expect(result.current.total).toBe(45)
    expect(result.current.totalPages).toBe(3)

    await act(async () => {
      pending.resolve(
        makeResponse({
          total: 45,
          offset: 20,
        }),
      )
    })

    expect(result.current.isSuccess).toBe(true)
  })
})


// ============================================================
// Refresh and reset
// ============================================================

describe('Experiment refresh', () => {
  it('reloads the current experiment list', async () => {
    const { result } =
      await renderLoadedExperiments()

    const updatedExperiment = makeExperiment({
      name: 'Updated experiment',
    })

    listExperiments.mockResolvedValueOnce(
      makeResponse({
        experiments: [updatedExperiment],
      }),
    )

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.experiments).toEqual([
      updatedExperiment,
    ])

    expect(listExperiments).toHaveBeenCalledTimes(2)
  })


  it('clears previous results during reload', async () => {
    const { result } =
      await renderLoadedExperiments()

    const pending = createDeferred()

    listExperiments.mockReturnValueOnce(
      pending.promise,
    )

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    expect(result.current.isLoading).toBe(true)
    expect(result.current.experiments).toEqual([])
    expect(result.current.error).toBeNull()

    await act(async () => {
      pending.resolve(makeResponse())
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('preserves the current page during reload', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 45,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          total: 46,
          offset: 20,
        }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)
    expect(result.current.total).toBe(46)

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })
  })


  it('returns to the first page when reset is requested', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 45,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({ total: 46 }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    act(() => {
      result.current.reload({
        resetPage: true,
      })
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(1)
    expect(result.current.total).toBe(46)

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 0,
      signal: expect.any(AbortSignal),
    })

    expect(listExperiments).toHaveBeenCalledTimes(3)
  })


  it('reloads even when resetting from the first page', async () => {
    const { result } =
      await renderLoadedExperiments()

    listExperiments.mockResolvedValueOnce(
      makeResponse({ total: 2 }),
    )

    act(() => {
      result.current.reload({
        resetPage: true,
      })
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(1)
    expect(result.current.total).toBe(2)
    expect(listExperiments).toHaveBeenCalledTimes(2)
  })
})


// ============================================================
// Error handling and recovery
// ============================================================

describe('Experiment request errors', () => {
  it('handles unexpected request failures', async () => {
    listExperiments.mockRejectedValueOnce(
      new Error('Request failed'),
    )

    const { result } = renderExperiments()

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.status).toBe('error')
    expect(result.current.isLoading).toBe(false)
    expect(result.current.isSuccess).toBe(false)
    expect(result.current.experiments).toEqual([])

    expect(result.current.error).toBe(
      'Something went wrong. Please try again.',
    )
  })


  it.each([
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
      undefined,
      'The requested resource was not found.',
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
    [
      400,
      'Invalid experiment request.',
      'Invalid experiment request.',
    ],
  ])(
    'handles HTTP %i errors',
    async (status, detail, expectedMessage) => {
      listExperiments.mockRejectedValueOnce(
        makeApiError(status, detail),
      )

      const { result } = renderExperiments()

      await waitFor(() => {
        expect(result.current.isError).toBe(true)
      })

      expect(result.current.error).toBe(
        expectedMessage,
      )

      expect(result.current.experiments).toEqual([])
    },
  )


  it('handles network failures', async () => {
    listExperiments.mockRejectedValueOnce({
      isAxiosError: true,
      code: 'ERR_NETWORK',
    })

    const { result } = renderExperiments()

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.error).toBe(
      'Unable to connect to the server. Please check your connection.',
    )
  })


  it.each([
    'ECONNABORTED',
    'ETIMEDOUT',
  ])(
    'handles request timeout %s',
    async (code) => {
      listExperiments.mockRejectedValueOnce({
        isAxiosError: true,
        code,
      })

      const { result } = renderExperiments()

      await waitFor(() => {
        expect(result.current.isError).toBe(true)
      })

      expect(result.current.error).toBe(
        'The request timed out. Please try again.',
      )
    },
  )


  it('recovers after a failed request', async () => {
    listExperiments
      .mockRejectedValueOnce(
        new Error('Request failed'),
      )
      .mockResolvedValueOnce(
        makeResponse(),
      )

    const { result } = renderExperiments()

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.error).toBeNull()
    expect(result.current.experiments).toHaveLength(1)
    expect(listExperiments).toHaveBeenCalledTimes(2)
  })


  it('clears the error immediately when retrying', async () => {
    listExperiments.mockRejectedValueOnce(
      new Error('Request failed'),
    )

    const { result } = renderExperiments()

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    const pending = createDeferred()

    listExperiments.mockReturnValueOnce(
      pending.promise,
    )

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      pending.resolve(makeResponse())
    })

    expect(result.current.isSuccess).toBe(true)
  })


  it('supports retrying a failed subsequent page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    listExperiments
      .mockRejectedValueOnce(
        makeApiError(503),
      )
      .mockResolvedValueOnce(
        makeResponse({
          total: 45,
          offset: 20,
        }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitFor(() => {
      expect(result.current.isError).toBe(true)
    })

    expect(result.current.page).toBe(2)
    expect(result.current.experiments).toEqual([])

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)
    expect(result.current.error).toBeNull()

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: 20,
      offset: 20,
      signal: expect.any(AbortSignal),
    })
  })
})


// ============================================================
// Request cancellation and stale responses
// ============================================================

describe('Experiment request cancellation', () => {
  it('aborts pending requests on unmount', async () => {
    listExperiments.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { unmount } = renderExperiments()

    await waitForRequest(1)

    const signal = getRequestSignal()

    expect(signal.aborted).toBe(false)

    unmount()

    expect(signal.aborted).toBe(true)
  })


  it('aborts the previous request when reloading', async () => {
    listExperiments
      .mockReturnValueOnce(
        new Promise(() => {}),
      )
      .mockResolvedValueOnce(
        makeResponse(),
      )

    const { result } = renderExperiments()

    await waitForRequest(1)

    const oldSignal = getRequestSignal()

    act(() => {
      result.current.reload()
    })

    await waitForSuccess(result)

    const newSignal = getRequestSignal(1)

    expect(oldSignal.aborted).toBe(true)
    expect(newSignal.aborted).toBe(false)
    expect(newSignal).not.toBe(oldSignal)
  })


  it('aborts a pending request when switching pages', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    listExperiments
      .mockReturnValueOnce(
        new Promise(() => {}),
      )
      .mockResolvedValueOnce(
        makeResponse({
          total: 45,
          offset: 40,
        }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForRequest(2)

    const oldSignal = getRequestSignal(1)

    expect(oldSignal.aborted).toBe(false)

    act(() => {
      result.current.goToPage(3)
    })

    await waitForSuccess(result)

    expect(oldSignal.aborted).toBe(true)
    expect(getRequestSignal(2).aborted).toBe(false)
    expect(result.current.page).toBe(3)
  })


  it('ignores obsolete successful responses after reload', async () => {
    const oldRequest = createDeferred()
    const newRequest = createDeferred()

    listExperiments
      .mockReturnValueOnce(oldRequest.promise)
      .mockReturnValueOnce(newRequest.promise)

    const { result } = renderExperiments()

    await waitForRequest(1)

    act(() => {
      result.current.reload()
    })

    await waitForRequest(2)

    const newExperiment = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
    })

    await act(async () => {
      newRequest.resolve(
        makeResponse({
          experiments: [newExperiment],
          total: 1,
        }),
      )
    })

    await act(async () => {
      oldRequest.resolve(
        makeResponse({
          total: 100,
        }),
      )
    })

    expect(result.current.experiments).toEqual([
      newExperiment,
    ])

    expect(result.current.total).toBe(1)
    expect(result.current.isSuccess).toBe(true)
    expect(result.current.error).toBeNull()
  })


  it('ignores obsolete request failures after reload', async () => {
    const oldRequest = createDeferred()

    listExperiments
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce(makeResponse())

    const { result } = renderExperiments()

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
    expect(result.current.experiments).toHaveLength(1)
  })


  it('ignores obsolete page responses', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 45 }),
      )

    const secondPageRequest = createDeferred()
    const thirdPageRequest = createDeferred()

    listExperiments
      .mockReturnValueOnce(
        secondPageRequest.promise,
      )
      .mockReturnValueOnce(
        thirdPageRequest.promise,
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForRequest(2)

    act(() => {
      result.current.goToPage(3)
    })

    await waitForRequest(3)

    const thirdPageExperiment = makeExperiment({
      id: THIRD_EXPERIMENT_ID,
    })

    await act(async () => {
      thirdPageRequest.resolve(
        makeResponse({
          experiments: [thirdPageExperiment],
          total: 45,
          offset: 40,
        }),
      )
    })

    await act(async () => {
      secondPageRequest.resolve(
        makeResponse({
          experiments: [],
          total: 10,
          offset: 20,
        }),
      )
    })

    expect(result.current.page).toBe(3)
    expect(result.current.total).toBe(45)

    expect(result.current.experiments).toEqual([
      thirdPageExperiment,
    ])

    expect(result.current.isSuccess).toBe(true)
    expect(listExperiments).toHaveBeenCalledTimes(3)
  })


  it('does not expose cancelled requests as errors', async () => {
    const oldRequest = createDeferred()

    listExperiments
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce(makeResponse())

    const { result } = renderExperiments()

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

    expect(result.current.isError).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.isSuccess).toBe(true)
  })


  it('does not start another request after unmount', async () => {
    const pending = createDeferred()

    listExperiments.mockReturnValueOnce(
      pending.promise,
    )

    const { unmount } = renderExperiments()

    await waitForRequest(1)

    const signal = getRequestSignal()

    unmount()

    await act(async () => {
      pending.resolve(
        makeResponse({ total: 100 }),
      )
    })

    expect(signal.aborted).toBe(true)
    expect(listExperiments).toHaveBeenCalledTimes(1)
  })
})


// ============================================================
// Automatic page correction
// ============================================================

describe('Experiment page correction', () => {
  it('returns to the last valid page after deletion', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 21 }),
      )

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 21,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          experiments: [],
          total: 20,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({ total: 20 }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(2)

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.page).toBe(1)
      expect(result.current.total).toBe(20)
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.totalPages).toBe(1)

    expect(
      result.current.hasNextPage,
    ).toBe(false)

    expect(listExperiments).toHaveBeenCalledTimes(4)

    expect(
      listExperiments.mock.calls.map(
        ([options]) => options.offset,
      ),
    ).toEqual([0, 20, 20, 0])
  })


  it('corrects multiple removed pages', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 81 }),
      )

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 81,
          offset: 80,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          experiments: [],
          total: 25,
          offset: 80,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          total: 25,
          offset: 20,
        }),
      )

    act(() => {
      result.current.goToPage(5)
    })

    await waitForSuccess(result)

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.page).toBe(2)
      expect(result.current.totalPages).toBe(2)
      expect(result.current.total).toBe(25)
      expect(result.current.isSuccess).toBe(true)
    })

    expect(
      listExperiments.mock.calls.map(
        ([options]) => options.offset,
      ),
    ).toEqual([0, 80, 80, 20])
  })


  it('returns to an empty first page when all experiments are removed', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({ total: 21 }),
      )

    listExperiments
      .mockResolvedValueOnce(
        makeResponse({
          total: 21,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          experiments: [],
          total: 0,
          offset: 20,
        }),
      )
      .mockResolvedValueOnce(
        makeResponse({
          experiments: [],
          total: 0,
        }),
      )

    act(() => {
      result.current.goToPage(2)
    })

    await waitForSuccess(result)

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(result.current.page).toBe(1)
      expect(result.current.total).toBe(0)
      expect(result.current.isSuccess).toBe(true)
    })

    expect(result.current.experiments).toEqual([])
    expect(result.current.totalPages).toBe(1)

    expect(
      result.current.hasPreviousPage,
    ).toBe(false)

    expect(
      result.current.hasNextPage,
    ).toBe(false)
  })
})


// ============================================================
// Backend pagination boundary
// ============================================================

describe('Experiment pagination boundaries', () => {
  const maxAccessiblePage =
    Math.floor(
      MAX_EXPERIMENT_OFFSET /
      DEFAULT_EXPERIMENT_PAGE_SIZE,
    ) + 1

  const largeTotal =
    MAX_EXPERIMENT_OFFSET + 1000


  it('caps the total accessible pages at the backend offset limit', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({
          total: largeTotal,
        }),
      )

    expect(result.current.total).toBe(largeTotal)

    expect(result.current.totalPages).toBe(
      maxAccessiblePage,
    )
  })


  it('rejects navigation beyond the maximum accessible page', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({
          total: largeTotal,
        }),
      )

    act(() => {
      result.current.goToPage(
        maxAccessiblePage + 1,
      )
    })

    expect(result.current.page).toBe(1)
    expect(listExperiments).toHaveBeenCalledTimes(1)
  })


  it('requests the largest accessible offset safely', async () => {
    const { result } =
      await renderLoadedExperiments(
        makeResponse({
          total: largeTotal,
        }),
      )

    const expectedOffset =
      (maxAccessiblePage - 1) *
      DEFAULT_EXPERIMENT_PAGE_SIZE

    listExperiments.mockResolvedValueOnce(
      makeResponse({
        total: largeTotal,
        offset: expectedOffset,
      }),
    )

    act(() => {
      result.current.goToPage(
        maxAccessiblePage,
      )
    })

    await waitForSuccess(result)

    expect(result.current.page).toBe(
      maxAccessiblePage,
    )

    expect(expectedOffset).toBeLessThanOrEqual(
      MAX_EXPERIMENT_OFFSET,
    )

    expect(listExperiments).toHaveBeenLastCalledWith({
      limit: DEFAULT_EXPERIMENT_PAGE_SIZE,
      offset: expectedOffset,
      signal: expect.any(AbortSignal),
    })

    expect(
      result.current.hasNextPage,
    ).toBe(false)

    expect(
      result.current.hasPreviousPage,
    ).toBe(true)
  })
})
