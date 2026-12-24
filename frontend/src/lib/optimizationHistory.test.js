import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  buildOptimizationHistory,
} from './optimizationHistory'


function makeCandidate(
  meanScore,
  status = 'success',
) {
  return {
    status,
    mean_score: meanScore,
  }
}


function makeTrial(
  trialNumber,
  meanScore,
  status = 'success',
) {
  return {
    trial_number: trialNumber,
    result: makeCandidate(
      meanScore,
      status,
    ),
  }
}


describe('buildOptimizationHistory', () => {
  it('includes the baseline in the cumulative best score', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(0.8),
      best_trial_number: 4,
      trials: [
        makeTrial(0, 0.78),
        makeTrial(1, 0.85),
        makeTrial(2, null, 'failed'),
        makeTrial(3, 0.82),
        makeTrial(4, 0.88),
      ],
    })

    expect(result.baselineScore).toBe(0.8)

    expect(
      result.points.map(
        (point) => point.trialScore,
      ),
    ).toEqual([
      0.78,
      0.85,
      null,
      0.82,
      0.88,
    ])

    expect(
      result.points.map(
        (point) => point.bestObservedScore,
      ),
    ).toEqual([
      0.8,
      0.85,
      0.85,
      0.85,
      0.88,
    ])

    expect(result.hasSuccessfulTrials)
      .toBe(true)
  })

  it('preserves trial zero as the selected trial', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(0.8),
      best_trial_number: 0,
      trials: [
        makeTrial(0, 0.9),
        makeTrial(1, 0.85),
      ],
    })

    expect(result.points[0]).toMatchObject({
      trialNumber: 0,
      selected: true,
      selectedScore: 0.9,
    })

    expect(result.points[1]).toMatchObject({
      selected: false,
      selectedScore: null,
    })
  })

  it('does not select a trial when the baseline is retained', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(0.9),
      best_trial_number: null,
      trials: [
        makeTrial(0, 0.8),
        makeTrial(1, 0.85),
      ],
    })

    expect(
      result.points.map(
        (point) => point.selectedScore,
      ),
    ).toEqual([null, null])

    expect(
      result.points.map(
        (point) => point.bestObservedScore,
      ),
    ).toEqual([0.9, 0.9])
  })

  it('preserves the selected trial when mean scores are tied', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(0.8),
      best_trial_number: 1,
      trials: [
        makeTrial(0, 0.85),
        makeTrial(1, 0.85),
      ],
    })

    expect(
      result.points.map(
        (point) => point.bestObservedScore,
      ),
    ).toEqual([0.85, 0.85])

    expect(
      result.points.map(
        (point) => point.selected,
      ),
    ).toEqual([false, true])
  })

  it('starts the cumulative best score at the first successful trial when the baseline fails', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(null, 'failed'),
      best_trial_number: 2,
      trials: [
        makeTrial(0, null, 'failed'),
        makeTrial(1, null, 'skipped'),
        makeTrial(2, 0.85),
        makeTrial(3, 0.8),
      ],
    })

    expect(result.baselineScore).toBeNull()

    expect(
      result.points.map(
        (point) => point.bestObservedScore,
      ),
    ).toEqual([
      null,
      null,
      0.85,
      0.85,
    ])
  })

  it('does not assign scores to unsuccessful trials', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(null, 'failed'),
      best_trial_number: null,
      trials: [
        makeTrial(0, null, 'failed'),
        makeTrial(1, null, 'skipped'),
      ],
    })

    expect(result.hasSuccessfulTrials)
      .toBe(false)

    expect(result.points).toEqual([
      {
        trialNumber: 0,
        status: 'failed',
        trialScore: null,
        bestObservedScore: null,
        selected: false,
        selectedScore: null,
      },
      {
        trialNumber: 1,
        status: 'skipped',
        trialScore: null,
        bestObservedScore: null,
        selected: false,
        selectedScore: null,
      },
    ])
  })

  it('preserves a legitimate zero score', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(null, 'failed'),
      best_trial_number: 0,
      trials: [
        makeTrial(0, 0),
      ],
    })

    expect(result.hasSuccessfulTrials)
      .toBe(true)

    expect(result.points[0]).toMatchObject({
      trialScore: 0,
      bestObservedScore: 0,
      selected: true,
      selectedScore: 0,
    })
  })

  it('does not fabricate trials for a partial search', () => {
    const result = buildOptimizationHistory({
      baseline: makeCandidate(0.8),
      requested_trials: 30,
      best_trial_number: 1,
      trials: [
        makeTrial(0, 0.81),
        makeTrial(1, 0.83),
      ],
    })

    expect(result.points).toHaveLength(2)

    expect(
      result.points.map(
        (point) => point.trialNumber,
      ),
    ).toEqual([0, 1])
  })

  it('supports a successful baseline without recorded trials', () => {
    expect(
      buildOptimizationHistory({
        baseline: makeCandidate(0.8),
        best_trial_number: null,
        trials: [],
      }),
    ).toEqual({
      baselineScore: 0.8,
      points: [],
      hasSuccessfulTrials: false,
    })
  })

  it('supports missing optimization history', () => {
    expect(
      buildOptimizationHistory(undefined),
    ).toEqual({
      baselineScore: null,
      points: [],
      hasSuccessfulTrials: false,
    })
  })

  it('does not mutate persisted optimization results', () => {
    const baseline = Object.freeze(
      makeCandidate(0.8),
    )

    const trial = Object.freeze({
      trial_number: 0,
      result: Object.freeze(
        makeCandidate(0.85),
      ),
    })

    const history = Object.freeze({
      baseline,
      best_trial_number: 0,
      trials: Object.freeze([trial]),
    })

    const result =
      buildOptimizationHistory(history)

    expect(result.points[0]).toMatchObject({
      trialScore: 0.85,
      selected: true,
    })

    expect(history.baseline.mean_score)
      .toBe(0.8)

    expect(history.trials[0].result.mean_score)
      .toBe(0.85)
  })
})
