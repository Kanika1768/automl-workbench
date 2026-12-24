
import {
  describe,
  expect,
  it,
} from 'vitest'

import Papa from 'papaparse'

import {
  buildPredictionResultsCsv,
  getPredictionExportFilename,
} from './predictionExport'


const MODEL_ID =
  '11111111-1111-4111-8111-111111111111'

const SCHEMA = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 2,

  features: [
    {
      name: 'age',
      feature_type: 'numerical',
      required: true,
      nullable: true,
    },
    {
      name: 'region',
      feature_type: 'categorical',
      required: true,
      nullable: true,
    },
    {
      name: 'active',
      feature_type: 'boolean',
      required: true,
      nullable: true,
    },
  ],

  class_labels: [0, 1],
  supports_probabilities: true,
}

const RECORDS = [
  {
    age: 25,
    region: 'Urban',
    active: true,
  },
  {
    age: 0,
    region: '001',
    active: false,
  },
]

const RESPONSE = {
  model_id: MODEL_ID,
  model_name: 'random_forest',
  version: 2,
  class_labels: [0, 1],
  prediction_count: 2,
  prediction_duration_seconds: 0.012,

  predictions: [
    {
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
    },
    {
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
    },
  ],
}


function parseExport(csv) {
  return Papa.parse(csv, {
    header: false,
    dynamicTyping: false,
    delimiter: ',',
  }).data
}


describe('buildPredictionResultsCsv', () => {
  it('exports original features, predictions and probabilities', () => {
    const csv = buildPredictionResultsCsv(
      SCHEMA,
      RECORDS,
      RESPONSE,
    )

    expect(parseExport(csv)).toEqual([
      [
        'age',
        'region',
        'active',
        'prediction',
        'probability_0',
        'probability_1',
      ],
      [
        '25',
        'Urban',
        'true',
        '0',
        '0.85',
        '0.15',
      ],
      [
        '0',
        '001',
        'false',
        '1',
        '0.2',
        '0.8',
      ],
    ])
  })

  it('preserves input record and prediction order', () => {
    const csv = buildPredictionResultsCsv(
      SCHEMA,
      [...RECORDS].reverse(),
      {
        ...RESPONSE,
        predictions:
          [...RESPONSE.predictions].reverse(),
      },
    )

    const rows = parseExport(csv)

    expect(rows[1][0]).toBe('0')
    expect(rows[1][3]).toBe('1')

    expect(rows[2][0]).toBe('25')
    expect(rows[2][3]).toBe('0')
  })

  it('omits probability columns for unsupported models', () => {
    const schema = {
      ...SCHEMA,
      model_name: 'svm',
      supports_probabilities: false,
    }

    const response = {
      ...RESPONSE,
      model_name: 'svm',

      predictions:
        RESPONSE.predictions.map(
          (result) => ({
            ...result,
            probabilities: null,
          }),
        ),
    }

    const csv = buildPredictionResultsCsv(
      schema,
      RECORDS,
      response,
    )

    expect(parseExport(csv)).toEqual([
      [
        'age',
        'region',
        'active',
        'prediction',
      ],
      [
        '25',
        'Urban',
        'true',
        '0',
      ],
      [
        '0',
        '001',
        'false',
        '1',
      ],
    ])
  })

  it('exports null values as empty cells', () => {
    const records = [
      {
        age: null,
        region: '',
        active: null,
      },
      RECORDS[1],
    ]

    const csv = buildPredictionResultsCsv(
      SCHEMA,
      records,
      RESPONSE,
    )

    expect(
      parseExport(csv)[1].slice(0, 3),
    ).toEqual(['', '', ''])
  })

  it('preserves quoted and multiline categorical values', () => {
    const region =
      'North, "West"\nSecond line'

    const records = [
      {
        ...RECORDS[0],
        region,
      },
      RECORDS[1],
    ]

    const csv = buildPredictionResultsCsv(
      SCHEMA,
      records,
      RESPONSE,
    )

    expect(
      parseExport(csv)[1][1],
    ).toBe(region)
  })

  it('prevents output column name collisions', () => {
    const schema = {
      ...SCHEMA,

      features: [
        ...SCHEMA.features,
        {
          name: 'prediction',
          feature_type: 'categorical',
        },
        {
          name: 'probability_0',
          feature_type: 'numerical',
        },
      ],
    }

    const records = RECORDS.map(
      (record) => ({
        ...record,
        prediction: 'original',
        probability_0: 0.5,
      }),
    )

    const csv = buildPredictionResultsCsv(
      schema,
      records,
      RESPONSE,
    )

    expect(parseExport(csv)[0]).toEqual([
      'age',
      'region',
      'active',
      'prediction',
      'probability_0',
      'prediction_2',
      'probability_0_2',
      'probability_1',
    ])

    expect(
      parseExport(csv)[1][3],
    ).toBe('original')
  })

  it('distinguishes probability columns with identical string representations', () => {
    const schema = {
      ...SCHEMA,
      class_labels: [1, '1'],
    }

    const response = {
      ...RESPONSE,
      class_labels: [1, '1'],

      predictions: [
        {
          prediction: 1,
          probabilities: [
            {
              label: 1,
              probability: 0.7,
            },
            {
              label: '1',
              probability: 0.3,
            },
          ],
        },
        {
          prediction: '1',
          probabilities: [
            {
              label: 1,
              probability: 0.2,
            },
            {
              label: '1',
              probability: 0.8,
            },
          ],
        },
      ],
    }

    const csv = buildPredictionResultsCsv(
      schema,
      RECORDS,
      response,
    )

    const rows = parseExport(csv)

    expect(
      rows[0].slice(-2),
    ).toEqual([
      'probability_1',
      'probability_1_2',
    ])

    expect(
      rows[1].slice(-2),
    ).toEqual(['0.7', '0.3'])

    expect(
      rows[2].slice(-2),
    ).toEqual(['0.2', '0.8'])
  })

  it.each([
    '=1+1',
    '+SUM(A1:A2)',
    '-1+2',
    '@SUM(A1:A2)',
    '  =1+1',
    '\t=1+1',
    '\r=1+1',
    '\n=1+1',
  ])(
    'neutralizes potentially unsafe CSV string %j',
    (value) => {
      const records = [
        {
          ...RECORDS[0],
          region: value,
        },
        RECORDS[1],
      ]

      const csv = buildPredictionResultsCsv(
        SCHEMA,
        records,
        RESPONSE,
      )

      expect(
        parseExport(csv)[1][1],
      ).toBe(`'${value}`)
    },
  )

  it('neutralizes unsafe feature headers and predicted class labels', () => {
    const schema = {
      ...SCHEMA,

      features: [
        {
          name: '=unsafe_header',
          feature_type: 'categorical',
        },
      ],

      class_labels: [
        '=unsafe_label',
        'safe',
      ],

      supports_probabilities: false,
    }

    const records = [
      {
        '=unsafe_header': 'value',
      },
    ]

    const response = {
      ...RESPONSE,
      class_labels: schema.class_labels,
      prediction_count: 1,

      predictions: [
        {
          prediction: '=unsafe_label',
          probabilities: null,
        },
      ],
    }

    const csv = buildPredictionResultsCsv(
      schema,
      records,
      response,
    )

    expect(parseExport(csv)).toEqual([
      [
        "'=unsafe_header",
        'prediction',
      ],
      [
        'value',
        "'=unsafe_label",
      ],
    ])
  })

  it('preserves legitimate negative numerical values', () => {
    const records = [
      {
        ...RECORDS[0],
        age: -25.5,
      },
      RECORDS[1],
    ]

    const csv = buildPredictionResultsCsv(
      SCHEMA,
      records,
      RESPONSE,
    )

    expect(
      parseExport(csv)[1][0],
    ).toBe('-25.5')
  })

  it('rejects an unavailable input schema', () => {
    expect(() =>
      buildPredictionResultsCsv(
        null,
        RECORDS,
        RESPONSE,
      ),
    ).toThrow(
      'A valid model input schema is required.',
    )
  })

  it('rejects empty input records', () => {
    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        [],
        RESPONSE,
      ),
    ).toThrow(
      'Prediction input records are required.',
    )
  })

  it('rejects inconsistent prediction counts', () => {
    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        RECORDS,
        {
          ...RESPONSE,
          prediction_count: 1,
        },
      ),
    ).toThrow(
      'Prediction results do not match the input records.',
    )
  })

  it('rejects results belonging to another model', () => {
    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        RECORDS,
        {
          ...RESPONSE,
          model_id:
            '22222222-2222-4222-8222-222222222222',
        },
      ),
    ).toThrow(
      'Prediction results do not match the selected model version.',
    )
  })

  it('rejects results belonging to another model version', () => {
    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        RECORDS,
        {
          ...RESPONSE,
          version: 3,
        },
      ),
    ).toThrow(
      'Prediction results do not match the selected model version.',
    )
  })

  it('rejects records missing required features', () => {
    const records = [
      {
        age: 25,
        active: true,
      },
      RECORDS[1],
    ]

    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        records,
        RESPONSE,
      ),
    ).toThrow(
      'Record 1 is missing feature "region".',
    )
  })

  it('rejects malformed prediction results', () => {
    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        RECORDS,
        {
          ...RESPONSE,
          predictions: [
            {},
            RESPONSE.predictions[1],
          ],
        },
      ),
    ).toThrow(
      'Prediction result 1 is invalid.',
    )
  })

  it.each([
    null,
    -0.1,
    1.1,
    NaN,
    Infinity,
  ])(
    'rejects invalid probability %s',
    (probability) => {
      const response = {
        ...RESPONSE,

        predictions: [
          {
            prediction: 0,
            probabilities: [
              {
                label: 0,
                probability,
              },
              {
                label: 1,
                probability: 0.15,
              },
            ],
          },
          RESPONSE.predictions[1],
        ],
      }

      expect(() =>
        buildPredictionResultsCsv(
          SCHEMA,
          RECORDS,
          response,
        ),
      ).toThrow(
        'Record 1 contains an invalid class probability.',
      )
    },
  )

  it('rejects missing class probabilities', () => {
    const response = {
      ...RESPONSE,

      predictions: [
        {
          prediction: 0,
          probabilities: null,
        },
        RESPONSE.predictions[1],
      ],
    }

    expect(() =>
      buildPredictionResultsCsv(
        SCHEMA,
        RECORDS,
        response,
      ),
    ).toThrow(
      'Record 1 contains an invalid class probability.',
    )
  })
})


describe('getPredictionExportFilename', () => {
  it('includes the model name, version and identifier', () => {
    expect(
      getPredictionExportFilename(SCHEMA),
    ).toBe(
      'random_forest_v2_11111111_predictions.csv',
    )
  })

  it('sanitizes unsafe filename characters', () => {
    const filename =
      getPredictionExportFilename({
        ...SCHEMA,
        model_name: '../unsafe/model',
      })

    expect(filename).toMatch(
      /^[a-zA-Z0-9_-]+\.csv$/,
    )

    expect(filename).not.toContain('/')
  })

  it('provides a safe fallback filename', () => {
    expect(
      getPredictionExportFilename({}),
    ).toBe(
      'model_v1_results_predictions.csv',
    )
  })
})
