function getSuccessfulScore(candidate) {
  if (
    candidate?.status !== 'success' ||
    !Number.isFinite(candidate.mean_score) ||
    candidate.mean_score < 0 ||
    candidate.mean_score > 1
  ) {
    return null
  }

  return candidate.mean_score
}


/**
 * Prepare chart data from persisted optimization results.
 *
 * Scores remain normalized to [0, 1].
 * Unsuccessful trials never receive artificial scores.
 */
export function buildOptimizationHistory(history) {
  const baselineScore =
    getSuccessfulScore(history?.baseline)

  let bestObservedScore = baselineScore

  const trials = Array.isArray(history?.trials)
    ? history.trials
    : []

  const points = trials.map((trial) => {
    const trialScore =
      getSuccessfulScore(trial.result)

    if (trialScore !== null) {
      bestObservedScore =
        bestObservedScore === null
          ? trialScore
          : Math.max(
              bestObservedScore,
              trialScore,
            )
    }

    const selected =
      trialScore !== null &&
      history.best_trial_number === trial.trial_number

    return {
      trialNumber: trial.trial_number,
      status: trial.result.status,
      trialScore,
      bestObservedScore,
      selected,
      selectedScore: selected ? trialScore : null,
    }
  })

  return {
    baselineScore,
    points,
    hasSuccessfulTrials: points.some(
      (point) => point.trialScore !== null,
    ),
  }
}
