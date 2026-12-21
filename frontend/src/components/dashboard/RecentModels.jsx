
import { Link } from 'react-router-dom'

import {
  Boxes,
  ArrowRight,
} from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { EmptyState } from '../common/EmptyState'

import {
  formatDate,
  formatNumber,
  formatModelName,
  formatMetricName,
  formatPercentage,
} from '../../lib/formatters'


export function RecentModels({ models }) {
  return (
    <Card className="h-full min-w-0">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            Recently registered models
          </CardTitle>

          <Link
            to="/models"
            className="inline-flex shrink-0 items-center gap-1 rounded text-xs font-semibold text-primary hover:underline"
          >
            View all
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4"
            />
          </Link>
        </div>

        <CardDescription>
          Latest trained and registered pipelines.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {models.length === 0 ? (
          <EmptyState
            title="No registered models yet"
            description="Complete a successful training run to register your first model."
            icon={Boxes}
            action={
              <Link
                to="/experiments"
                className="rounded text-sm font-semibold text-primary hover:underline"
              >
                Open experiments
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {models.map((model) => (
              <li
                key={model.id}
                className="flex items-start gap-3 py-4 first:pt-0 last:pb-0"
              >
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                >
                  <Boxes className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="break-words text-sm font-semibold text-text-primary">
                    {formatModelName(model.model_name)}
                  </p>

                  <p className="break-words text-xs text-text-secondary">
                    {model.experiment_name}
                  </p>

                  <p className="text-xs text-text-secondary">
                    Version {formatNumber(model.version)}
                    {' · '}
                    {formatMetricName(model.selection_metric)}
                  </p>

                  <p className="text-xs text-text-secondary">
                    {formatDate(model.created_at)}
                  </p>
                </div>

                <div className="shrink-0 space-y-1 text-right">
                  <p className="font-semibold tabular-nums text-primary">
                    {formatPercentage(model.best_cv_score)}
                  </p>

                  <p className="text-xs text-text-secondary">
                    CV score
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
