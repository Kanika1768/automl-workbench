import Papa from 'papaparse'

import {
  MAX_PREDICTION_BATCH_SIZE,
} from '../api/predictions'

import {
  parsePredictionFeatureValue,
} from './predictionInputs'


export const MAX_PREDICTION_CSV_SIZE =
  5 * 1024 * 1024


function createInvalidResult(errors) {
  return {
    isValid: false,
    records: [],
    recordCount: 0,
    errors,
  }
}


/**
 * Convert a CSV cell into the input representation
 * used by the shared prediction feature validator.
 */
function createCsvFeatureInput(feature, rawValue) {
  if (feature.feature_type === 'categorical') {
    return {
      value: rawValue,
      missing: false,
    }
  }

  const value = rawValue.trim()

  return {
    value:
      feature.feature_type === 'boolean'
        ? value.toLowerCase()
        : value,

    missing: value.length === 0,
  }
}


/**
 * Parse CSV text and validate every record against
 * the registered model's original feature schema.
 */
export function parsePredictionCsv(
  csvText,
  features,
  maxBatchSize = MAX_PREDICTION_BATCH_SIZE,
) {
  if (
    typeof csvText !== 'string' ||
    csvText.trim().length === 0
  ) {
    return createInvalidResult([
      'The CSV file is empty.',
    ])
  }

  if (
    !Array.isArray(features) ||
    features.length === 0
  ) {
    return createInvalidResult([
      'The model input schema is unavailable.',
    ])
  }

  if (
    !Number.isInteger(maxBatchSize) ||
    maxBatchSize < 1 ||
    maxBatchSize > MAX_PREDICTION_BATCH_SIZE
  ) {
    return createInvalidResult([
      'The model batch size limit is invalid.',
    ])
  }

  const parsed = Papa.parse(
    csvText.replace(/^\uFEFF/, ''),
    {
      delimiter: ',',
      header: false,
      dynamicTyping: false,
      skipEmptyLines: false,
      preview: maxBatchSize + 2,
    },
  )

  if (parsed.errors.length > 0) {
    return createInvalidResult([
      'The CSV contains malformed data. Check its quoting and formatting.',
    ])
  }

  const rows = [...parsed.data]

  // Remove the empty record produced by a final
  // line terminator, without discarding valid cells.
  if (
    !parsed.meta.truncated &&
    /(?:\r\n|\n|\r)$/.test(csvText)
  ) {
    const lastRow = rows.at(-1)

    if (
      lastRow?.length === 1 &&
      lastRow[0] === ''
    ) {
      rows.pop()
    }
  }

  const headers = rows[0] ?? []
  const dataRows = rows.slice(1)

  if (
    headers.length === 0 ||
    headers.some((header) => header.length === 0)
  ) {
    return createInvalidResult([
      'The CSV must contain non-empty column names.',
    ])
  }

  if (new Set(headers).size !== headers.length) {
    return createInvalidResult([
      'The CSV contains duplicate column names.',
    ])
  }

  const expectedNames = features.map(
    (feature) => feature.name,
  )

  const expectedNameSet = new Set(expectedNames)
  const headerSet = new Set(headers)

  const missingColumns = expectedNames.filter(
    (name) => !headerSet.has(name),
  )

  const unexpectedColumns = headers.filter(
    (name) => !expectedNameSet.has(name),
  )

  const headerErrors = []

  if (missingColumns.length > 0) {
    headerErrors.push(
      `Missing required columns: ${missingColumns.join(', ')}.`,
    )
  }

  if (unexpectedColumns.length > 0) {
    headerErrors.push(
      `Unexpected columns: ${unexpectedColumns.join(', ')}.`,
    )
  }

  if (headerErrors.length > 0) {
    return createInvalidResult(headerErrors)
  }

  if (dataRows.length === 0) {
    return createInvalidResult([
      'The CSV must contain at least one prediction record.',
    ])
  }

  if (
    parsed.meta.truncated ||
    dataRows.length > maxBatchSize
  ) {
    return createInvalidResult([
      `The CSV cannot contain more than ${maxBatchSize.toLocaleString('en-US')} prediction records.`,
    ])
  }

  const columnIndexes = new Map(
    headers.map((name, index) => [
      name,
      index,
    ]),
  )

  const records = []
  const errors = []

  for (
    let rowIndex = 0;
    rowIndex < dataRows.length;
    rowIndex += 1
  ) {
    const row = dataRows[rowIndex]
    const recordNumber = rowIndex + 1

    if (row.length !== headers.length) {
      errors.push(
        `Record ${recordNumber}: Expected ${headers.length} columns but found ${row.length}.`,
      )

      continue
    }

    const record = Object.create(null)
    let rowIsValid = true

    for (const feature of features) {
      const columnIndex = columnIndexes.get(
        feature.name,
      )

      const rawValue = row[columnIndex]

      const input = createCsvFeatureInput(
        feature,
        rawValue,
      )

      const {
        value,
        error,
      } = parsePredictionFeatureValue(
        feature,
        input,
      )

      if (error) {
        errors.push(
          `Record ${recordNumber}, "${feature.name}": ${error}`,
        )

        rowIsValid = false
      } else {
        record[feature.name] = value
      }
    }

    if (rowIsValid) {
      records.push(record)
    }
  }

  if (errors.length > 0) {
    return createInvalidResult(errors)
  }

  return {
    isValid: true,
    records,
    recordCount: records.length,
    errors: [],
  }
}


/**
 * Read and validate a user-selected CSV file.
 */
export async function readPredictionCsvFile(
  file,
  features,
  maxBatchSize = MAX_PREDICTION_BATCH_SIZE,
) {
  if (!(file instanceof File)) {
    return createInvalidResult([
      'Choose a CSV file.',
    ])
  }

  if (!/\.csv$/i.test(file.name)) {
    return createInvalidResult([
      'Only CSV files are supported.',
    ])
  }

  if (file.size === 0) {
    return createInvalidResult([
      'The CSV file is empty.',
    ])
  }

  if (file.size > MAX_PREDICTION_CSV_SIZE) {
    return createInvalidResult([
      'The CSV file cannot exceed 5 MiB.',
    ])
  }

  let csvText

  try {
    csvText = await file.text()
  } catch {
    return createInvalidResult([
      'Unable to read the CSV file.',
    ])
  }

  return parsePredictionCsv(
    csvText,
    features,
    maxBatchSize,
  )
}