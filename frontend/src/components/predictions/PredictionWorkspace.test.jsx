import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  getModelInputSchema,
  predictModel,
  predictModelBatch,
} from '../../api/predictions'

import {
  downloadPredictionResultsCsv,
} from '../../lib/predictionExport'

import {
  PredictionWorkspace,
} from './PredictionWorkspace'

vi.mock('../../api/predictions', () => ({
  MAX_PREDICTION_BATCH_SIZE: 1000,
  getModelInputSchema: vi.fn(),
  predictModel: vi.fn(),
  predictModelBatch: vi.fn(),
}))

vi.mock(
  '../../lib/predictionExport',
  async (importOriginal) => ({
    ...await importOriginal(),
    downloadPredictionResultsCsv: vi.fn(),
  }),
)

const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const SCHEMA = {
  model_id: MODEL_ID,
  model_name: 'logistic_regression',
  version: 1,

  feature_schema: {
    feature_columns: ['age', 'income'],
    numerical_columns: ['age', 'income'],
    categorical_columns: [],
    boolean_columns: [],
  },

  features: [
    {
      name: 'age',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
    {
      name: 'income',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
  ],

  target_column: 'churn',
  excluded_columns: [],
  class_labels: [0, 1],
  supports_probabilities: true,
  max_batch_size: 1000,
}

const RECORDS = [
  {
    age: 25,
    income: 45000,
  },
  {
    age: 45,
    income: 65000,
  },
]

const FIRST_RESULT = {
  prediction: 0,
  probabilities: [
    {
      label: 0,
      probability: 0.85,
    },
    {
      label: 1,
      probability: 0.15,
    },
  ],
}

const SECOND_RESULT = {
  prediction: 1,
  probabilities: [
    {
      label: 0,
      probability: 0.2,
    },
    {
      label: 1,
      probability: 0.8,
    },
  ],
}

const SINGLE_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'logistic_regression',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.012,
  result: FIRST_RESULT,
}

const BATCH_RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'logistic_regression',
  version: 1,
  class_labels: [0, 1],
  prediction_duration_seconds: 0.025,
  prediction_count: 2,
  predictions: [
    FIRST_RESULT,
    SECOND_RESULT,
  ],
}

function createDeferred() {
  let resolve
  let reject

  const promise = new Promise(
    (resolvePromise, rejectPromise) => {
      resolve = resolvePromise
      reject = rejectPromise
    },
  )

  return {
    promise,
    resolve,
    reject,
  }
}

function createCsvFile(
  content = 'age,income\n25,45000\n45,65000',
  filename = 'predictions.csv',
) {
  return new File(
    [content],
    filename,
    {
      type: 'text/csv',
    },
  )
}

function renderWorkspace() {
  const user = userEvent.setup()

  render(
    <PredictionWorkspace
      modelId={MODEL_ID}
    />,
  )

  return user
}

async function openSingleWorkspace() {
  const user = renderWorkspace()

  await screen.findByRole('button', {
    name: 'Generate prediction',
  })

  return user
}

async function openBatchWorkspace() {
  const user = await openSingleWorkspace()

  await user.click(
    screen.getByRole('button', {
      name: 'Batch prediction',
    }),
  )

  return user
}

async function fillSingleInputs(user) {
  await user.type(
    screen.getByRole('textbox', {
      name: /^age\b/i,
    }),
    '25',
  )

  await user.type(
    screen.getByRole('textbox', {
      name: /^income\b/i,
    }),
    '45000',
  )
}

async function uploadCsv(
  user,
  file = createCsvFile(),
) {
  await user.upload(
    screen.getByLabelText(
      'Upload prediction CSV',
    ),
    file,
  )
}

async function uploadValidCsv(user) {
  await uploadCsv(user)

  await screen.findByText(
    'CSV validation successful',
  )
}

async function generateBatch(user) {
  await user.click(
    screen.getByRole('button', {
      name: 'Generate batch predictions',
    }),
  )

  await screen.findByRole('heading', {
    name: 'Batch prediction results',
  })
}

beforeEach(() => {
  vi.resetAllMocks()

  getModelInputSchema.mockResolvedValue(
    SCHEMA,
  )

  predictModel.mockResolvedValue(
    SINGLE_RESPONSE,
  )

  predictModelBatch.mockResolvedValue(
    BATCH_RESPONSE,
  )
})

describe('PredictionWorkspace', () => {
  it('loads the model schema and opens single prediction mode', async () => {
    const request = createDeferred()

    getModelInputSchema.mockReturnValue(
      request.promise,
    )

    renderWorkspace()

    expect(
      screen.getByText(
        'Loading model input requirements...',
      ),
    ).toBeInTheDocument()

    expect(
      getModelInputSchema,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    await act(async () => {
      request.resolve(SCHEMA)
    })

    expect(
      await screen.findByRole('heading', {
        name: 'Logistic Regression v1',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Single prediction',
      }),
    ).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('recovers from a model schema loading failure', async () => {
    getModelInputSchema.mockRejectedValueOnce(
      new Error('Schema unavailable'),
    )

    const user = renderWorkspace()

    expect(
      await screen.findByText(
        'Unable to load model input requirements',
      ),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: 'Try again',
      }),
    )

    expect(
      await screen.findByRole('button', {
        name: 'Generate prediction',
      }),
    ).toBeInTheDocument()

    expect(
      getModelInputSchema,
    ).toHaveBeenCalledTimes(2)
  })

  it('submits typed single prediction inputs and displays probabilities', async () => {
    const user = await openSingleWorkspace()

    await fillSingleInputs(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    )

    expect(
      predictModel,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      RECORDS[0],
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Prediction result',
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText('85.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('15.00%'),
    ).toBeInTheDocument()
  })

  it('prevents invalid single prediction inputs from reaching the API', async () => {
    const user = await openSingleWorkspace()

    await user.type(
      screen.getByRole('textbox', {
        name: /^age\b/i,
      }),
      'invalid',
    )

    await user.type(
      screen.getByRole('textbox', {
        name: /^income\b/i,
      }),
      '45000',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    )

    expect(
      screen.getByText(
        'Enter a valid numerical value.',
      ),
    ).toBeInTheDocument()

    expect(
      predictModel,
    ).not.toHaveBeenCalled()
  })

  it('submits explicitly missing numerical values as null', async () => {
    const user = await openSingleWorkspace()

    await user.click(
      screen.getByRole('checkbox', {
        name: 'Mark age as missing',
      }),
    )

    await user.type(
      screen.getByRole('textbox', {
        name: /^income\b/i,
      }),
      '45000',
    )

    await user.click(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    )

    expect(
      predictModel,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      {
        age: null,
        income: 45000,
      },
      expect.any(Object),
    )

    expect(
      await screen.findByRole('heading', {
        name: 'Prediction result',
      }),
    ).toBeInTheDocument()
  })

  it('clears the previous single prediction when inputs change', async () => {
    const user = await openSingleWorkspace()

    await fillSingleInputs(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    )

    await screen.findByRole('heading', {
      name: 'Prediction result',
    })

    await user.clear(
      screen.getByRole('textbox', {
        name: /^age\b/i,
      }),
    )

    expect(
      screen.queryByRole('heading', {
        name: 'Prediction result',
      }),
    ).not.toBeInTheDocument()
  })

  it('validates and submits a CSV batch in the original record order', async () => {
    const user = await openBatchWorkspace()

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeDisabled()

    await uploadValidCsv(user)

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeEnabled()

    await generateBatch(user)

    expect(
      predictModelBatch,
    ).toHaveBeenCalledWith(
      MODEL_ID,
      RECORDS,
      expect.objectContaining({
        signal: expect.any(AbortSignal),
      }),
    )

    expect(
      screen.getByText('85.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('80.00%'),
    ).toBeInTheDocument()

    expect(
      predictModel,
    ).not.toHaveBeenCalled()
  })

  it('rejects an invalid CSV without submitting partial records', async () => {
    const user = await openBatchWorkspace()

    await uploadCsv(
      user,
      createCsvFile(
        'age,income\n25,45000\ninvalid,65000',
      ),
    )

    expect(
      await screen.findByText(
        'CSV validation failed',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        /Record 2.*age.*valid numerical value/i,
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeDisabled()

    expect(
      predictModelBatch,
    ).not.toHaveBeenCalled()
  })

  it('clears previous results when a CSV is replaced and recovers after validation failure', async () => {
    const user = await openBatchWorkspace()

    await uploadValidCsv(user)
    await generateBatch(user)

    await uploadCsv(
      user,
      createCsvFile(
        'age,income\ninvalid,45000',
        'invalid.csv',
      ),
    )

    await screen.findByText(
      'CSV validation failed',
    )

    expect(
      screen.queryByRole('heading', {
        name: 'Batch prediction results',
      }),
    ).not.toBeInTheDocument()

    await uploadValidCsv(user)

    expect(
      screen.queryByText(
        'CSV validation failed',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeEnabled()

    expect(
      predictModelBatch,
    ).toHaveBeenCalledTimes(1)
  })

  it('clears the selected CSV and previous results when the file is removed', async () => {
    const user = await openBatchWorkspace()

    await uploadValidCsv(user)
    await generateBatch(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Remove file',
      }),
    )

    expect(
      screen.queryByText(
        'predictions.csv',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Batch prediction results',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeDisabled()
  })

  it('clears form state and results when prediction modes change', async () => {
    const user = await openBatchWorkspace()

    await uploadValidCsv(user)
    await generateBatch(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Single prediction',
      }),
    )

    expect(
      screen.queryByRole('heading', {
        name: 'Batch prediction results',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('textbox', {
        name: /^age\b/i,
      }),
    ).toHaveValue('')

    await user.click(
      screen.getByRole('button', {
        name: 'Batch prediction',
      }),
    )

    expect(
      screen.queryByText(
        'predictions.csv',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    ).toBeDisabled()
  })

  it('exports the exact submitted records and their prediction response', async () => {
    const user = await openBatchWorkspace()

    await uploadValidCsv(user)
    await generateBatch(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Export CSV',
      }),
    )

    expect(
      downloadPredictionResultsCsv,
    ).toHaveBeenCalledTimes(1)

    expect(
      downloadPredictionResultsCsv,
    ).toHaveBeenCalledWith(
      SCHEMA,
      RECORDS,
      BATCH_RESPONSE,
    )
  })

  it('displays predictions without fabricating unsupported probabilities', async () => {
    getModelInputSchema.mockResolvedValue({
      ...SCHEMA,
      model_name: 'svm',
      supports_probabilities: false,
    })

    predictModelBatch.mockResolvedValue({
      ...BATCH_RESPONSE,
      model_name: 'svm',
      predictions: [
        {
          prediction: 0,
          probabilities: null,
        },
        {
          prediction: 1,
          probabilities: null,
        },
      ],
    })

    const user = await openBatchWorkspace()

    await uploadValidCsv(user)
    await generateBatch(user)

    expect(
      screen.getByText(
        /Probability estimates are unavailable for this model/i,
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('85.00%'),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Export CSV',
      }),
    ).toBeEnabled()
  })

  it('cancels an active prediction and ignores its obsolete response', async () => {
    const request = createDeferred()

    predictModel.mockReturnValueOnce(
      request.promise,
    )

    const user = await openSingleWorkspace()

    await fillSingleInputs(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    )

    const signal =
      predictModel.mock.calls[0][2].signal

    expect(signal.aborted).toBe(false)

    expect(
      screen.getByRole('button', {
        name: 'Batch prediction',
      }),
    ).toBeDisabled()

    await user.click(
      screen.getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(signal.aborted).toBe(true)

    await act(async () => {
      request.resolve(SINGLE_RESPONSE)
    })

    expect(
      screen.queryByRole('heading', {
        name: 'Prediction result',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Generate prediction',
      }),
    ).toBeEnabled()
  })

  it('displays a prediction failure and allows successful resubmission', async () => {
    predictModelBatch.mockRejectedValueOnce(
      new Error('Prediction failed'),
    )

    const user = await openBatchWorkspace()

    await uploadValidCsv(user)

    await user.click(
      screen.getByRole('button', {
        name: 'Generate batch predictions',
      }),
    )

    await waitFor(() => {
      expect(
        screen.getByRole('alert'),
      ).toHaveTextContent(
        'Prediction failed',
      )
    })

    expect(
      screen.queryByRole('heading', {
        name: 'Batch prediction results',
      }),
    ).not.toBeInTheDocument()

    await generateBatch(user)

    expect(
      predictModelBatch,
    ).toHaveBeenCalledTimes(2)

    expect(
      screen.queryByRole('alert'),
    ).not.toBeInTheDocument()
  })
})