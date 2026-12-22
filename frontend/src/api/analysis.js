
import { apiClient } from './client'


export const DEFAULT_HISTOGRAM_BINS = 10

export const DEFAULT_TOP_CATEGORIES = 10

export const MIN_ANALYSIS_OPTION = 1

export const MAX_ANALYSIS_OPTION = 50

export const ANALYSIS_REQUEST_TIMEOUT = 120_000


const DATASET_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i


/**
 * Construct a safe analysis endpoint for a dataset.
 */
function getAnalysisPath(datasetId) {
  if (
    typeof datasetId !== 'string' ||
    !DATASET_ID_PATTERN.test(datasetId)
  ) {
    throw new TypeError('Invalid dataset ID.')
  }

  return `/datasets/${datasetId}/analysis`
}


/**
 * Validate bounded integer analysis parameters.
 */
function validateAnalysisOption(value, name) {
  if (
    !Number.isInteger(value) ||
    value < MIN_ANALYSIS_OPTION ||
    value > MAX_ANALYSIS_OPTION
  ) {
    throw new RangeError(
      `${name} must be an integer between ` +
      `${MIN_ANALYSIS_OPTION} and ${MAX_ANALYSIS_OPTION}.`,
    )
  }
}


/**
 * Retrieve a complete exploratory data analysis report.
 */
export async function getDatasetAnalysis(
  datasetId,
  {
    bins = DEFAULT_HISTOGRAM_BINS,
    topN = DEFAULT_TOP_CATEGORIES,
    signal,
  } = {},
) {
  const path = getAnalysisPath(datasetId)

  validateAnalysisOption(
    bins,
    'Histogram bins',
  )

  validateAnalysisOption(
    topN,
    'Top category count',
  )

  const response = await apiClient.get(
    path,
    {
      params: {
        bins,
        top_n: topN,
      },
      signal,
      timeout: ANALYSIS_REQUEST_TIMEOUT,
    },
  )

  return response.data
}


/**
 * Analyze a selected classification target.
 */
export async function getTargetAnalysis(
  datasetId,
  targetColumn,
  { signal } = {},
) {
  const path = getAnalysisPath(datasetId)

  if (
    typeof targetColumn !== 'string' ||
    targetColumn.length === 0
  ) {
    throw new TypeError(
      'A target column must be selected.',
    )
  }

  const response = await apiClient.get(
    `${path}/target`,
    {
      params: {
        target_column: targetColumn,
      },
      signal,
      timeout: ANALYSIS_REQUEST_TIMEOUT,
    },
  )

  return response.data
}
