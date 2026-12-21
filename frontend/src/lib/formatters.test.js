
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  formatNumber,
  formatPercentage,
  formatDate,
  formatFileSize,
  formatModelName,
  formatMetricName,
} from './formatters'


describe('formatNumber', () => {
  it.each([
    [0, '0'],
    [150, '150'],
    [100000, '100,000'],
    [1234567, '1,234,567'],
    [NaN, '—'],
    [Infinity, '—'],
    [null, '—'],
    [undefined, '—'],
    ['100', '—'],
  ])('formats %s correctly', (value, expected) => {
    expect(formatNumber(value)).toBe(expected)
  })
})


describe('formatPercentage', () => {
  it.each([
    [0, '0.00%'],
    [1, '100.00%'],
    [0.5, '50.00%'],
    [0.9665359477124185, '96.65%'],
    [0.123456, '12.35%'],
    [-0.1, '—'],
    [1.1, '—'],
    [NaN, '—'],
    [Infinity, '—'],
    [null, '—'],
    [undefined, '—'],
    ['0.95', '—'],
  ])('formats %s correctly', (value, expected) => {
    expect(formatPercentage(value)).toBe(expected)
  })
})


describe('formatDate', () => {
  it('formats a valid local date', () => {
    expect(
      formatDate('2026-12-21T12:00:00'),
    ).toBe('21 Dec 2026')
  })

  it.each([
    '',
    '   ',
    'invalid-date',
    null,
    undefined,
    123456,
  ])('rejects invalid date %s', (value) => {
    expect(formatDate(value)).toBe('—')
  })
})


describe('formatFileSize', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1023, '1,023 B'],
    [1024, '1.00 KiB'],
    [3877, '3.79 KiB'],
    [1048576, '1.00 MiB'],
    [1073741824, '1.00 GiB'],
    [1099511627776, '1.00 TiB'],
    [-1, '—'],
    [NaN, '—'],
    [Infinity, '—'],
    [null, '—'],
    [undefined, '—'],
  ])('formats %s correctly', (value, expected) => {
    expect(formatFileSize(value)).toBe(expected)
  })
})


describe('formatModelName', () => {
  it.each([
    ['logistic_regression', 'Logistic Regression'],
    ['knn', 'K-Nearest Neighbors'],
    ['decision_tree', 'Decision Tree'],
    ['random_forest', 'Random Forest'],
    ['svm', 'Support Vector Machine'],
    ['invalid', 'Unknown model'],
    ['constructor', 'Unknown model'],
    ['__proto__', 'Unknown model'],
    [null, 'Unknown model'],
  ])('formats %s correctly', (value, expected) => {
    expect(formatModelName(value)).toBe(expected)
  })
})


describe('formatMetricName', () => {
  it.each([
    ['accuracy', 'Accuracy'],
    ['precision_macro', 'Macro Precision'],
    ['recall_macro', 'Macro Recall'],
    ['f1_macro', 'Macro F1'],
    ['f1_weighted', 'Weighted F1'],
    ['balanced_accuracy', 'Balanced Accuracy'],
    ['invalid', 'Unknown metric'],
    ['constructor', 'Unknown metric'],
    ['__proto__', 'Unknown metric'],
    [null, 'Unknown metric'],
  ])('formats %s correctly', (value, expected) => {
    expect(formatMetricName(value)).toBe(expected)
  })
})
