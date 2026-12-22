
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  UNAVAILABLE_STATISTIC,
  formatStatistic,
  formatAnalysisPercentage,
  formatCorrelation,
  formatImbalanceRatio,
  formatFeatureType,
} from './analysisFormatters'


describe('Unavailable statistic', () => {
  it('uses a consistent unavailable value', () => {
    expect(UNAVAILABLE_STATISTIC).toBe('N/A')
  })
})


describe('formatStatistic', () => {
  it.each([
    [0, '0'],
    [-0, '0'],
    [42, '42'],
    [-42, '-42'],
    [1234.56789, '1,234.5679'],
    [0.123456, '0.1235'],
    [-0.123456, '-0.1235'],
    [0.0001, '0.0001'],
    [0.00001, '1.000e-5'],
    [-0.00001, '-1.000e-5'],
    [1e9, '1.000e+9'],
    [-1e9, '-1.000e+9'],
    [999999999, '999,999,999'],
  ])('formats %s as %s', (value, expected) => {
    expect(formatStatistic(value)).toBe(expected)
  })

  it.each([
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    '42',
    '',
    true,
    false,
    {},
    [],
  ])('rejects invalid statistic %s', (value) => {
    expect(formatStatistic(value)).toBe('N/A')
  })
})


describe('formatAnalysisPercentage', () => {
  it.each([
    [0, '0.00%'],
    [1, '1.00%'],
    [0.5, '0.50%'],
    [25, '25.00%'],
    [33.3333, '33.33%'],
    [99.999, '100.00%'],
    [100, '100.00%'],
  ])('formats %s as %s', (value, expected) => {
    expect(
      formatAnalysisPercentage(value),
    ).toBe(expected)
  })

  it.each([
    -0.01,
    100.01,
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    '50',
    true,
  ])('rejects invalid percentage %s', (value) => {
    expect(
      formatAnalysisPercentage(value),
    ).toBe('N/A')
  })

  it('does not multiply EDA percentages by 100', () => {
    expect(
      formatAnalysisPercentage(33.33),
    ).toBe('33.33%')
  })
})


describe('formatCorrelation', () => {
  it.each([
    [-1, '-1.00'],
    [-0.8765, '-0.88'],
    [-0.0051, '-0.01'],
    [-0.0049, '0.00'],
    [-0, '0.00'],
    [0, '0.00'],
    [0.0049, '0.00'],
    [0.0051, '0.01'],
    [0.8765, '0.88'],
    [1, '1.00'],
  ])('formats %s as %s', (value, expected) => {
    expect(
      formatCorrelation(value),
    ).toBe(expected)
  })

  it.each([
    -1.01,
    1.01,
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    '0.5',
    false,
  ])('rejects invalid correlation %s', (value) => {
    expect(
      formatCorrelation(value),
    ).toBe('N/A')
  })

  it('distinguishes undefined correlation from zero', () => {
    expect(formatCorrelation(null)).toBe('N/A')
    expect(formatCorrelation(0)).toBe('0.00')
  })
})


describe('formatImbalanceRatio', () => {
  it.each([
    [1, '1.00:1'],
    [1.2345, '1.23:1'],
    [2.5, '2.50:1'],
    [19, '19.00:1'],
    [1000, '1000.00:1'],
  ])('formats %s as %s', (value, expected) => {
    expect(
      formatImbalanceRatio(value),
    ).toBe(expected)
  })

  it.each([
    0,
    0.99,
    -1,
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    '2',
    true,
  ])('rejects invalid imbalance ratio %s', (value) => {
    expect(
      formatImbalanceRatio(value),
    ).toBe('N/A')
  })
})


describe('formatFeatureType', () => {
  it.each([
    ['numerical', 'Numerical'],
    ['categorical', 'Categorical'],
    ['boolean', 'Boolean'],
  ])('formats %s as %s', (value, expected) => {
    expect(
      formatFeatureType(value),
    ).toBe(expected)
  })

  it.each([
    'unknown',
    'Numerical',
    'integer',
    '',
    null,
    undefined,
    42,
  ])('handles unknown feature type %s', (value) => {
    expect(
      formatFeatureType(value),
    ).toBe('Unknown')
  })
})
