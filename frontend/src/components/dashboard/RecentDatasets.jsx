
import { Link } from 'react-router-dom'

import {
  FileSpreadsheet,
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
  formatNumber,
  formatDate,
  formatFileSize,
} from '../../lib/formatters'


export function RecentDatasets({ datasets }) {
  return (
    <Card className="h-full min-w-0">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle>
            Recent datasets
          </CardTitle>

          <Link
            to="/datasets"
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
          Your latest uploaded datasets.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {datasets.length === 0 ? (
          <EmptyState
            title="No datasets yet"
            description="Upload a CSV dataset to begin your machine learning workflow."
            icon={FileSpreadsheet}
            action={
              <Link
                to="/datasets"
                className="rounded text-sm font-semibold text-primary hover:underline"
              >
                Open datasets
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {datasets.map((dataset) => (
              <li
                key={dataset.id}
                className="flex items-start gap-3 py-4 first:pt-0 last:pb-0"
              >
                <div
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
                >
                  <FileSpreadsheet className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    title={dataset.name}
                    className="break-words text-sm font-semibold text-text-primary"
                  >
                    {dataset.name}
                  </p>

                  <p className="text-xs text-text-secondary">
                    {formatNumber(dataset.row_count)} rows
                    {' · '}
                    {formatNumber(dataset.column_count)} columns
                  </p>

                  <p className="text-xs text-text-secondary">
                    {formatDate(dataset.created_at)}
                  </p>
                </div>

                <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                  {formatFileSize(dataset.file_size_bytes)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
