import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  MAX_PREDICTION_CSV_SIZE,
  parsePredictionCsv,
  readPredictionCsvFile,
} from './predictionCsv'


const FEATURES = [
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
]

const HEADER = 'age,region,active'

const VALID_CSV = [
  HEADER,
  '25,Urban,true',
  '0,001,false',
  '32,Rural,true',
].join('\n')


describe('parsePredictionCsv', () => {
  it('parses valid CSV records into typed features', () => {
    const result = parsePredictionCsv(
      VALID_CSV,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(3)
    expect(result.errors).toEqual([])

    expect(result.records).toEqual([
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
      {
        age: 32,
        region: 'Rural',
        active: true,
      },
    ])
  })

  it('accepts reordered CSV columns', () => {
    const result = parsePredictionCsv(
      'region,active,age\nUrban,true,25',
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(result.records[0]).toEqual({
      age: 25,
      region: 'Urban',
      active: true,
    })

    expect(
      Object.keys(result.records[0]),
    ).toEqual([
      'age',
      'region',
      'active',
    ])
  })

  it('preserves the original record order', () => {
    const result = parsePredictionCsv(
      VALID_CSV,
      FEATURES,
    )

    expect(
      result.records.map(
        (record) => record.age,
      ),
    ).toEqual([25, 0, 32])
  })

  it('supports quoted values containing commas', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,"North, West",true`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(
      result.records[0].region,
    ).toBe('North, West')
  })

  it('supports escaped quotation marks', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,"North ""West""",true`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(
      result.records[0].region,
    ).toBe('North "West"')
  })

  it('supports multiline categorical values', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,"North\nWest",true`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(
      result.records[0].region,
    ).toBe('North\nWest')
  })

  it('supports UTF-8 byte order marks', () => {
    const result = parsePredictionCsv(
      `\uFEFF${VALID_CSV}`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(3)
  })

  it('supports CRLF line endings', () => {
    const result = parsePredictionCsv(
      VALID_CSV.replaceAll('\n', '\r\n'),
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(3)
  })

  it('accepts a final line terminator', () => {
    const result = parsePredictionCsv(
      `${VALID_CSV}\n`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(3)
  })

  it('preserves categorical whitespace', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,"  Urban  ",true`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(
      result.records[0].region,
    ).toBe('  Urban  ')
  })

  it('converts empty numerical and boolean cells to null', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n,Urban,`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(result.records[0]).toEqual({
      age: null,
      region: 'Urban',
      active: null,
    })
  })

  it('preserves empty categorical strings', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,,false`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(result.records[0]).toEqual({
      age: 25,
      region: '',
      active: false,
    })
  })

  it('accepts case-insensitive boolean values', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,Urban, TRUE \n30,Rural,FALSE`,
      FEATURES,
    )

    expect(result.isValid).toBe(true)

    expect(
      result.records.map(
        (record) => record.active,
      ),
    ).toEqual([true, false])
  })

  it('rejects empty CSV text', () => {
    const result = parsePredictionCsv(
      '   ',
      FEATURES,
    )

    expect(result.isValid).toBe(false)
    expect(result.records).toEqual([])

    expect(result.errors).toContain(
      'The CSV file is empty.',
    )
  })

  it('rejects an unavailable feature schema', () => {
    const result = parsePredictionCsv(
      VALID_CSV,
      [],
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The model input schema is unavailable.',
    )
  })

  it('rejects missing required columns', () => {
    const result = parsePredictionCsv(
      'age,region\n25,Urban',
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Missing required columns: active.',
    )
  })

  it('rejects unexpected columns', () => {
    const result = parsePredictionCsv(
      `${HEADER},target\n25,Urban,true,1`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Unexpected columns: target.',
    )
  })

  it('rejects duplicate column names', () => {
    const result = parsePredictionCsv(
      'age,region,active,age\n25,Urban,true,30',
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV contains duplicate column names.',
    )
  })

  it('rejects empty column names', () => {
    const result = parsePredictionCsv(
      'age,,active\n25,Urban,true',
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV must contain non-empty column names.',
    )
  })

  it('rejects CSV files without prediction records', () => {
    const result = parsePredictionCsv(
      HEADER,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV must contain at least one prediction record.',
    )
  })

  it('rejects records with too few columns', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,Urban`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Record 1: Expected 3 columns but found 2.',
    )
  })

  it('rejects records with too many columns', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,Urban,true,extra`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Record 1: Expected 3 columns but found 4.',
    )
  })

  it('rejects malformed quoted CSV data', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,"Urban,true`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV contains malformed data. Check its quoting and formatting.',
    )
  })

  it('rejects invalid numerical values', () => {
    const result = parsePredictionCsv(
      `${HEADER}\nabc,Urban,true`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Record 1, "age": Enter a valid numerical value.',
    )
  })

  it('rejects invalid boolean values', () => {
    const result = parsePredictionCsv(
      `${HEADER}\n25,Urban,yes`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors[0]).toContain(
      'Record 1, "active":',
    )
  })

  it('rejects missing non-nullable features', () => {
    const features = FEATURES.map(
      (feature) => ({
        ...feature,
        nullable: false,
      }),
    )

    const result = parsePredictionCsv(
      `${HEADER}\n,Urban,true`,
      features,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Record 1, "age": This feature cannot be missing.',
    )
  })

  it('rejects the entire batch when one record is invalid', () => {
    const result = parsePredictionCsv(
      `${VALID_CSV}\nabc,Rural,false`,
      FEATURES,
    )

    expect(result.isValid).toBe(false)
    expect(result.records).toEqual([])
    expect(result.recordCount).toBe(0)

    expect(result.errors[0]).toContain(
      'Record 4',
    )
  })

  it('accepts exactly 1000 prediction records', () => {
    const csv = [
      HEADER,
      ...Array(1000).fill(
        '25,Urban,true',
      ),
    ].join('\n')

    const result = parsePredictionCsv(
      csv,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(1000)
  })

  it('accepts 1000 records with a final newline', () => {
    const csv = [
      HEADER,
      ...Array(1000).fill(
        '25,Urban,true',
      ),
    ].join('\n') + '\n'

    const result = parsePredictionCsv(
      csv,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(1000)
  })

  it('rejects batches exceeding 1000 records', () => {
    const csv = [
      HEADER,
      ...Array(1001).fill(
        '25,Urban,true',
      ),
    ].join('\n')

    const result = parsePredictionCsv(
      csv,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV cannot contain more than 1,000 prediction records.',
    )
  })

  it('respects a smaller model-specific batch limit', () => {
    const result = parsePredictionCsv(
      VALID_CSV,
      FEATURES,
      2,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV cannot contain more than 2 prediction records.',
    )
  })

  it('rejects an invalid batch size limit', () => {
    const result = parsePredictionCsv(
      VALID_CSV,
      FEATURES,
      1001,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The model batch size limit is invalid.',
    )
  })

  it('safely handles special feature names', () => {
    const features = [
      {
        name: '__proto__',
        feature_type: 'categorical',
        required: true,
        nullable: true,
      },
      {
        name: 'constructor',
        feature_type: 'numerical',
        required: true,
        nullable: true,
      },
    ]

    const result = parsePredictionCsv(
      '__proto__,constructor\nsafe,25',
      features,
    )

    expect(result.isValid).toBe(true)

    expect(
      Object.getPrototypeOf(result.records[0]),
    ).toBeNull()

    expect(
      result.records[0].__proto__,
    ).toBe('safe')

    expect(
      result.records[0].constructor,
    ).toBe(25)
  })
})


describe('readPredictionCsvFile', () => {
  it('reads and validates a selected CSV file', async () => {
    const file = new File(
      [VALID_CSV],
      'predictions.csv',
      {
        type: 'text/csv',
      },
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
    expect(result.recordCount).toBe(3)
  })

  it('accepts uppercase CSV extensions', async () => {
    const file = new File(
      [VALID_CSV],
      'predictions.CSV',
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(true)
  })

  it('rejects an absent file', async () => {
    const result = await readPredictionCsvFile(
      null,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Choose a CSV file.',
    )
  })

  it('rejects unsupported file extensions', async () => {
    const file = new File(
      [VALID_CSV],
      'predictions.txt',
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Only CSV files are supported.',
    )
  })

  it('rejects empty files', async () => {
    const file = new File(
      [],
      'predictions.csv',
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV file is empty.',
    )
  })

  it('rejects files exceeding the size limit', async () => {
    const file = new File(
      [
        new Uint8Array(
          MAX_PREDICTION_CSV_SIZE + 1,
        ),
      ],
      'predictions.csv',
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'The CSV file cannot exceed 5 MiB.',
    )
  })

  it('handles file reading failures', async () => {
    const file = new File(
      [VALID_CSV],
      'predictions.csv',
    )

    vi.spyOn(file, 'text').mockRejectedValue(
      new Error('File reading failed'),
    )

    const result = await readPredictionCsvFile(
      file,
      FEATURES,
    )

    expect(result.isValid).toBe(false)

    expect(result.errors).toContain(
      'Unable to read the CSV file.',
    )
  })
})