
export const UNAVAILABLE_STATISTIC = 'N/A'


function isFiniteNumber(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value)
  )
}


/**
 * Format a descriptive statistical value.
 *
 * Scientific notation preserves very small
 * and very large non-zero observations.
 */
export function formatStatistic(value) {
  if (!isFiniteNumber(value)) {
    return UNAVAILABLE_STATISTIC
  }

  const magnitude = Math.abs(value)

  if (
    magnitude !== 0 &&
    (magnitude < 0.0001 || magnitude >= 1e9)
  ) {
    return value.toExponential(3)
  }

  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 4,
  }).format(value === 0 ? 0 : value)
}


/**
 * Format an EDA percentage already in the
 * range 0–100.
 */
export function formatAnalysisPercentage(value) {
  if (
    !isFiniteNumber(value) ||
    value < 0 ||
    value > 100
  ) {
    return UNAVAILABLE_STATISTIC
  }

  return `${value.toFixed(2)}%`
}


/**
 * Format a Pearson correlation coefficient.
 */
export function formatCorrelation(value) {
  if (
    !isFiniteNumber(value) ||
    value < -1 ||
    value > 1
  ) {
    return UNAVAILABLE_STATISTIC
  }

  if (Math.abs(value) < 0.005) {
    return '0.00'
  }

  return value.toFixed(2)
}


/**
 * Format the majority-to-minority class ratio.
 */
export function formatImbalanceRatio(value) {
  if (
    !isFiniteNumber(value) ||
    value < 1
  ) {
    return UNAVAILABLE_STATISTIC
  }

  return `${value.toFixed(2)}:1`
}


/**
 * Format a backend feature type.
 */
export function formatFeatureType(value) {
  switch (value) {
    case 'numerical':
      return 'Numerical'

    case 'categorical':
      return 'Categorical'

    case 'boolean':
      return 'Boolean'

    default:
      return 'Unknown'
  }
}
