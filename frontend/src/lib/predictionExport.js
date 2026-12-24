
import Papa from 'papaparse'


/**
 * Generate a unique output column name without
 * overwriting an original model feature.
 */
function createUniqueColumnName(
  preferredName,
  usedNames,
) {
  let name = preferredName
  let suffix = 2

  while (usedNames.has(name)) {
    name = `${preferredName}_${suffix}`
    suffix += 1
  }

  usedNames.add(name)

  return name
}


/**
 * Prevent spreadsheet applications from
 * interpreting string values as formulas.
 */
function sanitizeCsvValue(value) {
  if (
    typeof value === 'string' &&
    /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)
  ) {
    return `'${value}`
  }

  return value
}


/**
 * Construct a CSV containing the original
 * validated features and their predictions.
 */
export function buildPredictionResultsCsv(
  schema,
  records,
  response,
) {
  if (
    !Array.isArray(schema?.features) ||
    schema.features.length === 0
  ) {
    throw new TypeError(
      'A valid model input schema is required.',
    )
  }

  if (
    !Array.isArray(records) ||
    records.length === 0
  ) {
    throw new TypeError(
      'Prediction input records are required.',
    )
  }

  if (
    !response ||
    !Array.isArray(response.predictions) ||
    response.prediction_count !== records.length ||
    response.predictions.length !== records.length
  ) {
    throw new Error(
      'Prediction results do not match the input records.',
    )
  }

  if (
    response.model_id !== schema.model_id ||
    response.version !== schema.version
  ) {
    throw new Error(
      'Prediction results do not match the selected model version.',
    )
  }

  const featureNames = schema.features.map(
    (feature) => feature.name,
  )

  const usedNames = new Set(featureNames)

  const predictionColumn =
    createUniqueColumnName(
      'prediction',
      usedNames,
    )

  const probabilityColumns =
    schema.supports_probabilities
      ? schema.class_labels.map((label) => ({
          label,

          name: createUniqueColumnName(
            `probability_${String(label)}`,
            usedNames,
          ),
        }))
      : []

  const fields = [
    ...featureNames,
    predictionColumn,
    ...probabilityColumns.map(
      (column) => column.name,
    ),
  ]

  const data = records.map(
    (record, index) => {
      const result =
        response.predictions[index]

      if (
        !result ||
        !Object.hasOwn(result, 'prediction')
      ) {
        throw new Error(
          `Prediction result ${index + 1} is invalid.`,
        )
      }

      const featureValues = featureNames.map(
        (name) => {
          if (!Object.hasOwn(record, name)) {
            throw new Error(
              `Record ${index + 1} is missing feature "${name}".`,
            )
          }

          return record[name]
        },
      )

      const probabilityValues =
        probabilityColumns.map((column) => {
          const probability =
            result.probabilities?.find(
              (item) =>
                item.label === column.label,
            )

          if (
            !probability ||
            !Number.isFinite(
              probability.probability,
            ) ||
            probability.probability < 0 ||
            probability.probability > 1
          ) {
            throw new Error(
              `Record ${index + 1} contains an invalid class probability.`,
            )
          }

          return probability.probability
        })

      return [
        ...featureValues,
        result.prediction,
        ...probabilityValues,
      ].map(sanitizeCsvValue)
    },
  )

  return Papa.unparse(
    {
      fields: fields.map(sanitizeCsvValue),
      data,
    },
    {
      delimiter: ',',
      newline: '\r\n',
      header: true,
    },
  )
}


/**
 * Generate a safe and identifiable filename
 * for the exported prediction results.
 */
export function getPredictionExportFilename(
  schema,
) {
  const modelName = String(
    schema.model_name ?? 'model',
  ).replace(/[^a-zA-Z0-9_-]/g, '_')

  const version =
    Number.isInteger(schema.version) &&
    schema.version > 0
      ? schema.version
      : 1

  const modelId = String(
    schema.model_id ?? '',
  ).replace(/[^a-zA-Z0-9_-]/g, '')

  return [
    modelName || 'model',
    `v${version}`,
    modelId.slice(0, 8) || 'results',
    'predictions.csv',
  ].join('_')
}


/**
 * Download generated CSV content through
 * a temporary browser object URL.
 */
export function downloadPredictionResultsCsv(
  schema,
  records,
  response,
) {
  const csv = buildPredictionResultsCsv(
    schema,
    records,
    response,
  )

  const filename =
    getPredictionExportFilename(schema)

  const blob = new Blob(
    ['\uFEFF', csv],
    {
      type: 'text/csv;charset=utf-8;',
    },
  )

  const url = URL.createObjectURL(blob)

  const link =
    document.createElement('a')

  try {
    link.href = url
    link.download = filename
    link.style.display = 'none'

    document.body.appendChild(link)

    link.click()
  } finally {
    link.remove()

    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 1000)
  }
}
