
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  createInitialPredictionInputs,
  parsePredictionFeatureValue,
  validatePredictionInputs,
} from './predictionInputs'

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

const NUMERICAL = FEATURES[0]
const CATEGORICAL = FEATURES[1]
const BOOLEAN = FEATURES[2]

function makeInput(value, missing = false) {
  return {
    value,
    missing,
  }
}

describe('createInitialPredictionInputs', () => {
  it('creates independent inputs for every schema feature', () => {
    const inputs =
      createInitialPredictionInputs(FEATURES)

    expect(inputs).toEqual({
      age: makeInput(''),
      region: makeInput(''),
      active: makeInput(''),
    })

    expect(inputs.age).not.toBe(inputs.region)
  })
})

describe('numerical prediction inputs', () => {
  it.each([
    ['0', 0],
    ['-12.5', -12.5],
    [' 5.1 ', 5.1],
    ['1e3', 1000],
    ['.25', 0.25],
  ])('converts %s into a number', (raw, expected) => {
    expect(
      parsePredictionFeatureValue(
        NUMERICAL,
        makeInput(raw),
      ),
    ).toEqual({
      value: expected,
      error: null,
    })
  })

  it.each([
    '',
    '   ',
    'NaN',
    'Infinity',
    '0x10',
    '1e999',
    '12abc',
  ])('rejects invalid numerical input %s', (raw) => {
    const result =
      parsePredictionFeatureValue(
        NUMERICAL,
        makeInput(raw),
      )

    expect(result.value).toBeNull()
    expect(result.error).toBeTruthy()
  })
})

describe('categorical prediction inputs', () => {
  it.each([
    '',
    '001',
    'Urban',
    '  preserved spaces  ',
  ])('preserves categorical value %j', (raw) => {
    expect(
      parsePredictionFeatureValue(
        CATEGORICAL,
        makeInput(raw),
      ),
    ).toEqual({
      value: raw,
      error: null,
    })
  })

  it('accepts the maximum categorical length', () => {
    const value = 'a'.repeat(10_000)

    expect(
      parsePredictionFeatureValue(
        CATEGORICAL,
        makeInput(value),
      ),
    ).toEqual({
      value,
      error: null,
    })
  })

  it('rejects categorical values exceeding the limit', () => {
    const result =
      parsePredictionFeatureValue(
        CATEGORICAL,
        makeInput('a'.repeat(10_001)),
      )

    expect(result.error).toBeTruthy()
  })

  it('counts Unicode characters correctly', () => {
    const value = '😀'.repeat(10_000)

    expect(
      parsePredictionFeatureValue(
        CATEGORICAL,
        makeInput(value),
      ),
    ).toEqual({
      value,
      error: null,
    })
  })
})

describe('boolean prediction inputs', () => {
  it.each([
    ['true', true],
    ['false', false],
  ])('converts %s into a boolean', (raw, expected) => {
    expect(
      parsePredictionFeatureValue(
        BOOLEAN,
        makeInput(raw),
      ),
    ).toEqual({
      value: expected,
      error: null,
    })
  })

  it('rejects an unselected boolean value', () => {
    const result =
      parsePredictionFeatureValue(
        BOOLEAN,
        makeInput(''),
      )

    expect(result.error).toBeTruthy()
  })
})

describe('missing prediction inputs', () => {
  it.each(FEATURES)(
    'converts missing $name into null',
    (feature) => {
      expect(
        parsePredictionFeatureValue(
          feature,
          makeInput('', true),
        ),
      ).toEqual({
        value: null,
        error: null,
      })
    },
  )

  it('rejects missing non-nullable features', () => {
    const result =
      parsePredictionFeatureValue(
        {
          ...NUMERICAL,
          nullable: false,
        },
        makeInput('', true),
      )

    expect(result.error).toBe(
      'This feature cannot be missing.',
    )
  })

  it('rejects absent input state', () => {
    const result =
      parsePredictionFeatureValue(
        NUMERICAL,
        undefined,
      )

    expect(result.error).toBeTruthy()
  })

  it('rejects unsupported feature types', () => {
    const result =
      parsePredictionFeatureValue(
        {
          ...NUMERICAL,
          feature_type: 'unknown',
        },
        makeInput('10'),
      )

    expect(result.error).toBe(
      'Unsupported feature type.',
    )
  })
})

describe('validatePredictionInputs', () => {
  it('constructs a complete typed prediction record', () => {
    const result = validatePredictionInputs(
      FEATURES,
      {
        age: makeInput('25'),
        region: makeInput('001'),
        active: makeInput('false'),
      },
    )

    expect(result.isValid).toBe(true)

    expect(result.features).toEqual({
      age: 25,
      region: '001',
      active: false,
    })

    expect(result.errors).toEqual({})
  })

  it('preserves explicit missing values', () => {
    const result = validatePredictionInputs(
      FEATURES,
      {
        age: makeInput('', true),
        region: makeInput(''),
        active: makeInput('false'),
      },
    )

    expect(result.isValid).toBe(true)

    expect(result.features).toEqual({
      age: null,
      region: '',
      active: false,
    })
  })

  it('returns field errors without a partial payload', () => {
    const result = validatePredictionInputs(
      FEATURES,
      {
        age: makeInput('invalid'),
        region: makeInput('Urban'),
        active: makeInput(''),
      },
    )

    expect(result.isValid).toBe(false)
    expect(result.features).toBeNull()

    expect(result.errors.age).toBeTruthy()
    expect(result.errors.active).toBeTruthy()

    expect(result.errors.region).toBeUndefined()
  })

  it('safely handles special feature names', () => {
    const features = [
      {
        ...CATEGORICAL,
        name: '__proto__',
      },
      {
        ...CATEGORICAL,
        name: 'constructor',
      },
    ]

    const inputs =
      createInitialPredictionInputs(features)

    inputs.__proto__.value = 'first'
    inputs.constructor.value = 'second'

    const result = validatePredictionInputs(
      features,
      inputs,
    )

    expect(result.isValid).toBe(true)

    expect(
      Object.getPrototypeOf(result.features),
    ).toBeNull()

    expect(result.features.__proto__).toBe(
      'first',
    )

    expect(result.features.constructor).toBe(
      'second',
    )
  })

  it('excludes inputs not required by the schema', () => {
    const result = validatePredictionInputs(
      [NUMERICAL],
      {
        age: makeInput('25'),
        unexpected: makeInput('ignored'),
      },
    )

    expect(result.features).toEqual({
      age: 25,
    })
  })
})
