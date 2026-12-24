import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  render,
  screen,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  executeTrainingRun,
  getTrainingRun,
  listTrainingRuns,
} from '../../../api/trainingRuns'

import {
  makeExperiment,
  EXPERIMENT_ID,
} from '../../../test/experimentFixtures'

import {
  mockNativeDialogs,
} from '../../../test/datasetFixtures'

import {
  ExperimentTrainingWorkspace,
} from './ExperimentTrainingWorkspace'

vi.mock('../../../api/trainingRuns', () => ({
  DEFAULT_TRAINING_RUN_PAGE_SIZE: 20,
  MAX_TRAINING_RUN_OFFSET: 2_147_483_647,
  executeTrainingRun: vi.fn(),
  getTrainingRun: vi.fn(),
  listTrainingRuns: vi.fn(),
}))

const RUN_ID =
  '3c50cfe1-16a1-4763-af87-08e59d325161'

const SECOND_RUN_ID =
  '123e4567-e89b-12d3-a456-426614174011'

function makeRun(overrides = {}) {
  return {
    id: RUN_ID,
    experiment_id: EXPERIMENT_ID,
    status: 'succeeded',
    best_model_name: 'svm',
    best_cv_score: 0.9665,
    error_message: null,
    created_at: '2026-12-24T04:14:40Z',
    started_at: '2026-12-24T04:14:40Z',
    completed_at: '2026-12-24T04:14:41Z',
    ...overrides,
  }
}

function makeHistory(runs = [makeRun()]) {
  return {
    experiment_id: EXPERIMENT_ID,
    runs,
    total: runs.length,
    limit: 20,
    offset: 0,
  }
}
function makeEvaluation(overrides = {}) {
  return {
    sample_count: 30,
    class_count: 3,

    metrics: {
      accuracy: 29 / 30,
      precision_macro: (1 + 1 + 10 / 11) / 3,
      recall_macro: (1 + 0.9 + 1) / 3,
      f1_macro: (1 + 18 / 19 + 20 / 21) / 3,
      f1_weighted: (1 + 18 / 19 + 20 / 21) / 3,
      balanced_accuracy: (1 + 0.9 + 1) / 3,
    },

    confusion_matrix: {
      labels: [
        'setosa',
        'versicolor',
        'virginica',
      ],
      matrix: [
        [10, 0, 0],
        [0, 9, 1],
        [0, 0, 10],
      ],
    },

    classification_report: [
      {
        label: 'setosa',
        precision: 1,
        recall: 1,
        f1_score: 1,
        support: 10,
      },
      {
        label: 'versicolor',
        precision: 1,
        recall: 0.9,
        f1_score: 18 / 19,
        support: 10,
      },
      {
        label: 'virginica',
        precision: 10 / 11,
        recall: 1,
        f1_score: 20 / 21,
        support: 10,
      },
    ],

    roc_auc: {
      available: false,
      score: null,
      method: null,
      reason:
        'The model does not provide suitable scores for the supported ROC-AUC calculation.',
    },

    prediction_duration_seconds: 0.0005,

    ...overrides,
  }
}

function makeTrainingMetadata(overrides = {}) {
  return {
    best_model_hyperparameters: {
      C: 1,
      gamma: 'scale',
      degree: 3,
      kernel: 'rbf',
      class_weight: null,
    },

    feature_schema: {
      feature_columns: [
        'sepal length (cm)',
        'sepal width (cm)',
        'petal length (cm)',
        'petal width (cm)',
      ],

      numerical_columns: [
        'sepal length (cm)',
        'sepal width (cm)',
        'petal length (cm)',
        'petal width (cm)',
      ],

      categorical_columns: [],
      boolean_columns: [],
    },

    target_column: 'target',
    excluded_columns: [],

    train_size: 120,
    test_size: 30,
    total_size: 150,
    feature_count: 4,
    class_count: 3,

    durations: {
      data_preparation_seconds: 0.035,
      model_selection_seconds: 0.390,
      final_training_seconds: 0.001,
      evaluation_seconds: 0.005,
      total_seconds: 0.432,
    },

    ...overrides,
  }
}
function makeRunDetails(overrides = {}) {
  return {
    ...makeRun(),
    configuration_snapshot:
      makeExperiment().configuration,
    selection_result: null,
    evaluation_result: null,
    training_metadata: null,
    ...overrides,
  }
}
function makeEvaluatedRunDetails(overrides = {}) {
  const configuration =
    makeExperiment().configuration

  configuration.data_preparation
    .feature_selection.target_column = 'target'

  return makeRunDetails({
    configuration_snapshot: configuration,

    dataset_checksum: 'a'.repeat(64),

    environment_metadata: {
      python: '3.11.18',
      scikit_learn: '1.9.1',
      numpy: '2.4.6',
      pandas: '3.1.2',
      scipy: '1.17.1',
      joblib: '1.6.0',
      threadpoolctl: '3.8.0',
      platform: 'Darwin',
      architecture: 'arm64',
    },

    evaluation_result: makeEvaluation(),

    training_metadata: makeTrainingMetadata(),

    ...overrides,
  })
}
function renderWorkspace() {
  return render(
    <ExperimentTrainingWorkspace
      experiment={makeExperiment()}
    />,
  )
}

mockNativeDialogs()

beforeEach(() => {
  vi.resetAllMocks()

  listTrainingRuns.mockResolvedValue(
    makeHistory(),
  )

  getTrainingRun.mockResolvedValue(
    makeRunDetails(),
  )
})

describe('ExperimentTrainingWorkspace', () => {
  it('retrieves and displays results for a valid training run UUID', async () => {
    const user = userEvent.setup()

    renderWorkspace()

    const viewButton = await screen.findByRole(
      'button',
      {
        name: /view results/i,
      },
    )

    await user.click(viewButton)

    expect(getTrainingRun).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_ID,
      RUN_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      await screen.findByText(`Run ID: ${RUN_ID}`),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('heading', {
        name: 'Training results',
      }),
    ).toBeInTheDocument()

    expect(executeTrainingRun).not.toHaveBeenCalled()
  })

  it('displays held-out evaluation results for a successful training run', async () => {
    const user = userEvent.setup()
    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails(),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const evaluation = await screen.findByRole(
      'region',
      {
        name: 'Model evaluation',
      },
    )

    expect(
      within(evaluation).getByText(
        'Held-out test set',
      ),
    ).toBeInTheDocument()

    expect(
      within(evaluation).getByRole('heading', {
        name: 'Evaluation metrics',
      }),
    ).toBeInTheDocument()

    expect(
      within(evaluation).getAllByText(
        '96.67%',
      ).length,
    ).toBeGreaterThan(0)

    expect(
      within(evaluation).getByRole('heading', {
        name: 'Classification report',
      }),
    ).toBeInTheDocument()

    const report = within(evaluation).getByRole(
      'region',
      {
        name: 'Classification report',
      },
    )

    expect(
      within(report).getByRole('rowheader', {
        name: 'setosa',
      }),
    ).toBeInTheDocument()

    expect(
      within(report).getByRole('rowheader', {
        name: 'versicolor',
      }),
    ).toBeInTheDocument()

    expect(
      within(report).getByRole('rowheader', {
        name: 'virginica',
      }),
    ).toBeInTheDocument()

    expect(executeTrainingRun).not.toHaveBeenCalled()
  })

  it('does not retrieve results for a malformed training run UUID', async () => {
    const user = userEvent.setup()

    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun({
          id: 'invalid-run-id',
        }),
      ]),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    expect(getTrainingRun).not.toHaveBeenCalled()

    expect(
      screen.queryByRole('heading', {
        name: 'Training results',
      }),
    ).not.toBeInTheDocument()
  })

  it('retrieves the selected historical run instead of the latest run', async () => {
    const user = userEvent.setup()

    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun(),
        makeRun({
          id: SECOND_RUN_ID,
          best_model_name: 'random_forest',
          best_cv_score: 0.92,
        }),
      ]),
    )

    getTrainingRun.mockResolvedValue(
      makeRunDetails({
        id: SECOND_RUN_ID,
        best_model_name: 'random_forest',
        best_cv_score: 0.92,
      }),
    )

    renderWorkspace()

    const historicalRow = await screen.findByRole(
      'row',
      {
        name: /random forest/i,
      },
    )

    await user.click(
      within(historicalRow).getByRole('button', {
        name: /view results/i,
      }),
    )

    expect(getTrainingRun).toHaveBeenCalledExactlyOnceWith(
      EXPERIMENT_ID,
      SECOND_RUN_ID,
      {
        signal: expect.any(AbortSignal),
      },
    )

    expect(
      await screen.findByText(
        `Run ID: ${SECOND_RUN_ID}`,
      ),
    ).toBeInTheDocument()
  })

  it('closes the selected training results', async () => {
    const user = userEvent.setup()

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    expect(
      await screen.findByText(`Run ID: ${RUN_ID}`),
    ).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', {
        name: 'Close results',
      }),
    )

    expect(
      screen.queryByRole('heading', {
        name: 'Training results',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(`Run ID: ${RUN_ID}`),
    ).not.toBeInTheDocument()
  })
  it('displays the ROC-AUC score when available', async () => {
    const user = userEvent.setup()

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails({
        evaluation_result: makeEvaluation({
          roc_auc: {
            available: true,
            score: 0.98,
            method: 'multiclass_ovr_macro_probability',
            reason: null,
          },
        }),
      }),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const rocAuc = await screen.findByRole(
      'region',
      {
        name: 'ROC-AUC evaluation',
      },
    )

    expect(
      within(rocAuc).getByText('98.00%'),
    ).toBeInTheDocument()

    expect(
      within(rocAuc).getByText('Available'),
    ).toBeInTheDocument()

    expect(
      within(rocAuc).getByText(
        'Multiclass one-vs-rest macro average using probabilities',
      ),
    ).toBeInTheDocument()
  })

  it('displays the recorded reason when ROC-AUC is unavailable', async () => {
    const user = userEvent.setup()

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails(),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const rocAuc = await screen.findByRole(
      'region',
      {
        name: 'ROC-AUC evaluation',
      },
    )

    expect(
      within(rocAuc).getByText(
        'ROC-AUC unavailable',
      ),
    ).toBeInTheDocument()

    expect(
      within(rocAuc).getByText(
        'The model does not provide suitable scores for the supported ROC-AUC calculation.',
      ),
    ).toBeInTheDocument()
  })

  it('displays the recorded training metadata', async () => {
    const user = userEvent.setup()

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails(),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const metadata = await screen.findByRole(
      'region',
      {
        name: 'Training metadata',
      },
    )

    expect(
      within(metadata).getByText('150', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      within(metadata).getByText('120', {
        exact: true,
      }),
    ).toBeInTheDocument()

    expect(
      within(metadata).getByText('30', {
        exact: true,
      }),
    ).toBeInTheDocument()

    await user.click(
      within(metadata).getByText(
        'Feature schema',
        {
          exact: true,
        },
      ),
    )

    expect(
      within(metadata).getByText(
        'sepal length (cm)',
      ),
    ).toBeVisible()

    expect(
      within(metadata).getByText(
        'petal width (cm)',
      ),
    ).toBeVisible()

    await user.click(
      within(metadata).getByText(
        'Winning model hyperparameters',
        {
          exact: true,
        },
      ),
    )

    expect(
      within(metadata).getByText('rbf'),
    ).toBeVisible()

    await user.click(
      within(metadata).getByText(
        'Execution durations',
        {
          exact: true,
        },
      ),
    )

    expect(
      within(metadata).getByText('0.432 s'),
    ).toBeVisible()
  })

  it('displays the dataset fingerprint and recorded runtime environment', async () => {
    const user = userEvent.setup()

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails(),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const reproducibility =
      await screen.findByRole('region', {
        name: 'Training reproducibility',
      })

    expect(
      within(reproducibility).getByText(
        'a'.repeat(64),
      ),
    ).toBeVisible()

    await user.click(
      within(reproducibility).getByText(
        'Runtime environment',
        {
          exact: true,
        },
      ),
    )

    expect(
      within(reproducibility).getByText(
        'Scikit-learn',
        {
          exact: true,
        },
      ),
    ).toBeVisible()

    expect(
      within(reproducibility).getByText(
        '1.9.1',
      ),
    ).toBeVisible()

    expect(
      within(reproducibility).getByText(
        '3.11.18',
      ),
    ).toBeVisible()

    expect(
      within(reproducibility).getByText(
        'arm64',
      ),
    ).toBeVisible()
  })

  it('displays the saved configuration instead of the current experiment settings', async () => {
    const user = userEvent.setup()

    const experiment = makeExperiment()

    experiment.configuration.training
      .selection_metric = 'accuracy'

    experiment.configuration.training
      .cross_validation.n_splits = 3

    experiment.configuration.data_preparation
      .split.test_size = 0.3

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails(),
    )

    render(
      <ExperimentTrainingWorkspace
        experiment={experiment}
      />,
    )

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const reproducibility =
      await screen.findByRole('region', {
        name: 'Training reproducibility',
      })

    await user.click(
      within(reproducibility).getByText(
        'Configuration snapshot',
        {
          exact: true,
        },
      ),
    )

    const snapshot =
      within(reproducibility).getByRole(
        'region',
        {
          name: 'Experiment configuration',
        },
      )

    expect(
      within(snapshot).getByText('Macro F1', {
        exact: true,
      }),
    ).toBeVisible()

    expect(
      within(snapshot).getByText('80.00%', {
        exact: true,
      }),
    ).toBeVisible()

    expect(
      within(snapshot).getByText('20.00%', {
        exact: true,
      }),
    ).toBeVisible()

    expect(
      within(snapshot).queryByText('Accuracy', {
        exact: true,
      }),
    ).not.toBeInTheDocument()

    expect(
      within(snapshot).queryByText('30.00%', {
        exact: true,
      }),
    ).not.toBeInTheDocument()
  })

  it('displays failed training results without successful evaluation or metadata', async () => {
    const user = userEvent.setup()

    const failure = {
      status: 'failed',
      best_model_name: null,
      best_cv_score: null,
      error_message:
        'Insufficient training samples for cross-validation.',
    }

    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun(failure),
      ]),
    )

    getTrainingRun.mockResolvedValue(
      makeEvaluatedRunDetails({
        ...failure,
        selection_result: null,
        evaluation_result: null,
        training_metadata: null,
      }),
    )

    renderWorkspace()

    await user.click(
      await screen.findByRole('button', {
        name: /view results/i,
      }),
    )

    const failureAlert = await screen.findByRole(
      'alert',
    )

    expect(
      within(failureAlert).getByText(
        'Training failed',
      ),
    ).toBeInTheDocument()

    expect(
      within(failureAlert).getByText(
        'Insufficient training samples for cross-validation.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Model evaluation',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Training metadata',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.getByRole('region', {
        name: 'Training reproducibility',
      }),
    ).toBeInTheDocument()

    expect(
      executeTrainingRun,
    ).not.toHaveBeenCalled()
  })
})

// ============================================================
// Optimization-aware training execution
// ============================================================

describe('Optimization-aware training execution', () => {
  function makeOptimizedExperiment() {
    const experiment = makeExperiment()

    experiment.configuration.training.selected_models = [
      'logistic_regression',
      'random_forest',
    ]

    experiment.configuration.training
      .cross_validation.n_splits = 3

    experiment.configuration.training.optimization = {
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    }

    return experiment
  }

  function expectTrainingStatistic(label, value) {
    const term = screen.getByText(label, {
      selector: 'dt',
      exact: true,
    })

    expect(term.nextElementSibling)
      .toHaveTextContent(String(value))
  }

  it('displays the optimized training workload', async () => {
    render(
      <ExperimentTrainingWorkspace
        experiment={makeOptimizedExperiment()}
      />,
    )

    expectTrainingStatistic(
      'Training strategy',
      'Optimized',
    )

    expectTrainingStatistic(
      'Selected algorithms',
      '2',
    )

    expectTrainingStatistic(
      'Cross-validation',
      '3 folds',
    )

    expectTrainingStatistic(
      'Maximum planned CV fits',
      '78',
    )

    expectTrainingStatistic(
      'Baseline CV fits',
      '6',
    )

    expectTrainingStatistic(
      'Additional search trials',
      '24',
    )

    expectTrainingStatistic(
      'Nominal search budget',
      '180 seconds',
    )

    expect(
      screen.getByText(
        /The search timeout is a soft limit/,
      ),
    ).toBeInTheDocument()

    await screen.findByRole('button', {
      name: 'Start training',
    })
  })

  it('preserves standard training for historical configurations', async () => {
    const experiment = makeOptimizedExperiment()

    delete experiment.configuration.training.optimization

    render(
      <ExperimentTrainingWorkspace
        experiment={experiment}
      />,
    )

    expectTrainingStatistic(
      'Training strategy',
      'Standard',
    )

    expectTrainingStatistic(
      'Maximum planned CV fits',
      '6',
    )

    expect(
      screen.queryByText(
        'Additional search trials',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByText(
        'Nominal search budget',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    await screen.findByRole('button', {
      name: 'Start training',
    })
  })

  it('prevents execution with invalid optimization settings', async () => {
    const user = userEvent.setup()

    const experiment = makeOptimizedExperiment()

    experiment.configuration.training
      .optimization.n_trials = 31

    render(
      <ExperimentTrainingWorkspace
        experiment={experiment}
      />,
    )

    await screen.findByRole('button', {
      name: /view results/i,
    })

    const startButton = screen.getByRole(
      'button',
      { name: 'Start training' },
    )

    expect(startButton).toBeDisabled()

    expect(
      screen.getByText(
        'Invalid training configuration',
        { exact: true },
      ),
    ).toBeInTheDocument()

    await user.click(startButton)

    expect(executeTrainingRun)
      .not.toHaveBeenCalled()
  })

  it('prevents optimized training while another run is active', async () => {
    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun({
          status: 'running',
          best_model_name: null,
          best_cv_score: null,
          completed_at: null,
        }),
      ]),
    )

    render(
      <ExperimentTrainingWorkspace
        experiment={makeOptimizedExperiment()}
      />,
    )

    expect(
      await screen.findByText(
        'Training run already active',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('button', {
        name: 'Start training',
      }),
    ).toBeDisabled()

    expect(executeTrainingRun)
      .not.toHaveBeenCalled()
  })
})


// ============================================================
// Optimized training confirmation
// ============================================================

describe('Optimized training confirmation', () => {
  function makeOptimizedExperiment() {
    const experiment = makeExperiment()

    experiment.configuration.training.optimization = {
      enabled: true,
      n_trials: 12,
      timeout_seconds: 90,
    }

    return experiment
  }

  async function openConfirmation(user) {
    render(
      <ExperimentTrainingWorkspace
        experiment={makeOptimizedExperiment()}
      />,
    )

    await screen.findByRole('button', {
      name: /view results/i,
    })

    const startButton = screen.getByRole(
      'button',
      { name: 'Start training' },
    )

    expect(startButton).toBeEnabled()

    await user.click(startButton)

    return screen.getByRole('dialog', {
      name: 'Start model training?',
    })
  }

  it('explains optimization before execution and allows cancellation', async () => {
    const user = userEvent.setup()

    const dialog = await openConfirmation(user)

    expect(
      within(dialog).getByText(
        /search additional hyperparameter configurations/,
      ),
    ).toBeInTheDocument()

    expect(
      within(dialog).getByText(
        /Optimization may take longer than standard training/,
      ),
    ).toBeInTheDocument()

    expect(executeTrainingRun)
      .not.toHaveBeenCalled()

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Cancel',
      }),
    )

    expect(
      screen.queryByRole('dialog'),
    ).not.toBeInTheDocument()

    expect(executeTrainingRun)
      .not.toHaveBeenCalled()
  })

  it('executes optimized training only after confirmation', async () => {
    const user = userEvent.setup()

    executeTrainingRun.mockResolvedValue(
      makeRunDetails(),
    )

    const dialog = await openConfirmation(user)

    expect(executeTrainingRun)
      .not.toHaveBeenCalled()

    await user.click(
      within(dialog).getByRole('button', {
        name: 'Start training',
      }),
    )

    expect(
      await screen.findByText(
        'Training completed successfully',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(executeTrainingRun)
      .toHaveBeenCalledExactlyOnceWith(
        EXPERIMENT_ID,
        {
          signal: expect.any(AbortSignal),
          searchBudgetSeconds:
            makeOptimizedExperiment()
              .configuration.training.selected_models.length * 90,
        },
      )

    expect(listTrainingRuns.mock.calls.length)
      .toBeGreaterThanOrEqual(2)
  })
})


// ============================================================
// Persisted optimization results integration
// ============================================================

vi.mock('./OptimizationHistoryChart', () => ({
  OptimizationHistoryChart: ({
    history,
    selectionMetric,
  }) => (
    <div
      data-testid="workspace-optimization-chart"
      data-model={history.model_name}
      data-metric={selectionMetric}
    />
  ),
}))


function makeWorkspaceSelection({
  optimized = true,
  failed = false,
} = {}) {
  const baseline = {
    model_name: 'svm',
    selection_metric: 'f1_macro',
    status: failed ? 'failed' : 'success',

    hyperparameters: {
      C: 1,
      kernel: 'rbf',
      gamma: 'scale',
      degree: 3,
      class_weight: null,
    },

    fold_scores: failed
      ? []
      : [0.9, 0.9, 0.9, 0.9, 0.9],

    mean_score: failed ? null : 0.9,
    std_score: failed ? null : 0,
    duration_seconds: 0.2,

    error_message: failed
      ? 'Baseline evaluation failed.'
      : null,
  }

  const trial = {
    ...baseline,

    hyperparameters: {
      ...baseline.hyperparameters,
      C: 2.5,
    },

    fold_scores: failed
      ? []
      : [0.96, 0.96, 0.96, 0.96, 0.96],

    mean_score: failed ? null : 0.96,

    error_message: failed
      ? 'Search trial evaluation failed.'
      : null,
  }

  const selected =
    optimized && !failed
      ? trial
      : baseline

  return {
    selection_metric: 'f1_macro',
    n_splits: 5,
    cv_random_state: 42,

    candidates: [selected],

    ranked_candidates: failed
      ? []
      : [selected],

    best_model_name: failed
      ? null
      : 'svm',

    successful_count: failed ? 0 : 1,
    failed_count: failed ? 1 : 0,
    skipped_count: 0,

    total_duration_seconds:
      optimized ? 0.4 : 0.2,

    optimization_results: optimized
      ? [
          {
            model_name: 'svm',
            baseline,

            trials: [
              {
                trial_number: 0,
                result: trial,
              },
            ],

            best_candidate: selected,
            best_trial_number: failed ? null : 0,
            requested_trials: 1,
            timeout_seconds: 60,
            duration_seconds: 0.4,
            completed_trials: failed ? 0 : 1,
            failed_trials: failed ? 1 : 0,
            skipped_trials: 0,
          },
        ]
      : [],
  }
}


function makeOptimizedWorkspaceRun({
  failed = false,
} = {}) {
  const selection =
    makeWorkspaceSelection({ failed })

  const run =
    makeEvaluatedRunDetails()

  const training =
    run.configuration_snapshot.training

  training.selected_models = ['svm']
  training.selection_metric = 'f1_macro'
  training.cross_validation.n_splits = 5
  training.cross_validation.random_state = 42

  training.optimization = {
    enabled: true,
    n_trials: 1,
    timeout_seconds: 60,
  }

  run.selection_result = selection

  if (failed) {
    return {
      ...run,
      status: 'failed',
      best_model_name: null,
      best_cv_score: null,
      error_message:
        'No candidate completed cross-validation successfully.',
      evaluation_result: null,
      training_metadata: null,
    }
  }

  run.best_model_name =
    selection.best_model_name

  run.best_cv_score =
    selection.ranked_candidates[0].mean_score

  run.training_metadata.best_model_hyperparameters =
    selection.ranked_candidates[0].hyperparameters

  return run
}


async function openWorkspaceRun(user) {
  await user.click(
    await screen.findByRole('button', {
      name: /view results/i,
    }),
  )

  await screen.findByText(
    `Run ID: ${RUN_ID}`,
  )
}


describe('Persisted optimization results integration', () => {
  it('displays optimization results alongside successful training results', async () => {
    const user = userEvent.setup()

    getTrainingRun.mockResolvedValue(
      makeOptimizedWorkspaceRun(),
    )

    renderWorkspace()

    await openWorkspaceRun(user)

    expect(
      screen.getByRole('region', {
        name: 'Model comparison',
      }),
    ).toBeInTheDocument()

    const optimization =
      screen.getByRole('region', {
        name: 'Hyperparameter optimization results',
      })

    expect(
      within(optimization).getByRole('table', {
        name: 'Baseline and selected configuration comparison',
      }),
    ).toBeInTheDocument()

    expect(
      within(optimization).getByRole('table', {
        name: 'Optimization trial history',
      }),
    ).toBeInTheDocument()

    expect(
      within(optimization).getByTestId(
        'workspace-optimization-chart',
      ),
    ).toHaveAttribute(
      'data-model',
      'svm',
    )

    expect(
      within(optimization).getByTestId(
        'workspace-optimization-chart',
      ),
    ).toHaveAttribute(
      'data-metric',
      'f1_macro',
    )

    expect(
      screen.getByRole('heading', {
        name: 'Confusion matrix',
      }),
    ).toBeInTheDocument()
  })

  it('preserves optimization diagnostics for a failed training run', async () => {
    const user = userEvent.setup()

    const run =
      makeOptimizedWorkspaceRun({
        failed: true,
      })

    listTrainingRuns.mockResolvedValue(
      makeHistory([
        makeRun({
          status: 'failed',
          best_model_name: null,
          best_cv_score: null,
          error_message: run.error_message,
        }),
      ]),
    )

    getTrainingRun.mockResolvedValue(run)

    renderWorkspace()

    await openWorkspaceRun(user)

    expect(
      screen.getByText('Training failed', {
        exact: true,
      }),
    ).toBeInTheDocument()

    const optimization =
      screen.getByRole('region', {
        name: 'Hyperparameter optimization results',
      })

    expect(
      within(optimization).getByText(
        /Neither the baseline nor the recorded trials/,
      ),
    ).toBeInTheDocument()

    expect(
      within(optimization).getByText(
        'Search trial evaluation failed.',
        { exact: true },
      ),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Confusion matrix',
      }),
    ).not.toBeInTheDocument()
  })

  it.each([
    'standard',
    'historical',
  ])('does not display optimization results for a %s run', async (strategy) => {
    const user = userEvent.setup()

    const selection =
      makeWorkspaceSelection({
        optimized: false,
      })

    if (strategy === 'historical') {
      delete selection.optimization_results
    }

    const run =
      makeEvaluatedRunDetails({
        selection_result: selection,
        best_cv_score: 0.9,
      })

    if (strategy === 'historical') {
      delete run.configuration_snapshot
        .training.optimization
    }

    getTrainingRun.mockResolvedValue(run)

    renderWorkspace()

    await openWorkspaceRun(user)

    expect(
      screen.getByRole('region', {
        name: 'Model comparison',
      }),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('region', {
        name: 'Hyperparameter optimization results',
      }),
    ).not.toBeInTheDocument()

    expect(
      screen.queryByTestId(
        'workspace-optimization-chart',
      ),
    ).not.toBeInTheDocument()
  })

  it('uses persisted optimization history even when current optimization is disabled', async () => {
    const user = userEvent.setup()

    const experiment =
      makeExperiment()

    experiment.configuration.training.optimization = {
      enabled: false,
      n_trials: 15,
      timeout_seconds: 60,
    }

    getTrainingRun.mockResolvedValue(
      makeOptimizedWorkspaceRun(),
    )

    render(
      <ExperimentTrainingWorkspace
        experiment={experiment}
      />,
    )

    await openWorkspaceRun(user)

    const optimization =
      screen.getByRole('region', {
        name: 'Hyperparameter optimization results',
      })

    expect(
      within(optimization).getByRole('table', {
        name: 'Optimization trial history',
      }),
    ).toBeInTheDocument()

    expect(
      within(optimization).getByTestId(
        'workspace-optimization-chart',
      ),
    ).toHaveAttribute(
      'data-model',
      'svm',
    )

    expect(
      executeTrainingRun,
    ).not.toHaveBeenCalled()
  })
})
