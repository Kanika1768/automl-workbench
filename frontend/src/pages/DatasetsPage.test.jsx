
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { DatasetsPage } from './DatasetsPage'

import {
  listDatasets,
  uploadDataset,
  getDataset,
  getDatasetPreview,
  deleteDataset,
} from '../api/datasets'

import {
  RequestRetryRequiredError,
} from '../api/requestErrors'

import {
  DATASET_ID,
  makeDataset,
  makeDatasetList,
  makePreview,
  makeCsvFile,
  makeApiError,
  createDeferred,
  mockNativeDialogs,
} from '../test/datasetFixtures'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../api/datasets', () => ({
  DEFAULT_DATASET_PAGE_SIZE: 20,
  listDatasets: vi.fn(),
  uploadDataset: vi.fn(),
  getDataset: vi.fn(),
  getDatasetPreview: vi.fn(),
  deleteDataset: vi.fn(),
}))


mockNativeDialogs()


function renderPage() {
  return {
    ...render(
    <MemoryRouter initialEntries={['/datasets']}>
      <DatasetsPage />
      </MemoryRouter>,
      ),
    user: userEvent.setup(),
  }
}


async function renderPopulatedPage() {
  listDatasets.mockResolvedValueOnce(
    makeDatasetList(),
  )

  const view = renderPage()

  await screen.findByRole('button', {
    name: 'Preview customer_churn',
  })

  return view
}


async function openDeleteDialog(user) {
  await user.click(
    screen.getByRole('button', {
      name: 'Delete customer_churn',
    }),
  )

  return screen.getByRole('dialog', {
    name: 'Delete dataset?',
  })
}


function getConfirmButton(dialog) {
  return within(dialog).getByRole('button', {
    name: 'Delete dataset',
  })
}


describe('Dataset workspace states', () => {
  it('displays the dataset page heading', () => {
    listDatasets.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByRole('heading', {
        name: 'Datasets',
      }),
    ).toBeInTheDocument()
  })

  it('displays the loading state', () => {
    listDatasets.mockReturnValueOnce(
      new Promise(() => {}),
    )

    renderPage()

    expect(
      screen.getByText('Loading datasets...'),
    ).toBeInTheDocument()
  })

  it('displays an empty workspace', async () => {
    listDatasets.mockResolvedValueOnce(
      makeDatasetList([]),
    )

    renderPage()

    expect(
      await screen.findByText('No datasets yet'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Upload your first dataset',
      }),
    ).toBeInTheDocument()
  })

  it('displays uploaded datasets', async () => {
    await renderPopulatedPage()

    expect(
      screen.getByRole('table', {
        name: 'Uploaded datasets',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText('customer_churn'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('customer_churn.csv'),
    ).toBeInTheDocument()
  })

  it('displays and recovers from listing failures', async () => {
    listDatasets
      .mockRejectedValueOnce(
        new Error('Network failure'),
      )
      .mockResolvedValueOnce(
        makeDatasetList(),
      )

    const { user } = renderPage()

    expect(
      await screen.findByText(
        'Unable to load datasets',
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(
      await screen.findByText('customer_churn'),
    ).toBeInTheDocument()
  })

  it('refreshes the dataset list', async () => {
    const { user } = await renderPopulatedPage()

    listDatasets.mockResolvedValueOnce(
      makeDatasetList([
        makeDataset({
          name: 'updated_dataset',
        }),
      ]),
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Refresh',
      }),
    )

    expect(
      await screen.findByText('updated_dataset'),
    ).toBeInTheDocument()

    expect(listDatasets)
      .toHaveBeenCalledTimes(2)
  })
})


describe('Dataset workspace pagination', () => {
  it('loads the next dataset page', async () => {
    listDatasets
      .mockResolvedValueOnce(
        makeDatasetList(
          [makeDataset()],
          { total: 21 },
        ),
      )
      .mockResolvedValueOnce(
        makeDatasetList(
          [
            makeDataset({
              name: 'second_page_dataset',
            }),
          ],
          {
            total: 21,
            offset: 20,
          },
        ),
      )

    const { user } = renderPage()

    const nextButton = await screen.findByRole(
      'button',
      { name: 'Next dataset page' },
    )

    await user.click(nextButton)

    expect(
      await screen.findByText(
        'second_page_dataset',
      ),
    ).toBeInTheDocument()

    expect(listDatasets)
      .toHaveBeenLastCalledWith({
        limit: 20,
        offset: 20,
        signal: expect.any(AbortSignal),
      })

    expect(
      screen.getByRole('button', {
        name: 'Next dataset page',
      }),
    ).toBeDisabled()
  })
})


describe('Dataset upload integration', () => {
  it('opens and cancels the upload dialog', async () => {
    const { user } = await renderPopulatedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Upload dataset',
      }),
    )

    const dialog = screen.getByRole('dialog', {
      name: 'Upload dataset',
    })

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(
      screen.queryByRole('dialog', {
        name: 'Upload dataset',
      }),
    ).not.toBeInTheDocument()

    expect(uploadDataset)
      .not.toHaveBeenCalled()
  })

  it('uploads a dataset and refreshes the list', async () => {
    const dataset = makeDataset()

    listDatasets
      .mockResolvedValueOnce(
        makeDatasetList([]),
      )
      .mockResolvedValueOnce(
        makeDatasetList([dataset]),
      )

    uploadDataset.mockResolvedValueOnce(dataset)

    const { user } = renderPage()

    await user.click(
      await screen.findByRole('button', {
        name: 'Upload your first dataset',
      }),
    )

    const dialog = screen.getByRole('dialog', {
      name: 'Upload dataset',
    })

    fireEvent.change(
      within(dialog).getByLabelText(
        'Select CSV file',
      ),
      {
        target: {
          files: [makeCsvFile()],
        },
      },
    )

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Upload dataset',
      }),
    )

    expect(
      await screen.findByText(
        'Dataset "customer_churn" uploaded successfully.',
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByRole('button', {
        name: 'Preview customer_churn',
      }),
    ).toBeInTheDocument()

    expect(uploadDataset)
      .toHaveBeenCalledTimes(1)

    expect(listDatasets)
      .toHaveBeenCalledTimes(2)
  })
})


describe('Dataset preview integration', () => {
  it('loads metadata and sample records', async () => {
    getDataset.mockResolvedValueOnce(
      makeDataset(),
    )

    getDatasetPreview.mockResolvedValueOnce(
      makePreview(),
    )

    const { user } = await renderPopulatedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Preview customer_churn',
      }),
    )

    expect(
      await screen.findByRole('table', {
        name: 'Dataset preview records',
      }),
    ).toBeInTheDocument()

    expect(getDataset).toHaveBeenCalledWith(
      DATASET_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    expect(getDatasetPreview).toHaveBeenCalledWith(
      DATASET_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )
  })

  it('closes the preview and cancels pending requests', async () => {
    getDataset.mockReturnValueOnce(
      new Promise(() => {}),
    )

    getDatasetPreview.mockReturnValueOnce(
      new Promise(() => {}),
    )

    const { user } = await renderPopulatedPage()

    await user.click(
      screen.getByRole('button', {
        name: 'Preview customer_churn',
      }),
    )

    const signal =
      getDataset.mock.calls[0][1].signal

    await user.click(
      screen.getByRole('button', {
        name: 'Close preview',
      }),
    )

    expect(signal.aborted).toBe(true)

    expect(
      screen.queryByRole('dialog', {
        name: 'Dataset preview',
      }),
    ).not.toBeInTheDocument()
  })
})


describe('Dataset deletion integration', () => {
  it('requires confirmation before deletion', async () => {
    const { user } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    expect(dialog).toHaveAccessibleDescription(
      'Are you sure you want to delete "customer_churn"? This action cannot be undone.',
    )

    expect(deleteDataset)
      .not.toHaveBeenCalled()
  })

  it('cancels deletion without modifying data', async () => {
    const { user } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(deleteDataset)
      .not.toHaveBeenCalled()

    expect(
      screen.getByText('customer_churn'),
    ).toBeInTheDocument()
  })

  it('deletes a dataset and refreshes the list', async () => {
    const { user } = await renderPopulatedPage()

    deleteDataset.mockResolvedValueOnce(undefined)

    listDatasets.mockResolvedValueOnce(
      makeDatasetList([]),
    )

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    expect(
      await screen.findByText(
        'Dataset "customer_churn" deleted successfully.',
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByText('No datasets yet'),
    ).toBeInTheDocument()

    expect(deleteDataset).toHaveBeenCalledWith(
      DATASET_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    expect(deleteDataset)
      .toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate deletion while pending', async () => {
    const request = createDeferred()

    deleteDataset.mockReturnValueOnce(
      request.promise,
    )

    const { user } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    const pendingButton =
      within(dialog).getByRole('button', {
        name: 'Processing...',
      })

    expect(pendingButton).toBeDisabled()

    await user.click(pendingButton)

    expect(deleteDataset)
      .toHaveBeenCalledTimes(1)

    listDatasets.mockResolvedValueOnce(
      makeDatasetList([]),
    )

    await act(async () => {
      request.resolve()
    })
  })

  it('handles datasets referenced by experiments', async () => {
    deleteDataset.mockRejectedValueOnce(
      makeApiError(409, 'Dataset is in use.'),
    )

    const { user } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(
      'This dataset is being used by an experiment.',
    )

    expect(getConfirmButton(dialog))
      .toBeEnabled()

    expect(listDatasets)
      .toHaveBeenCalledTimes(1)
  })

  it('refreshes after a dataset is no longer available', async () => {
    deleteDataset.mockRejectedValueOnce(
      makeApiError(404, 'Dataset not found.'),
    )

    const { user } = await renderPopulatedPage()

    listDatasets.mockResolvedValueOnce(
      makeDatasetList([]),
    )

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    expect(
      await screen.findByText(
        'The dataset is no longer available.',
      ),
    ).toBeInTheDocument()

    expect(
      await screen.findByText('No datasets yet'),
    ).toBeInTheDocument()
  })

  it.each([
    new Error('Connection interrupted'),
    makeApiError(500, 'Server error'),
  ])(
    'refreshes after an uncertain deletion outcome',
    async (error) => {
      deleteDataset.mockRejectedValueOnce(error)

      const { user } = await renderPopulatedPage()

      listDatasets.mockResolvedValueOnce(
        makeDatasetList(),
      )

      const dialog = await openDeleteDialog(user)

      await user.click(getConfirmButton(dialog))

      expect(
        await screen.findByText(
          /Deletion could not be confirmed/,
        ),
      ).toBeInTheDocument()

      await waitFor(() => {
        expect(listDatasets)
          .toHaveBeenCalledTimes(2)
      })

      expect(deleteDataset)
        .toHaveBeenCalledTimes(1)
    },
  )

  it('requires manual confirmation after session renewal', async () => {
    deleteDataset.mockRejectedValueOnce(
      new RequestRetryRequiredError(),
    )

    const { user } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    expect(
      await within(dialog).findByRole('alert'),
    ).toHaveTextContent(
      'Your session has been renewed. Please submit the request again.',
    )

    expect(getConfirmButton(dialog))
      .toBeEnabled()

    expect(deleteDataset)
      .toHaveBeenCalledTimes(1)

    expect(listDatasets)
      .toHaveBeenCalledTimes(1)
  })

  it('aborts pending deletion on unmount', async () => {
    const request = createDeferred()

    deleteDataset.mockReturnValueOnce(
      request.promise,
    )

    const {
      user,
      unmount,
    } = await renderPopulatedPage()

    const dialog = await openDeleteDialog(user)

    await user.click(getConfirmButton(dialog))

    const signal =
      deleteDataset.mock.calls[0][1].signal

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      request.resolve()
    })

    expect(listDatasets)
      .toHaveBeenCalledTimes(1)
  })
})
