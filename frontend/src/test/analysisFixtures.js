
import { DATASET_ID } from './datasetFixtures'


export function makeColumn(overrides = {}) {
  return {
    name: 'age',
    dtype: 'float64',
    feature_type: 'numerical',
    missing_count: 0,
    missing_percentage: 0,
    non_missing_count: 100,
    unique_count: 50,
    unique_percentage: 50,
    non_finite_count: 0,
    is_constant: false,
    is_all_missing: false,
    ...overrides,
  }
}


export function makeColumns() {
  return [
    makeColumn({
      name: 'age',
    }),

    makeColumn({
      name: 'income',
      missing_count: 10,
      missing_percentage: 10,
      non_missing_count: 90,
      unique_count: 45,
      unique_percentage: 45,
    }),

    makeColumn({
      name: 'region',
      dtype: 'str',
      feature_type: 'categorical',
      unique_count: 4,
      unique_percentage: 4,
    }),

    makeColumn({
      name: 'active',
      dtype: 'bool',
      feature_type: 'boolean',
      unique_count: 2,
      unique_percentage: 2,
    }),

    makeColumn({
      name: 'churn',
      dtype: 'str',
      feature_type: 'categorical',
      unique_count: 2,
      unique_percentage: 2,
    }),
  ]
}


export function makeOverview(overrides = {}) {
  return {
    row_count: 100,
    column_count: 5,
    total_cells: 500,
    numerical_columns: 2,
    categorical_columns: 2,
    boolean_columns: 1,
    missing_values: 10,
    missing_percentage: 2,
    duplicate_rows: 3,
    duplicate_percentage: 3,
    memory_usage_bytes: 8192,
    ...overrides,
  }
}


export function makeNumericalStatistics(
  overrides = {},
) {
  return {
    column: 'age',
    count: 100,
    mean: 40,
    median: 39,
    std: 10,
    variance: 100,
    min: 18,
    max: 70,
    q1: 30,
    q3: 50,
    iqr: 20,
    skewness: 0.25,
    kurtosis: -0.5,
    ...overrides,
  }
}


export function makeNumericalDistribution(
  overrides = {},
) {
  return {
    column: 'age',
    valid_count: 100,
    bins: [
      {
        lower_bound: 18,
        upper_bound: 30,
        count: 20,
      },
      {
        lower_bound: 30,
        upper_bound: 50,
        count: 60,
      },
      {
        lower_bound: 50,
        upper_bound: 70,
        count: 20,
      },
    ],
    ...overrides,
  }
}


export function makeCategoricalStatistics(
  overrides = {},
) {
  return {
    column: 'region',
    feature_type: 'categorical',
    non_missing_count: 100,
    unique_count: 4,
    most_frequent_value: 'North',
    most_frequent_count: 40,
    categories: [
      {
        value: 'North',
        count: 40,
        percentage: 40,
      },
      {
        value: 'South',
        count: 30,
        percentage: 30,
      },
      {
        value: 'East',
        count: 20,
        percentage: 20,
      },
      {
        value: 'West',
        count: 10,
        percentage: 10,
      },
    ],
    other_count: 0,
    other_percentage: 0,
    is_truncated: false,
    ...overrides,
  }
}


export function makeCorrelations(overrides = {}) {
  return {
    method: 'pearson',
    columns: ['age', 'income'],
    matrix: [
      [1, 0.75],
      [0.75, 1],
    ],
    ...overrides,
  }
}


export function makeQualityReport(overrides = {}) {
  return {
    total_issues: 2,
    warning_count: 1,
    info_count: 1,
    issues: [
      {
        code: 'duplicate_rows',
        severity: 'info',
        column: null,
        message: 'Duplicate rows detected.',
      },
      {
        code: 'missing_values',
        severity: 'warning',
        column: 'income',
        message: 'Income contains missing values.',
      },
    ],
    ...overrides,
  }
}


export function makeAnalysis(overrides = {}) {
  return {
    dataset_id: DATASET_ID,
    analyzed_at: '2026-12-22T10:00:00Z',
    overview: makeOverview(),
    columns: makeColumns(),

    numerical_statistics: [
      makeNumericalStatistics(),
    ],

    numerical_distributions: [
      makeNumericalDistribution(),
    ],

    categorical_statistics: [
      makeCategoricalStatistics(),
    ],

    correlations: makeCorrelations(),
    data_quality: makeQualityReport(),

    ...overrides,
  }
}


export function makeTargetAnalysis(overrides = {}) {
  return {
    dataset_id: DATASET_ID,
    analyzed_at: '2026-12-22T10:00:00Z',
    target_column: 'churn',
    dtype: 'str',
    feature_type: 'categorical',
    total_rows: 100,
    valid_count: 100,
    missing_count: 0,
    missing_percentage: 0,
    non_finite_count: 0,
    class_count: 2,

    class_distribution: [
      {
        label: 'No',
        count: 95,
        percentage: 95,
      },
      {
        label: 'Yes',
        count: 5,
        percentage: 5,
      },
    ],

    distribution_truncated: false,
    other_class_count: 0,
    other_sample_count: 0,
    majority_class_count: 95,
    minority_class_count: 5,
    imbalance_ratio: 19,
    is_imbalanced: true,
    majority_baseline_accuracy: 95,
    is_classification_candidate: true,
    warnings: [
      'The target classes are imbalanced.',
    ],
    blockers: [],
    ...overrides,
  }
}
