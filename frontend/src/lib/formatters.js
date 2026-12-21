
const numberFormatter = new Intl.NumberFormat('en-US')

const percentageFormatter = new Intl.NumberFormat('en-US', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})


const MODEL_NAMES = {
  logistic_regression: 'Logistic Regression',
  knn: 'K-Nearest Neighbors',
  decision_tree: 'Decision Tree',
  random_forest: 'Random Forest',
  svm: 'Support Vector Machine',
}


const METRIC_NAMES = {
  accuracy: 'Accuracy',
  precision_macro: 'Macro Precision',
  recall_macro: 'Macro Recall',
  f1_macro: 'Macro F1',
  f1_weighted: 'Weighted F1',
  balanced_accuracy: 'Balanced Accuracy',
}


export function formatNumber(value) {
  if (!Number.isFinite(value)) {
    return '—'
  }

  return numberFormatter.format(value)
}


export function formatPercentage(value) {
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > 1
  ) {
    return '—'
  }

  return percentageFormatter.format(value)
}


export function formatDate(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return dateFormatter.format(date)
}


export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '—'
  }

  if (bytes < 1024) {
    return `${formatNumber(bytes)} B`
  }

  const units = ['KiB', 'MiB', 'GiB', 'TiB']

  let size = bytes / 1024
  let unitIndex = 0

  while (
    size >= 1024 &&
    unitIndex < units.length - 1
  ) {
    size /= 1024
    unitIndex += 1
  }

  return `${size.toFixed(2)} ${units[unitIndex]}`
}


export function formatModelName(value) {
  return Object.hasOwn(MODEL_NAMES, value)
    ? MODEL_NAMES[value]
    : 'Unknown model'
}


export function formatMetricName(value) {
  return Object.hasOwn(METRIC_NAMES, value)
    ? METRIC_NAMES[value]
    : 'Unknown metric'
}
