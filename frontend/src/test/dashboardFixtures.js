
export function makeEmptyDashboard() {
  return {
    statistics: {
      total_datasets: 0,
      total_experiments: 0,
      total_training_runs: 0,
      total_registered_models: 0,
    },

    training_run_counts: {
      pending: 0,
      running: 0,
      succeeded: 0,
      failed: 0,
    },

    recent_datasets: [],
    recent_experiments: [],
    recent_models: [],
  }
}


export function makePopulatedDashboard() {
  return {
    statistics: {
      total_datasets: 1,
      total_experiments: 1,
      total_training_runs: 1,
      total_registered_models: 1,
    },

    training_run_counts: {
      pending: 0,
      running: 0,
      succeeded: 1,
      failed: 0,
    },

    recent_datasets: [
      {
        id: 'dataset-1',
        name: 'iris_prediction_test',
        row_count: 150,
        column_count: 5,
        file_size_bytes: 3877,
        created_at: '2026-12-21T12:00:00Z',
      },
    ],

    recent_experiments: [
      {
        id: 'experiment-1',
        name: 'Iris Classification',
        dataset_id: 'dataset-1',
        dataset_name: 'iris_prediction_test',
        status: 'succeeded',
        latest_run_id: 'run-1',
        created_at: '2026-12-21T12:00:00Z',
      },
    ],

    recent_models: [
      {
        id: 'model-1',
        experiment_id: 'experiment-1',
        experiment_name: 'Iris Classification',
        training_run_id: 'run-1',
        model_name: 'svm',
        selection_metric: 'f1_macro',
        version: 1,
        best_cv_score: 0.9665359477124185,
        created_at: '2026-12-21T12:00:00Z',
      },
    ],
  }
}


export function createDeferred() {
  let resolve
  let reject

  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })

  return {
    promise,
    resolve,
    reject,
  }
}
