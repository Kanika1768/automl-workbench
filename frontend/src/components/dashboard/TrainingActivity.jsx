
import { Activity } from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  formatNumber,
  formatPercentage,
} from '../../lib/formatters'


const statusConfig = [
  {
    key: 'succeeded',
    label: 'Succeeded',
    color: 'var(--color-primary)',
  },
  {
    key: 'running',
    label: 'Running',
    color: 'var(--color-info)',
  },
  {
    key: 'pending',
    label: 'Pending',
    color: '#D97706',
  },
  {
    key: 'failed',
    label: 'Failed',
    color: 'var(--color-danger)',
  },
]


function buildDonutGradient(segments, total) {
  if (total === 0) {
    return 'var(--color-border)'
  }
  const activeSegments = segments.filter(
    (segment) => segment.count > 0,
  )

  if (activeSegments.length === 1) {
    return activeSegments[0].color
  }

  let position = 0

  const stops = []

  for (const segment of segments) {
    if (segment.count === 0) {
      continue
    }

    const start = position

    position += (segment.count / total) * 100

    stops.push(
      `${segment.color} ${start}% ${Math.min(position, 100)}%`,
    )
  }

  return `conic-gradient(${stops.join(', ')})`
}


export function TrainingActivity({ counts }) {
  const segments = statusConfig.map((config) => ({
    ...config,
    count: counts[config.key],
  }))

  const total = segments.reduce(
    (sum, segment) => sum + segment.count,
    0,
  )

  const gradient = buildDonutGradient(
    segments,
    total,
  )

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            Training activity
          </CardTitle>

          <Activity
            aria-hidden="true"
            className="h-5 w-5 text-text-secondary"
          />
        </div>

        <CardDescription>
          Distribution of training run statuses.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="flex flex-col items-center gap-6 sm:flex-row xl:flex-col 2xl:flex-row">
          <div
            aria-hidden="true"
            className="relative flex h-40 w-40 shrink-0 items-center justify-center rounded-full"
            style={{
              background: gradient,
            }}
          >
            <div className="flex h-31 w-31 flex-col items-center justify-center rounded-full bg-surface">
              <span className="text-3xl font-bold tabular-nums text-text-primary">
                {formatNumber(total)}
              </span>

              <span className="text-xs text-text-secondary">
                Total runs
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 flex-1 space-y-4">
            <p className="sr-only">
              Total training runs: {formatNumber(total)}
            </p>

            {segments.map((segment) => (
              <div
                key={segment.key}
                className="flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: segment.color,
                    }}
                  />

                  <span className="text-sm text-text-secondary">
                    {segment.label}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold tabular-nums text-text-primary">
                    {formatNumber(segment.count)}
                  </span>

                  <span className="min-w-16 text-right text-xs tabular-nums text-text-secondary">
                    {total > 0
                      ? formatPercentage(
                          segment.count / total,
                        )
                      : '0.00%'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {total === 0 && (
          <p className="mt-5 rounded-lg bg-background p-3 text-center text-xs leading-relaxed text-text-secondary">
            No training runs yet. Run an experiment to
            start tracking training activity.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
