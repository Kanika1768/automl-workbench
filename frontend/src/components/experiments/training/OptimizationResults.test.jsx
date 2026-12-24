
import {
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
  OptimizationResults,
} from './OptimizationResults'


vi.mock('./OptimizationHistoryChart', () => ({
  OptimizationHistoryChart: ({
    history,
    selectionMetric,
  }) => (
    <div
      data-testid="optimization-history-chart"
      data-model={history.model_name}
      data-metric={selectionMetric}
      data-trial-count={history.trials.length}
    />
  ),
}))


// ============================================================
// Optimization response fixtures
// ============================================================

function makeCandidate({
  modelName = 'logistic_regression',
  score = 0.8,
  deviation = 0.02,
  status = 'success',
  hyperparameters = {
    C: 1,
    max_iter: 1000,
    class_weight: null,
  },
  errorMessage = null,
  duration = 0.25,
} = {}) {
  const successful = status === 'success'

  return {
    model_name: modelName,
    selection_metric: 'f1_macro',
    status,
    hyperparameters,
    fold_scores: successful
      ? [
          score - deviation,
          score + deviation,
        ]
      : [],
    mean_score: successful ? score : null,
    std_score: successful ? deviation : null,
    duration_seconds: duration,
    error_message: successful
      ? null
      : errorMessage ?? 'Candidate evaluation failed.',
  }
}


function makeTrial(
  trialNumber,
  result,
) {
  return {
    trial_number: trialNumber,
    result,
  }
}


function makeHistory({
  modelName = 'logistic_regression',
  baseline = makeCandidate({ modelName }),
  trials = [
    makeTrial(
      0,
      makeCandidate({
        modelName,
        score: 0.85,
        hyperparameters: {
          C: 2.5,
          max_iter: 1000,
          class_weight: 'balanced',
        },
      }),
    ),
  ],
  bestTrialNumber = 0,
  requestedTrials = 1,
  timeoutSeconds = 60,
  duration = 0.5,
} = {}) {
  const bestCandidate =
    bestTrialNumber === null
      ? baseline
      : trials.find(
          (trial) =>
            trial.trial_number === bestTrialNumber,
        ).result

  return {
    model_name: modelName,
    baseline,
    trials,
    best_candidate: bestCandidate,
    best_trial_number: bestTrialNumber,
    requested_trials: requestedTrials,
    timeout_seconds: timeoutSeconds,
    duration_seconds: duration,

    completed_trials: trials.filter(
      (trial) => trial.result.status === 'success',
    ).length,

    failed_trials: trials.filter(
      (trial) => trial.result.status === 'failed',
    ).length,

    skipped_trials: trials.filter(
      (trial) => trial.result.status === 'skipped',
    ).length,
  }
}


function makeSelection(
  histories = [makeHistory()],
  bestModelName = 'logistic_regression',
) {
  return {
    selection_metric: 'f1_macro',
    best_model_name: bestModelName,
    optimization_results: histories,
  }
}


function renderResults(
  selection = makeSelection(),
) {
  return render(
    <OptimizationResults
      selection={selection}
    />,
  )
}


function getComparison() {
  return screen.getByRole('table', {
    name: 'Baseline and selected configuration comparison',
  })
}


function getHistoryTable() {
  return screen.getByRole('table', {
    name: 'Optimization trial history',
  })
}


function getAlgorithmHistory() {
  return screen.getByRole('region', {
    name: 'Algorithm optimization history',
  })
}


function getSummary() {
  return screen.getByLabelText(
    'Optimization summary',
  )
}


function getStatistic(
  container,
  label,
) {
  const term = within(container).getByText(
    label,
    { exact: true },
  )

  return term.nextElementSibling
}


// ============================================================
// Standard and historical training compatibility
// ============================================================

describe('OptimizationResults compatibility', () => {
  it.each([
    undefined,
    null,
    {},
    {
      selection_metric: 'f1_macro',
    },
    {
      optimization_results: [],
    },
  ])(
    'does not render without recorded optimization history: %j',
    (selection) => {
      const { container } = render(
        <OptimizationResults
          selection={selection}
        />,
      )

      expect(container).toBeEmptyDOMElement()
    },
  )
})


// ============================================================
// Optimization comparison
// ============================================================

describe('OptimizationResults comparison', () => {
  it('displays baseline and selected cross-validation scores', () => {
    renderResults()

    const comparison = within(getComparison())

    expect(
      comparison.getByText('80.00%'),
    ).toBeInTheDocument()

    expect(
      comparison.getByText('85.00%'),
    ).toBeInTheDocument()

    expect(
      comparison.getByText('+5.00 pp'),
    ).toBeInTheDocument()

    expect(
      comparison.getByText('Best candidate'),
    ).toBeInTheDocument()
  })

  it('preserves trial zero as a valid selected trial', () => {
    renderResults()

    expect(
      within(getComparison()).getByText('Trial 0'),
    ).toBeInTheDocument()

    const selectedRow = within(
      getHistoryTable(),
    ).getByRole('row', {
      name: /^Trial 0\s*Selected\b/,
    })

    expect(
      within(selectedRow).getByText('Selected'),
    ).toBeInTheDocument()
  })

  it('retains the baseline when a trial performs worse', () => {
    const history = makeHistory({
      trials: [
        makeTrial(
          0,
          makeCandidate({
            score: 0.75,
          }),
        ),
      ],
      bestTrialNumber: null,
    })

    renderResults(
      makeSelection([history]),
    )

    const comparison = within(getComparison())

    expect(
      comparison.getByText('Baseline retained'),
    ).toBeInTheDocument()

    expect(
      comparison.getByText('0.00 pp'),
    ).toBeInTheDocument()

    const baselineRow = within(
      getHistoryTable(),
    ).getByRole('row', {
      name: /^Baseline\s*Selected\b/,
    })

    expect(
      within(baselineRow).getByText('Selected'),
    ).toBeInTheDocument()
  })

  it('displays zero mean improvement when a trial wins on lower deviation', () => {
    const history = makeHistory({
      baseline: makeCandidate({
        score: 0.8,
        deviation: 0.04,
      }),
      trials: [
        makeTrial(
          0,
          makeCandidate({
            score: 0.8,
            deviation: 0.01,
          }),
        ),
      ],
    })

    renderResults(
      makeSelection([history]),
    )

    const comparison = within(getComparison())

    expect(
      comparison.getByText('0.00 pp'),
    ).toBeInTheDocument()

    expect(
      comparison.getByText('Trial 0'),
    ).toBeInTheDocument()
  })

  it('retains the baseline when mean and deviation are tied', () => {
    const history = makeHistory({
      trials: [
        makeTrial(
          0,
          makeCandidate({
            score: 0.8,
            deviation: 0.02,
          }),
        ),
      ],
      bestTrialNumber: null,
    })

    renderResults(
      makeSelection([history]),
    )

    expect(
      within(getComparison()).getByText(
        'Baseline retained',
      ),
    ).toBeInTheDocument()
  })

  it('does not calculate improvement against an unsuccessful baseline', () => {
    const history = makeHistory({
      baseline: makeCandidate({
        status: 'failed',
      }),
    })

    renderResults(
      makeSelection([history]),
    )

    const row = within(
      getComparison(),
    ).getByRole('row', {
      name: /Logistic Regression/,
    })

    const cells = within(row).getAllByRole('cell')

    expect(cells[0]).toHaveTextContent('—')
    expect(cells[1]).toHaveTextContent('85.00%')
    expect(cells[2]).toHaveTextContent('—')
    expect(cells[3]).toHaveTextContent('Trial 0')
  })

  it('does not declare a successful winner when all configurations fail', () => {
    const history = makeHistory({
      baseline: makeCandidate({
        status: 'failed',
      }),
      trials: [
        makeTrial(
          0,
          makeCandidate({
            status: 'failed',
          }),
        ),
      ],
      bestTrialNumber: null,
    })

    renderResults(
      makeSelection([history], null),
    )

    expect(
      within(getComparison()).getByText(
        'No successful configuration',
      ),
    ).toBeInTheDocument()

    expect(
      within(getComparison()).queryByText(
        'Best candidate',
      ),
    ).not.toBeInTheDocument()

    expect(
      within(getHistoryTable()).queryByText(
        'Selected',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText(
        /Neither the baseline nor the recorded trials/,
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Search statistics and diagnostics
// ============================================================

describe('OptimizationResults search diagnostics', () => {
  it('aggregates requested, recorded and outcome counts across algorithms', () => {
    const first = makeHistory({
      requestedTrials: 5,
      duration: 2,
      trials: [
        makeTrial(
          0,
          makeCandidate({
            score: 0.85,
          }),
        ),
        makeTrial(
          1,
          makeCandidate({
            status: 'failed',
          }),
        ),
        makeTrial(
          2,
          makeCandidate({
            status: 'skipped',
          }),
        ),
      ],
    })

    const second = makeHistory({
      modelName: 'knn',
      requestedTrials: 3,
      duration: 1.5,
      baseline: makeCandidate({
        modelName: 'knn',
        score: 0.75,
      }),
      trials: [
        makeTrial(
          0,
          makeCandidate({
            modelName: 'knn',
            score: 0.8,
          }),
        ),
      ],
    })

    renderResults(
      makeSelection([first, second]),
    )

    const summary = getSummary()

    expect(
      getStatistic(summary, 'Requested trials'),
    ).toHaveTextContent('8')

    expect(
      getStatistic(summary, 'Recorded trials'),
    ).toHaveTextContent('4')

    expect(
      getStatistic(summary, 'Completed trials'),
    ).toHaveTextContent('2')

    expect(
      getStatistic(summary, 'Failed trials'),
    ).toHaveTextContent('1')

    expect(
      getStatistic(summary, 'Skipped trials'),
    ).toHaveTextContent('1')

    expect(
      getStatistic(
        summary,
        'Baseline and search duration',
      ),
    ).toHaveTextContent('3.50 s')
  })

  it('distinguishes unrecorded trials from failed trials', () => {
    renderResults(
      makeSelection([
        makeHistory({
          requestedTrials: 5,
        }),
      ]),
    )

    expect(
      screen.getByText(
        /4 of the requested search trials were not recorded/,
      ),
    ).toBeInTheDocument()

    expect(
      getStatistic(
        getSummary(),
        'Failed trials',
      ),
    ).toHaveTextContent('0')
  })

  it('supports a skipped baseline with no recorded search trials', () => {
    const history = makeHistory({
      baseline: makeCandidate({
        status: 'skipped',
        errorMessage: 'Training row limit exceeded.',
      }),
      trials: [],
      bestTrialNumber: null,
      requestedTrials: 10,
    })

    renderResults(
      makeSelection([history], null),
    )

    expect(
      within(getHistoryTable()).getByText('Skipped'),
    ).toBeInTheDocument()

    expect(
      getStatistic(
        getSummary(),
        'Recorded trials',
      ),
    ).toHaveTextContent('0')

    expect(
      getStatistic(
        getSummary(),
        'Skipped trials',
      ),
    ).toHaveTextContent('0')

    expect(
      screen.getByText(
        /10 of the requested search trials were not recorded/,
      ),
    ).toBeInTheDocument()
  })

  it('exposes individual failed and skipped trial diagnostics', async () => {
    const user = userEvent.setup()

    const history = makeHistory({
      requestedTrials: 3,
      trials: [
        makeTrial(
          0,
          makeCandidate({
            score: 0.85,
          }),
        ),
        makeTrial(
          1,
          makeCandidate({
            status: 'failed',
            errorMessage: 'Cross-validation failed.',
          }),
        ),
        makeTrial(
          2,
          makeCandidate({
            status: 'skipped',
            errorMessage: 'Resource limit exceeded.',
          }),
        ),
      ],
    })

    renderResults(
      makeSelection([history]),
    )

    const table = within(getHistoryTable())

    const failedRow = table.getByRole('row', {
      name: /Trial 1/,
    })

    const skippedRow = table.getByRole('row', {
      name: /Trial 2/,
    })

    expect(
      within(failedRow).getByText('Failed'),
    ).toBeInTheDocument()

    expect(
      within(skippedRow).getByText('Skipped'),
    ).toBeInTheDocument()

    await user.click(
      within(failedRow).getByText('View details'),
    )

    expect(
      within(failedRow).getByText(
        'Cross-validation failed.',
      ),
    ).toBeVisible()

    await user.click(
      within(skippedRow).getByText('View details'),
    )

    expect(
      within(skippedRow).getByText(
        'Resource limit exceeded.',
      ),
    ).toBeVisible()
  })
})


// ============================================================
// Algorithm selection and recorded parameters
// ============================================================

describe('OptimizationResults algorithm history', () => {
  it('initially displays the overall winning algorithm', () => {
    const histories = [
      makeHistory(),
      makeHistory({
        modelName: 'knn',
        baseline: makeCandidate({
          modelName: 'knn',
          score: 0.82,
          hyperparameters: {
            n_neighbors: 5,
          },
        }),
        trials: [
          makeTrial(
            0,
            makeCandidate({
              modelName: 'knn',
              score: 0.9,
              hyperparameters: {
                n_neighbors: 7,
              },
            }),
          ),
        ],
      }),
    ]

    renderResults(
      makeSelection(histories, 'knn'),
    )

    expect(
      screen.getByRole('combobox', {
        name: 'Algorithm',
      }),
    ).toHaveValue('knn')
  })

  it('updates trial history when the selected algorithm changes', async () => {
    const user = userEvent.setup()

    const histories = [
      makeHistory(),
      makeHistory({
        modelName: 'knn',
        baseline: makeCandidate({
          modelName: 'knn',
          score: 0.7,
          hyperparameters: {
            n_neighbors: 5,
          },
        }),
        trials: [
          makeTrial(
            0,
            makeCandidate({
              modelName: 'knn',
              score: 0.75,
              hyperparameters: {
                n_neighbors: 7,
              },
            }),
          ),
          makeTrial(
            1,
            makeCandidate({
              modelName: 'knn',
              score: 0.78,
              hyperparameters: {
                n_neighbors: 9,
              },
            }),
          ),
        ],
        bestTrialNumber: 1,
        requestedTrials: 2,
      }),
    ]

    renderResults(
      makeSelection(histories),
    )

    expect(
      within(getHistoryTable()).queryByText(
        'Trial 1',
        { exact: true },
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByTestId('optimization-history-chart'),
    ).toHaveAttribute(
      'data-model',
      'logistic_regression',
    )

    expect(
      screen.getByTestId('optimization-history-chart'),
    ).toHaveAttribute(
      'data-metric',
      'f1_macro',
    )

    expect(
      screen.getByTestId('optimization-history-chart'),
    ).toHaveAttribute(
      'data-trial-count',
      '1',
    )

    await user.selectOptions(
      screen.getByRole('combobox', {
        name: 'Algorithm',
      }),
      'knn',
    )

    expect(
      screen.getByTestId('optimization-history-chart'),
    ).toHaveAttribute(
      'data-model',
      'knn',
    )

    expect(
      screen.getByTestId('optimization-history-chart'),
    ).toHaveAttribute(
      'data-trial-count',
      '2',
    )

    const selectedRow = within(
      getHistoryTable(),
    ).getByRole('row', {
      name: /^Trial 1\s*Selected\b/,
    })

    expect(
      within(selectedRow).getByText('78.00%'),
    ).toBeInTheDocument()

    const heading = within(
      getAlgorithmHistory(),
    ).getByRole('heading', {
      name: 'Selected configuration',
    })

    const configuration = within(
      heading.parentElement,
    )

    expect(
      configuration.getByText('n_neighbors'),
    ).toBeInTheDocument()

    expect(
      configuration.getByText('9'),
    ).toBeInTheDocument()
  })

  it('displays the actual selected hyperparameters', () => {
    renderResults()

    const history = getAlgorithmHistory()

    const heading = within(history).getByRole(
      'heading',
      {
        name: 'Selected configuration',
      },
    )

    const configuration = within(
      heading.parentElement,
    )

    expect(
      configuration.getByText('C'),
    ).toBeInTheDocument()

    expect(
      configuration.getByText('2.5'),
    ).toBeInTheDocument()

    expect(
      configuration.getByText('balanced'),
    ).toBeInTheDocument()

    expect(
      configuration.getByText('1000'),
    ).toBeInTheDocument()
  })

  it('exposes the recorded baseline parameters and individual fold scores', async () => {
    const user = userEvent.setup()

    renderResults()

    const baselineRow = within(
      getHistoryTable(),
    ).getByRole('row', {
      name: /Baseline/,
    })

    await user.click(
      within(baselineRow).getByText(
        'View details',
      ),
    )

    const baseline = within(baselineRow)

    expect(
      baseline.getByText('Individual fold scores'),
    ).toBeVisible()

    expect(
      baseline.getByText('78.00%'),
    ).toBeVisible()

    expect(
      baseline.getByText('82.00%'),
    ).toBeVisible()

    expect(
      baseline.getByText('None'),
    ).toBeVisible()
  })
})
