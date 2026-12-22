
import {
  Database,
  Columns3,
  CircleAlert,
  Copy,
} from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  formatNumber,
  formatFileSize,
} from '../../lib/formatters'

import {
  formatAnalysisPercentage,
} from '../../lib/analysisFormatters'


function OverviewMetric({
  label,
  value,
  description,
  icon: Icon,
}) {
  return (
    <Card className="min-w-0">
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-text-secondary">
            {label}
          </p>

          <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
            <Icon
              size={19}
              aria-hidden="true"
            />
          </div>
        </div>

        <p className="mt-3 break-words text-3xl font-semibold tracking-tight text-text-primary">
          {value}
        </p>

        <p className="mt-2 text-xs leading-relaxed text-text-secondary">
          {description}
        </p>
      </CardContent>
    </Card>
  )
}


function FeatureComposition({ overview }) {
  const features = [
    {
      label: 'Numerical',
      count: overview.numerical_columns,
      color: '#214E41',
    },
    {
      label: 'Categorical',
      count: overview.categorical_columns,
      color: '#B9CE8A',
    },
    {
      label: 'Boolean',
      count: overview.boolean_columns,
      color: '#779780',
    },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle>Feature composition</CardTitle>

        <CardDescription>
          Distribution of inferred column types.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div
          className="flex h-7 overflow-hidden rounded-lg bg-background"
          aria-hidden="true"
        >
          {features
            .filter((feature) => feature.count > 0)
            .map((feature) => (
              <div
                key={feature.label}
                style={{
                  width: `${
                    (feature.count /
                      overview.column_count) *
                    100
                  }%`,
                  backgroundColor: feature.color,
                }}
              />
            ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {features.map((feature) => (
            <div
              key={feature.label}
              className="rounded-lg border border-border p-3"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-sm"
                  style={{
                    backgroundColor: feature.color,
                  }}
                  aria-hidden="true"
                />

                <span className="text-sm text-text-secondary">
                  {feature.label}
                </span>
              </div>

              <p className="mt-2 text-xl font-semibold text-text-primary">
                {formatNumber(feature.count)}
              </p>

              <p className="mt-1 text-xs text-text-secondary">
                {formatAnalysisPercentage(
                  (feature.count /
                    overview.column_count) *
                    100,
                )}
              </p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}


export function AnalysisOverview({ overview }) {
  return (
    <section
      aria-label="Dataset overview"
      className="space-y-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <OverviewMetric
          label="Total rows"
          value={formatNumber(overview.row_count)}
          description="Observations in the dataset"
          icon={Database}
        />

        <OverviewMetric
          label="Total columns"
          value={formatNumber(overview.column_count)}
          description="Available dataset variables"
          icon={Columns3}
        />

        <OverviewMetric
          label="Missing cells"
          value={formatNumber(overview.missing_values)}
          description={`${formatAnalysisPercentage(
            overview.missing_percentage,
          )} of all cells`}
          icon={CircleAlert}
        />

        <OverviewMetric
          label="Duplicate rows"
          value={formatNumber(overview.duplicate_rows)}
          description={`${formatAnalysisPercentage(
            overview.duplicate_percentage,
          )} of all rows`}
          icon={Copy}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <FeatureComposition overview={overview} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Dataset footprint</CardTitle>

            <CardDescription>
              Dataset size in memory.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <dl className="space-y-5">
              <div>
                <dt className="text-sm text-text-secondary">
                  Total cells
                </dt>

                <dd className="mt-1 text-2xl font-semibold text-text-primary">
                  {formatNumber(overview.total_cells)}
                </dd>
              </div>

              <div className="border-t border-border pt-4">
                <dt className="text-sm text-text-secondary">
                  Memory usage
                </dt>

                <dd className="mt-1 text-2xl font-semibold text-text-primary">
                  {formatFileSize(
                    overview.memory_usage_bytes,
                  )}
                </dd>
              </div>
            </dl>

            <p className="mt-4 text-xs leading-relaxed text-text-secondary">
              DataFrame memory usage may differ from
              the original CSV file size.
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
