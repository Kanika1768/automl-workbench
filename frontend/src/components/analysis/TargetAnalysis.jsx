
import { useState } from 'react'

import {
  Target,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { Button } from '../ui/Button'
import { Select } from '../ui/Select'
import { Badge } from '../ui/Badge'
import { Alert } from '../ui/Alert'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '../ui/Table'

import { EmptyState } from '../common/EmptyState'
import { LoadingState } from '../common/LoadingState'
import { ErrorState } from '../common/ErrorState'

import {
  useTargetAnalysis,
} from '../../hooks/useTargetAnalysis'

import {
  formatNumber,
} from '../../lib/formatters'

import {
  formatAnalysisPercentage,
  formatImbalanceRatio,
  formatFeatureType,
} from '../../lib/analysisFormatters'


function displayClassLabel(label) {
  return label === ''
    ? '(Empty string)'
    : label
}


function prepareClassDistribution(analysis) {
  const distribution =
    analysis.class_distribution.map(
      (item, index) => ({
        id: `class-${index}`,
        label: displayClassLabel(item.label),
        count: item.count,
        percentage: item.percentage,
        isOther: false,
      }),
    )

  if (analysis.distribution_truncated) {
    distribution.push({
      id: 'remaining-classes',
      label: 'Remaining classes (combined)',
      count: analysis.other_sample_count,
      percentage:
        analysis.valid_count > 0
          ? (
              analysis.other_sample_count /
              analysis.valid_count
            ) * 100
          : 0,
      isOther: true,
    })
  }

  return distribution
}


function TargetSuitability({ analysis }) {
  const suitable =
    analysis.is_classification_candidate

  const Icon = suitable
    ? CheckCircle2
    : AlertTriangle

  return (
    <section
      aria-label="Classification suitability"
      className={
        suitable
          ? 'rounded-lg border border-success/20 bg-success-soft p-4'
          : 'rounded-lg border border-danger/20 bg-danger-soft p-4'
      }
    >
      <div className="flex items-start gap-3">
        <Icon
          aria-hidden="true"
          className={
            suitable
              ? 'mt-0.5 h-6 w-6 shrink-0 text-success'
              : 'mt-0.5 h-6 w-6 shrink-0 text-danger'
          }
        />

        <div className="min-w-0">
          <h3
            className={
              suitable
                ? 'font-semibold text-success'
                : 'font-semibold text-danger'
            }
          >
            {suitable
              ? 'Suitable for classification'
              : 'Not suitable for classification'}
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-text-primary">
            {suitable
              ? 'No target-level training blockers were detected.'
              : 'Resolve the reported training blockers before using this target.'}
          </p>

          {suitable && (
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              Final training eligibility also depends
              on feature selection, train-test split
              and cross-validation configuration.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}


function TargetSummary({ analysis }) {
  const metrics = [
    {
      label: 'Number of classes',
      value: formatNumber(
        analysis.class_count,
      ),
    },
    {
      label: 'Valid observations',
      value: formatNumber(
        analysis.valid_count,
      ),
    },
    {
      label: 'Missing observations',
      value: formatNumber(
        analysis.missing_count,
      ),
      description: formatAnalysisPercentage(
        analysis.missing_percentage,
      ),
    },
    {
      label: 'Non-finite observations',
      value: formatNumber(
        analysis.non_finite_count,
      ),
    },
    {
      label: 'Majority class count',
      value: formatNumber(
        analysis.majority_class_count,
      ),
    },
    {
      label: 'Minority class count',
      value: formatNumber(
        analysis.minority_class_count,
      ),
    },
    {
      label: 'Imbalance ratio',
      value: formatImbalanceRatio(
        analysis.imbalance_ratio,
      ),
      description:
        'Majority to minority class',
    },
    {
      label: 'Majority-class baseline',
      value:
        analysis.valid_count > 0
          ? formatAnalysisPercentage(
              analysis.majority_baseline_accuracy,
            )
          : 'N/A',
      description:
        'Always predicting the majority class',
    },
  ]

  return (
    <dl
      aria-label="Target statistics"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {metrics.map((metric) => (
        <div
          key={metric.label}
          className="min-w-0 rounded-lg border border-border p-4"
        >
          <dt className="text-xs text-text-secondary">
            {metric.label}
          </dt>

          <dd className="mt-2 break-words text-xl font-semibold tabular-nums text-text-primary">
            {metric.value}
          </dd>

          {metric.description && (
            <dd className="mt-1 text-xs leading-relaxed text-text-secondary">
              {metric.description}
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}


function ClassDistributionTooltip({
  active,
  payload,
}) {
  if (!active || !payload?.length) {
    return null
  }

  const item = payload[0].payload

  return (
    <div className="max-w-72 rounded-lg border border-border bg-surface p-3 text-sm shadow-lg">
      <p className="break-all font-semibold text-text-primary">
        {item.label}
      </p>

      <p className="mt-2 text-text-secondary">
        Observations:{' '}

        <span className="font-medium text-text-primary">
          {formatNumber(item.count)}
        </span>
      </p>

      <p className="mt-1 text-text-secondary">
        Percentage:{' '}

        <span className="font-medium text-text-primary">
          {formatAnalysisPercentage(
            item.percentage,
          )}
        </span>
      </p>
    </div>
  )
}


function ClassDistributionChart({
  distribution,
}) {
  const chartHeight = Math.max(
    240,
    distribution.length * 34 + 60,
  )

  const labels = new Map(
    distribution.map((item) => [
      item.id,
      item.label,
    ]),
  )

  function formatClassTick(id) {
    const label = labels.get(id) ?? id

    return label.length > 20
      ? `${label.slice(0, 19)}…`
      : label
  }

  return (
    <div className="max-h-[32rem] overflow-y-auto">
      <div
        className="w-full min-w-0"
        style={{ height: chartHeight }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <BarChart
            data={distribution}
            layout="vertical"
            accessibilityLayer
            margin={{
              top: 10,
              right: 16,
              bottom: 20,
              left: 0,
            }}
          >
            <CartesianGrid
              stroke="#D8DED2"
              strokeDasharray="3 3"
              horizontal={false}
            />

            <XAxis
              type="number"
              domain={[0, 'auto']}
              allowDecimals={false}
              tick={{
                fill: '#5F7066',
                fontSize: 11,
              }}
              axisLine={false}
              tickLine={false}
              label={{
                value: 'Observation count',
                position: 'insideBottom',
                offset: -12,
                fill: '#5F7066',
                fontSize: 12,
              }}
            />

            <YAxis
              type="category"
              dataKey="id"
              width={125}
              interval={0}
              tickFormatter={formatClassTick}
              tick={{
                fill: '#5F7066',
                fontSize: 11,
              }}
              axisLine={false}
              tickLine={false}
            />

            <Tooltip
              content={
                <ClassDistributionTooltip />
              }
              cursor={{
                fill: '#214E410D',
              }}
            />

            <Bar
              dataKey="count"
              name="Observation count"
              radius={[0, 4, 4, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            >
              {distribution.map((item) => (
                <Cell
                  key={item.id}
                  fill={
                    item.isOther
                      ? '#779780'
                      : '#214E41'
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}


function ClassDistributionTable({
  distribution,
}) {
  return (
    <Table
      caption="Target class frequency distribution"
      containerClassName="max-h-80 overflow-auto"
    >
      <TableHeader className="sticky top-0 z-10">
        <TableRow>
          <TableHead>Class label</TableHead>
          <TableHead>Count</TableHead>
          <TableHead>Percentage</TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        {distribution.map((item) => (
          <TableRow key={item.id}>
            <TableHead
              scope="row"
              className="text-text-primary"
            >
              <div
                className="max-w-64 truncate font-medium"
                title={item.label}
              >
                {item.label}
              </div>

              {item.isOther && (
                <Badge
                  variant="neutral"
                  className="mt-1"
                >
                  Aggregated
                </Badge>
              )}
            </TableHead>

            <TableCell className="tabular-nums">
              {formatNumber(item.count)}
            </TableCell>

            <TableCell className="tabular-nums">
              {formatAnalysisPercentage(
                item.percentage,
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}


function TargetFindings({ analysis }) {
  return (
    <section
      aria-label="Target analysis findings"
      className="space-y-4"
    >
      <div>
        <h3 className="font-semibold text-text-primary">
          Training readiness
        </h3>

        <p className="mt-1 text-sm text-text-secondary">
          Validation findings reported by the
          classification analysis engine.
        </p>
      </div>

      {analysis.blockers.length > 0 && (
        <Alert
          variant="danger"
          title={`Training blockers (${analysis.blockers.length})`}
        >
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {analysis.blockers.map(
              (blocker, index) => (
                <li key={`blocker-${index}`}>
                  {blocker}
                </li>
              ),
            )}
          </ul>
        </Alert>
      )}

      {analysis.warnings.length > 0 && (
        <Alert
          variant="warning"
          title={`Warnings (${analysis.warnings.length})`}
        >
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {analysis.warnings.map(
              (warning, index) => (
                <li key={`warning-${index}`}>
                  {warning}
                </li>
              ),
            )}
          </ul>
        </Alert>
      )}

      {analysis.blockers.length === 0 &&
        analysis.warnings.length === 0 && (
          <Alert
            variant="success"
            title="No target issues detected"
          >
            The analysis engine reported no
            target-level warnings or training
            blockers.
          </Alert>
        )}

      {analysis.is_imbalanced && (
        <Alert
          variant="info"
          title="Evaluating imbalanced classes"
        >
          Accuracy alone may be misleading.
          Consider Macro F1, balanced accuracy
          and per-class recall when comparing
          classification models.
        </Alert>
      )}
    </section>
  )
}


function TargetResults({ analysis }) {
  const distribution =
    prepareClassDistribution(analysis)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="primary">
          {formatFeatureType(
            analysis.feature_type,
          )}
        </Badge>

        <Badge variant="outline">
          {analysis.dtype}
        </Badge>

        {analysis.class_count >= 2 && (
          <Badge
            variant={
              analysis.is_imbalanced
                ? 'warning'
                : 'success'
            }
          >
            {analysis.is_imbalanced
              ? 'Imbalanced classes'
              : 'No imbalance flagged'}
          </Badge>
        )}
      </div>

      <TargetSuitability
        analysis={analysis}
      />

      <TargetSummary
        analysis={analysis}
      />

      <section
        aria-label="Target class distribution"
        className="space-y-4"
      >
        <div>
          <h3 className="font-semibold text-text-primary">
            Class distribution
          </h3>

          <p className="mt-1 text-sm text-text-secondary">
            Frequency of observed target labels
            among valid target observations.
          </p>
        </div>

        {distribution.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No valid target observations"
            description="A class distribution cannot be generated without valid target labels."
          />
        ) : (
          <>
            <ClassDistributionChart
              distribution={distribution}
            />

            <ClassDistributionTable
              distribution={distribution}
            />

            {analysis.distribution_truncated && (
              <Alert
                variant="info"
                title="Truncated class distribution"
              >
                Showing the{' '}

                {formatNumber(
                  analysis.class_distribution.length,
                )}{' '}

                most frequent classes. The remaining{' '}

                {formatNumber(
                  analysis.other_class_count,
                )}{' '}

                classes are represented by a
                combined group containing{' '}

                {formatNumber(
                  analysis.other_sample_count,
                )}{' '}

                observations.
              </Alert>
            )}

            <p className="text-xs leading-relaxed text-text-secondary">
              Class percentages exclude missing
              and non-finite target observations.
              Rounded percentages may not add
              up to exactly 100%.
            </p>
          </>
        )}
      </section>

      {analysis.valid_count > 0 && (
        <section className="rounded-lg border border-border bg-background p-4">
          <h3 className="text-sm font-semibold text-text-primary">
            Understanding the baseline
          </h3>

          <p className="mt-2 text-sm leading-relaxed text-text-secondary">
            A classifier that always predicts the
            most frequent target class would achieve{' '}

            <span className="font-semibold text-text-primary">
              {formatAnalysisPercentage(
                analysis.majority_baseline_accuracy,
              )}
            </span>{' '}

            accuracy on these valid target
            observations. This is a descriptive
            baseline, not a measured holdout
            performance score.
          </p>
        </section>
      )}

      <TargetFindings
        analysis={analysis}
      />
    </div>
  )
}


export function TargetAnalysis({
  datasetId,
  columns,
}) {
  const [
    selectedColumn,
    setSelectedColumn,
  ] = useState('')

  const [
    submittedTarget,
    setSubmittedTarget,
  ] = useState('')

  const effectiveSelectedColumn =
    columns.some(
      (column) =>
        column.name === selectedColumn,
    )
      ? selectedColumn
      : ''

  const activeTarget =
    effectiveSelectedColumn === submittedTarget
      ? submittedTarget
      : ''

  const {
    analysis,
    error,
    reload,
    isIdle,
    isLoading,
    isSuccess,
    isError,
  } = useTargetAnalysis(
    datasetId,
    activeTarget,
  )

 function handleTargetChange(event) {
  setSelectedColumn(
    event.target.value,
  )

  setSubmittedTarget('')

  reload()
}

  function handleAnalyze(event) {
    event.preventDefault()

    if (!effectiveSelectedColumn) {
      return
    }

    if (
      submittedTarget ===
      effectiveSelectedColumn
    ) {
      reload()
    } else {
      setSubmittedTarget(
        effectiveSelectedColumn,
      )
    }
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Classification target analysis
        </CardTitle>

        <CardDescription>
          Evaluate target suitability, class
          distribution and potential training
          blockers before configuring an experiment.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {columns.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No target columns available"
            description="A dataset must contain columns before a classification target can be selected."
          />
        ) : (
          <>
            <form
              onSubmit={handleAnalyze}
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <Select
                label="Target column"
                value={effectiveSelectedColumn}
                onChange={handleTargetChange}
                containerClassName="w-full sm:max-w-md"
                required
              >
                <option value="">
                  Select a target column
                </option>

                {columns.map((column) => (
                  <option
                    key={column.name}
                    value={column.name}
                  >
                    {column.name}
                    {' — '}
                    {formatFeatureType(
                      column.feature_type,
                    )}
                  </option>
                ))}
              </Select>

              <Button
                type="submit"
                disabled={!effectiveSelectedColumn}
                loading={isLoading}
                loadingText="Analyzing..."
                leftIcon={
                  activeTarget
                    ? <RefreshCw size={16} />
                    : <Target size={16} />
                }
              >
                {activeTarget
                  ? 'Analyze again'
                  : 'Analyze target'}
              </Button>
            </form>

            {isIdle && (
              <EmptyState
                icon={Target}
                title="Select a classification target"
                description="Choose the column that your machine learning model should predict, then analyze its suitability."
              />
            )}

            {isLoading && (
              <LoadingState
                title="Analyzing target..."
                description="Calculating class frequencies and checking classification requirements."
              />
            )}

            {isError && (
              <ErrorState
                title="Unable to analyze target"
                description={error}
                onRetry={reload}
              />
            )}

            {isSuccess && analysis && (
              <TargetResults
                analysis={analysis}
              />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
