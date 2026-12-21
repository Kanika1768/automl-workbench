
import { Link } from 'react-router-dom'

import {
  Database,
  FlaskConical,
  Activity,
  Boxes,
  ArrowRight,
} from 'lucide-react'

import { Card } from '../ui/Card'

import { formatNumber } from '../../lib/formatters'


const statisticsConfig = [
  {
    key: 'total_datasets',
    title: 'Datasets',
    description: 'Uploaded datasets',
    icon: Database,
    path: '/datasets',
    linkLabel: 'View datasets',
  },
  {
    key: 'total_experiments',
    title: 'Experiments',
    description: 'Configured experiments',
    icon: FlaskConical,
    path: '/experiments',
    linkLabel: 'View experiments',
  },
  {
    key: 'total_training_runs',
    title: 'Training runs',
    description: 'Total training executions',
    icon: Activity,
    path: '/experiments',
    linkLabel: 'View training experiments',
  },
  {
    key: 'total_registered_models',
    title: 'Registered models',
    description: 'Available trained models',
    icon: Boxes,
    path: '/models',
    linkLabel: 'View models',
  },
]


function StatisticCard({
  title,
  value,
  description,
  icon: Icon,
  path,
  linkLabel,
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium text-text-secondary">
          {title}
        </h3>

        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      <div className="space-y-1">
        <p className="break-words text-3xl font-bold tabular-nums tracking-tight text-text-primary">
          {formatNumber(value)}
        </p>

        <p className="text-xs leading-relaxed text-text-secondary">
          {description}
        </p>
      </div>

      <div className="mt-auto border-t border-border pt-3">
        <Link
          to={path}
          className="flex items-center justify-between gap-2 rounded text-xs font-semibold text-primary hover:underline"
        >
          {linkLabel}

          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
          />
        </Link>
      </div>
    </Card>
  )
}


export function DashboardStatistics({ statistics }) {
  return (
    <section aria-labelledby="workspace-statistics-heading">
      <h2
        id="workspace-statistics-heading"
        className="sr-only"
      >
        Workspace statistics
      </h2>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statisticsConfig.map((config) => (
          <StatisticCard
            key={config.key}
            title={config.title}
            value={statistics[config.key]}
            description={config.description}
            icon={config.icon}
            path={config.path}
            linkLabel={config.linkLabel}
          />
        ))}
      </div>
    </section>
  )
}
