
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
  waitFor,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import { DatasetUploadDialog } from './DatasetUploadDialog'

import { uploadDataset } from '../../api/datasets'

import {
  RequestRetryRequiredError,
} from '../../api/requestErrors'

import {
  makeDataset,
  makeCsvFile,
  makeApiError,
  createDeferred,
  mockNativeDialogs,
} from '../../test/datasetFixtures'


vi.mock('../../api/datasets', () => ({
  uploadDataset: vi.fn(),
}))


mockNativeDialogs()


function renderUploadDialog(overrides = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    onUploaded: vi.fn(),
    ...overrides,
  }

  const view = render(
    <DatasetUploadDialog {...props} />,
  )

  return {
    ...view,
    ...props,
    user: userEvent.setup(),
  }
}


function getFileInput() {
  return screen.getByLabelText('Select CSV file')
}


function getUploadButton() {
  return screen.getByRole('button', {
    name: 'Upload dataset',
  })
}


function selectFile(file = makeCsvFile()) {
  fireEvent.change(getFileInput(), {
    target: {
      files: [file],
    },
  })

  return file
}


describe('Dataset upload dialog', () => {
  it('renders an accessible upload dialog', () => {
    renderUploadDialog()

    expect(
      screen.getByRole('dialog', {
        name: 'Upload dataset',
      }),
    ).toBeInTheDocument()
  })

  it('disables upload until a file is selected', () => {
    renderUploadDialog()

    expect(getUploadButton()).toBeDisabled()
  })

  it('advertises CSV file selection', () => {
    renderUploadDialog()

    expect(getFileInput()).toHaveAttribute(
      'accept',
      '.csv,text/csv',
    )
  })

  it('displays the selected CSV filename', () => {
    renderUploadDialog()

    selectFile()

    expect(
      screen.getByText('customer_churn.csv'),
    ).toBeInTheDocument()

    expect(getUploadButton()).toBeEnabled()
  })

  it('rejects unsupported files', () => {
    renderUploadDialog()

    selectFile(makeCsvFile('dataset.xlsx'))

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Only CSV files are supported.',
    )

    expect(getUploadButton()).toBeDisabled()
    expect(uploadDataset).not.toHaveBeenCalled()
  })

  it('rejects empty CSV files', () => {
    renderUploadDialog()

    selectFile(makeCsvFile('empty.csv', ''))

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'The selected CSV file is empty.',
    )

    expect(getUploadButton()).toBeDisabled()
  })

  it('clears validation errors after valid selection', () => {
    renderUploadDialog()

    selectFile(makeCsvFile('dataset.txt'))

    expect(
      screen.getByRole('alert'),
    ).toBeInTheDocument()

    selectFile()

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()

    expect(getUploadButton()).toBeEnabled()
  })

  it('allows the selected file to be removed', async () => {
    const { user } = renderUploadDialog()

    selectFile()

    await user.click(
      screen.getByRole('button', {
        name: 'Remove selected file',
      }),
    )

    expect(
      screen.queryByText('customer_churn.csv'),
    ).not.toBeInTheDocument()

    expect(getUploadButton()).toBeDisabled()
  })

  it('cancels without uploading', async () => {
    const {
      user,
      onClose,
      onUploaded,
    } = renderUploadDialog()

    selectFile()

    await user.click(
      screen.getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onUploaded).not.toHaveBeenCalled()
    expect(uploadDataset).not.toHaveBeenCalled()
  })
})


describe('Dataset drag and drop', () => {
  it('accepts a dropped CSV file', () => {
    renderUploadDialog()

    fireEvent.drop(
      screen.getByText(
        'Drag and drop your CSV file',
      ),
      {
        dataTransfer: {
          files: [makeCsvFile()],
        },
      },
    )

    expect(
      screen.getByText('customer_churn.csv'),
    ).toBeInTheDocument()

    expect(getUploadButton()).toBeEnabled()
  })

  it('rejects multiple dropped files', () => {
    renderUploadDialog()

    fireEvent.drop(
      screen.getByText(
        'Drag and drop your CSV file',
      ),
      {
        dataTransfer: {
          files: [
            makeCsvFile('first.csv'),
            makeCsvFile('second.csv'),
          ],
        },
      },
    )

    expect(
      screen.getByRole('alert'),
    ).toHaveTextContent(
      'Please select only one CSV file.',
    )

    expect(getUploadButton()).toBeDisabled()
  })
})


describe('Dataset upload execution', () => {
  it('uploads the selected file and reports success', async () => {
    const dataset = makeDataset()

    uploadDataset.mockResolvedValueOnce(dataset)

    const {
      user,
      onUploaded,
      onClose,
    } = renderUploadDialog()

    const file = selectFile()

    await user.click(getUploadButton())

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(
        dataset,
      )
    })

    expect(uploadDataset).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        onUploadProgress: expect.any(Function),
      }),
    )

    expect(uploadDataset).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate submission while uploading', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const pendingButton = screen.getByRole(
      'button',
      { name: 'Uploading...' },
    )

    expect(pendingButton).toBeDisabled()

    await user.click(pendingButton)

    expect(uploadDataset).toHaveBeenCalledTimes(1)

    await act(async () => {
      request.resolve(makeDataset())
    })
  })

  it('disables dismissal and file changes during upload', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const {
      user,
      onClose,
    } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    expect(
      screen.getByRole('button', {
        name: 'Cancel',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Close dialog',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Browse files',
      }),
    ).toBeDisabled()

    expect(
      screen.getByRole('button', {
        name: 'Remove selected file',
      }),
    ).toBeDisabled()

    expect(getFileInput()).toBeDisabled()

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', {
        cancelable: true,
      }),
    )

    expect(onClose).not.toHaveBeenCalled()

    await act(async () => {
      request.resolve(makeDataset())
    })
  })

  it('displays actual transfer progress', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const { onUploadProgress } =
      uploadDataset.mock.calls[0][1]

    act(() => {
      onUploadProgress({
        loaded: 50,
        total: 100,
      })
    })

    expect(
      screen.getByRole('progressbar', {
        name: 'Dataset upload progress',
      }),
    ).toHaveAttribute('value', '50')

    expect(
      screen.getByText('50%'),
    ).toBeInTheDocument()

    await act(async () => {
      request.resolve(makeDataset())
    })
  })

  it('does not report success at 100% transfer', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const {
      user,
      onUploaded,
    } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const { onUploadProgress } =
      uploadDataset.mock.calls[0][1]

    act(() => {
      onUploadProgress({
        loaded: 100,
        total: 100,
      })
    })

    expect(
      screen.getByText('Processing dataset...'),
    ).toBeInTheDocument()

    expect(onUploaded).not.toHaveBeenCalled()

    await act(async () => {
      request.resolve(makeDataset())
    })

    expect(onUploaded).toHaveBeenCalledTimes(1)
  })

  it('supports indeterminate upload progress', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const { onUploadProgress } =
      uploadDataset.mock.calls[0][1]

    act(() => {
      onUploadProgress({
        loaded: 50,
      })
    })

    expect(
      screen.getByRole('progressbar'),
    ).not.toHaveAttribute('value')

    await act(async () => {
      request.resolve(makeDataset())
    })
  })

  it('aborts the request when unmounted', async () => {
    const request = createDeferred()

    uploadDataset.mockReturnValueOnce(
      request.promise,
    )

    const {
      user,
      unmount,
      onUploaded,
      onClose,
    } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const { signal } =
      uploadDataset.mock.calls[0][1]

    unmount()

    expect(signal.aborted).toBe(true)

    await act(async () => {
      request.resolve(makeDataset())
    })

    expect(onUploaded).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})


describe('Dataset upload failure handling', () => {
  it.each([
    [400, 'Invalid CSV structure.'],
    [413, 'File exceeds the allowed size.'],
    [422, 'Invalid request data.'],
  ])(
    'displays backend validation errors for HTTP %s',
    async (status, message) => {
      uploadDataset.mockRejectedValueOnce(
        makeApiError(status, message),
      )

      const {
        user,
        onUploaded,
        onClose,
      } = renderUploadDialog()

      selectFile()

      await user.click(getUploadButton())

      expect(
        await screen.findByRole('alert'),
      ).toHaveTextContent(message)

      expect(getUploadButton()).toBeEnabled()

      expect(onUploaded).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
    },
  )

  it('warns when upload completion is uncertain', async () => {
    uploadDataset.mockRejectedValueOnce(
      new Error('Connection interrupted'),
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Upload completion could not be confirmed.',
    )

    expect(uploadDataset).toHaveBeenCalledTimes(1)
  })

  it('warns about uncertain server failures', async () => {
    uploadDataset.mockRejectedValueOnce(
      makeApiError(500, 'Internal error'),
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(
      'Check your dataset list before uploading again.',
    )
  })

  it('requests manual resubmission after session renewal', async () => {
    uploadDataset.mockRejectedValueOnce(
      new RequestRetryRequiredError(),
    )

    const { user } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    const alert = await screen.findByRole('alert')

    expect(alert).toHaveTextContent(
      'Your session has been renewed. Please submit the request again.',
    )

    expect(alert).not.toHaveTextContent(
      'Upload completion could not be confirmed.',
    )

    expect(uploadDataset).toHaveBeenCalledTimes(1)
    expect(getUploadButton()).toBeEnabled()
  })

  it('supports explicit resubmission after a failure', async () => {
    const dataset = makeDataset()

    uploadDataset
      .mockRejectedValueOnce(
        makeApiError(400, 'Invalid CSV.'),
      )
      .mockResolvedValueOnce(dataset)

    const {
      user,
      onUploaded,
    } = renderUploadDialog()

    selectFile()

    await user.click(getUploadButton())

    await screen.findByRole('alert')

    selectFile(
      makeCsvFile('corrected.csv'),
    )

    await user.click(getUploadButton())

    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalledWith(
        dataset,
      )
    })

    expect(uploadDataset).toHaveBeenCalledTimes(2)
  })
})
