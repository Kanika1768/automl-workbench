import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
  Tooltip,
} from 'recharts'

import {
  buildOptimizationHistory,
} from '../../../lib/optimizationHistory'

import {
  formatPercentage,
  formatMetricName,
} from '../../../lib/formatters'


// ============================================================
// Chart appearance
// ============================================================

const CHART_COLORS = {
  trial: '#64748B',
  best: '#214E41',
  baseline: '#B45309',
  selected: '#214E41',
  border: '#D8DED2',
  text: '#5F7066',
}


// ============================================================
// Trial tooltip
// ============================================================

function HistoryTooltip({
  active,
  payload,
}) {
  if (!active || !payload?.length) {
    return null
  }

  const point = payload[0].payload

  const statusLabels = {
    success: 'Completed',
    failed: 'Failed',
    skipped: 'Skipped',
  }

  return (
    <div className="max-w-72 space-y-2 rounded-lg border border-border bg-surface p-3 text-sm shadow-lg">
      <p className="font-semibold text-text-primary">
        Trial {point.trialNumber}
      </p>

      <p className="text-text-secondary">
        Status:{' '}
        <span className="font-medium text-text-primary">
          {statusLabels[point.status] ??
            point.status}
        </span>
      </p>

      <p className="text-text-secondary">
        Trial CV score:{' '}
        <span className="font-medium text-text-primary">
          {point.trialScore === null
            ? 'Unavailable'
            : formatPercentage(
                point.trialScore,
              )}
        </span>
      </p>

      <p className="text-text-secondary">
        Best observed CV:{' '}
        <span className="font-medium text-text-primary">
          {point.bestObservedScore === null
            ? 'Unavailable'
            : formatPercentage(
                point.bestObservedScore,
              )}
        </span>
      </p>

      {point.selected && (
        <p className="font-medium text-primary">
          Selected configuration
        </p>
      )}
    </div>
  )
}


// ============================================================
// Chart legend
// ============================================================

function ChartLegend({
  hasBaseline,
  hasSelectedTrial,
}) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-3 text-xs text-text-secondary">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 rounded-full"
          style={{
            backgroundColor: CHART_COLORS.trial,
          }}
        />

        Trial CV score
      </div>

      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-0.5 w-5"
          style={{
            backgroundColor: CHART_COLORS.best,
          }}
        />

        Best observed CV
      </div>

      {hasBaseline && (
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="w-5 border-t-2 border-dashed"
            style={{
              borderColor: CHART_COLORS.baseline,
            }}
          />

          Baseline CV
        </div>
      )}

      {hasSelectedTrial && (
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full border-2 border-primary bg-primary/20"
          />

          Selected trial
        </div>
      )}
    </div>
  )
}


// ============================================================
// Optimization history visualization
// ============================================================

export function OptimizationHistoryChart({
  history,
  selectionMetric,
}) {
  const {
    baselineScore,
    points,
    hasSuccessfulTrials,
  } = buildOptimizationHistory(history)

  const hasBaseline =
    baselineScore !== null

  const hasSelectedTrial =
    points.some((point) => point.selected)

  return (
    <section
      aria-label="Optimization history chart"
      className="min-w-0 space-y-4 rounded-lg border border-border p-4"
    >
      <div className="space-y-1">
        <h4 className="text-sm font-semibold text-text-primary">
          Optimization history
        </h4>

        <p className="text-xs text-text-secondary">
          Recorded trial performance using{' '}
          {formatMetricName(selectionMetric)}
          {' '}as the cross-validation metric.
        </p>
      </div>

      {points.length === 0 ? (
        <p className="rounded-lg bg-background p-4 text-sm text-text-secondary">
          No optimization trials were recorded
          for this algorithm.
        </p>
      ) : !hasSuccessfulTrials && !hasBaseline ? (
        <p className="rounded-lg bg-background p-4 text-sm text-text-secondary">
          No configuration completed
          cross-validation successfully.
          A performance chart is unavailable.
        </p>
      ) : (
        <>
          <ChartLegend
            hasBaseline={hasBaseline}
            hasSelectedTrial={hasSelectedTrial}
          />

          <div className="h-80 w-full min-w-0">
            <ResponsiveContainer
              width="100%"
              height="100%"
            >
              <LineChart
                data={points}
                accessibilityLayer
                margin={{
                  top: 16,
                  right: 16,
                  bottom: 24,
                  left: 0,
                }}
              >
                <CartesianGrid
                  stroke={CHART_COLORS.border}
                  strokeDasharray="3 3"
                  vertical={false}
                />

                <XAxis
                  dataKey="trialNumber"
                  tick={{
                    fill: CHART_COLORS.text,
                    fontSize: 11,
                  }}
                  axisLine={{
                    stroke: CHART_COLORS.border,
                  }}
                  tickLine={false}
                  minTickGap={16}
                  padding={{
                    left: 12,
                    right: 12,
                  }}
                  label={{
                    value: 'Trial number',
                    position: 'insideBottom',
                    offset: -12,
                    fill: CHART_COLORS.text,
                    fontSize: 12,
                  }}
                />

                <YAxis
                  domain={[0, 1]}
                  ticks={[
                    0,
                    0.25,
                    0.5,
                    0.75,
                    1,
                  ]}
                  tickFormatter={(value) =>
                    `${Math.round(value * 100)}%`
                  }
                  tick={{
                    fill: CHART_COLORS.text,
                    fontSize: 11,
                  }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />

                <Tooltip
                  content={<HistoryTooltip />}
                  cursor={{
                    stroke: CHART_COLORS.border,
                    strokeDasharray: '3 3',
                  }}
                />

                {hasBaseline && (
                  <ReferenceLine
                    y={baselineScore}
                    stroke={CHART_COLORS.baseline}
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                  />
                )}

                <Line
                  type="stepAfter"
                  dataKey="bestObservedScore"
                  name="Best observed CV"
                  stroke={CHART_COLORS.best}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{
                    r: 4,
                  }}
                  connectNulls={false}
                  isAnimationActive={false}
                />

                <Line
                  dataKey="trialScore"
                  name="Trial CV score"
                  stroke="none"
                  dot={{
                    r: 4,
                    fill: CHART_COLORS.trial,
                    stroke: '#FFFFFF',
                    strokeWidth: 1,
                  }}
                  activeDot={{
                    r: 5,
                    fill: CHART_COLORS.trial,
                  }}
                  connectNulls={false}
                  isAnimationActive={false}
                />

                {hasSelectedTrial && (
                  <Line
                    dataKey="selectedScore"
                    name="Selected trial"
                    stroke="none"
                    dot={{
                      r: 6,
                      fill: '#FFFFFF',
                      stroke: CHART_COLORS.selected,
                      strokeWidth: 2.5,
                    }}
                    activeDot={{
                      r: 7,
                      fill: '#FFFFFF',
                      stroke: CHART_COLORS.selected,
                      strokeWidth: 2.5,
                    }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>

          {!hasSuccessfulTrials && (
            <p className="text-xs text-text-secondary">
              No search trial completed successfully.
              Only the successful baseline is shown.
            </p>
          )}

          <p className="text-xs leading-relaxed text-text-secondary">
            Best observed CV includes the successful
            baseline and all successful trials recorded
            up to that point. Failed and skipped trials
            have no individual score. The selected
            configuration also accounts for
            cross-validation standard deviation
            when mean scores are tied.
          </p>

          <p className="text-xs leading-relaxed text-text-secondary">
            These are cross-validation scores,
            not held-out test scores. Inspect the
            trial history for exact scores,
            hyperparameters and diagnostics.
          </p>
        </>
      )}
    </section>
  )
}
