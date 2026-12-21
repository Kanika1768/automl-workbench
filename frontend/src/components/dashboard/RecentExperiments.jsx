
import { Link } from 'react-router-dom'

import {
  FlaskConical,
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
import { StatusBadge } from '../common/StatusBadge'

import { formatDate } from '../../lib/formatters'


export function RecentExperiments({ experiments }) {
  return (
    <Card className="h-full min-w-0">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            Recent experiments
          </CardTitle>

          <Link
            to="/experiments"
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
          Latest experiments and training statuses.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {experiments.length === 0 ? (
          <EmptyState
            title="No experiments yet"
            description="Configure an experiment to compare machine learning algorithms."
            icon={FlaskConical}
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
            {experiments.map((experiment) => (
              <li
                key={experiment.id}
                className="flex items-start gap-3 py-4 first:pt-0 last:pb-0"
              >
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                >
                  <FlaskConical className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    title={experiment.name}
                    className="break-words text-sm font-semibold text-text-primary"
                  >
                    {experiment.name}
                  </p>

                  <p className="break-words text-xs text-text-secondary">
                    {experiment.dataset_name}
                  </p>

                  <p className="text-xs text-text-secondary">
                    {formatDate(experiment.created_at)}
                  </p>

                  <div className="pt-1">
                    <StatusBadge status={experiment.status} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
