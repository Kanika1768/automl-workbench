
import { useState } from 'react'

import { Grid3X3 } from 'lucide-react'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import { Select } from '../ui/Select'

import { EmptyState } from '../common/EmptyState'

import {
  formatCorrelation,
} from '../../lib/analysisFormatters'

import {
  formatNumber,
} from '../../lib/formatters'


const MAX_VISIBLE_FEATURES = 20

const NEUTRAL_COLOR = [245, 245, 237]

const POSITIVE_COLOR = [33, 78, 65]

const NEGATIVE_COLOR = [153, 27, 27]


function interpolateColor(
  start,
  end,
  intensity,
) {
  return start.map(
    (channel, index) =>
      Math.round(
        channel +
        (end[index] - channel) *
        intensity,
      ),
  )
}


function relativeLuminance(rgb) {
  const linear = rgb.map((channel) => {
    const value = channel / 255

    return value <= 0.04045
      ? value / 12.92
      : ((value + 0.055) / 1.055) ** 2.4
  })

  return (
    linear[0] * 0.2126 +
    linear[1] * 0.7152 +
    linear[2] * 0.0722
  )
}


function getCorrelationStyle(value) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < -1 ||
    value > 1
  ) {
    return {
      backgroundColor: '#E5E7EB',
      color: '#374151',
    }
  }

  const rgb = interpolateColor(
    NEUTRAL_COLOR,
    value >= 0
      ? POSITIVE_COLOR
      : NEGATIVE_COLOR,
    Math.abs(value),
  )

  const luminance =
    relativeLuminance(rgb)

  const whiteContrast =
    1.05 / (luminance + 0.05)

  const blackContrast =
    (luminance + 0.05) / 0.05

  return {
    backgroundColor: `rgb(${rgb.join(', ')})`,

    color:
      whiteContrast >= blackContrast
        ? '#FFFFFF'
        : '#000000',
  }
}


function CorrelationLegend() {
  return (
    <div
      aria-label="Correlation color legend"
      className="max-w-sm space-y-2"
    >
      <div
        className="h-3 rounded-md border border-border"
        style={{
          background:
            'linear-gradient(to right, #991B1B, #F5F5ED, #214E41)',
        }}
        aria-hidden="true"
      />

      <div className="flex justify-between text-xs text-text-secondary">
        <span>−1 Negative</span>
        <span>0</span>
        <span>+1 Positive</span>
      </div>

      <div className="flex items-center gap-2 text-xs text-text-secondary">
        <span
          className="h-3 w-3 rounded-sm border border-border bg-[#E5E7EB]"
          aria-hidden="true"
        />

        N/A — Undefined correlation
      </div>
    </div>
  )
}


function CorrelationMatrix({
  columns,
  matrix,
  rowStart,
  columnStart,
}) {
  const visibleRows = columns.slice(
    rowStart,
    rowStart + MAX_VISIBLE_FEATURES,
  )

  const visibleColumns = columns.slice(
    columnStart,
    columnStart + MAX_VISIBLE_FEATURES,
  )

  return (
    <div className="max-h-[36rem] overflow-auto rounded-lg border border-border">
      <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Pearson correlation coefficient matrix
        </caption>

        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 top-0 z-30 border-b border-r border-border bg-background p-3 text-left text-xs font-semibold text-text-secondary"
            >
              Feature
            </th>

            {visibleColumns.map((column) => (
              <th
                key={column}
                scope="col"
                className="sticky top-0 z-20 min-w-24 border-b border-r border-border bg-background p-3 text-center text-xs font-semibold text-text-secondary"
              >
                <div
                  className="max-w-32 truncate"
                  title={column}
                >
                  {column}
                </div>
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {visibleRows.map(
            (rowName, rowIndex) => (
              <tr key={rowName}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-r border-border bg-background p-3 text-left text-xs font-medium text-text-primary"
                >
                  <div
                    className="max-w-40 truncate"
                    title={rowName}
                  >
                    {rowName}
                  </div>
                </th>

                {visibleColumns.map(
                  (columnName, columnIndex) => {
                    const value =
                      matrix[rowStart + rowIndex][
                        columnStart + columnIndex
                      ]

                    const formattedValue =
                      formatCorrelation(value)

                    return (
                      <td
                        key={columnName}
                        className="h-14 min-w-24 border-b border-r border-white/60 p-3 text-center font-mono text-xs font-semibold tabular-nums"
                        style={getCorrelationStyle(value)}
                        title={`${rowName} × ${columnName}: ${value ?? 'N/A'}`}
                      >
                        {formattedValue}
                      </td>
                    )
                  },
                )}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}


function CorrelationWindowSelect({
  label,
  value,
  onChange,
  featureCount,
}) {
  const starts = Array.from(
    {
      length: Math.ceil(
        featureCount / MAX_VISIBLE_FEATURES,
      ),
    },
    (_, index) =>
      index * MAX_VISIBLE_FEATURES,
  )

  return (
    <Select
      label={label}
      value={String(value)}
      onChange={(event) =>
        onChange(Number(event.target.value))
      }
    >
      {starts.map((start) => (
        <option
          key={start}
          value={String(start)}
        >
          Features {start + 1}–
          {Math.min(
            start + MAX_VISIBLE_FEATURES,
            featureCount,
          )}
        </option>
      ))}
    </Select>
  )
}


function CorrelationInspector({
  columns,
  matrix,
}) {
  const [
    firstFeature,
    setFirstFeature,
  ] = useState('')

  const [
    secondFeature,
    setSecondFeature,
  ] = useState('')

  const firstIndex = columns.includes(
    firstFeature,
  )
    ? columns.indexOf(firstFeature)
    : 0

  const secondIndex = columns.includes(
    secondFeature,
  )
    ? columns.indexOf(secondFeature)
    : Math.min(1, columns.length - 1)

  const value =
    matrix[firstIndex][secondIndex]

  let description

  if (value === null) {
    description =
      'The correlation is undefined for this feature pair.'
  } else if (firstIndex === secondIndex) {
    description =
      'Defined self-correlation equals one.'
  } else if (value === 0) {
    description =
      'No linear correlation was detected.'
  } else {
    const magnitude = Math.abs(value)

    const strength =
      magnitude >= 0.7
        ? 'Strong'
        : magnitude >= 0.3
          ? 'Moderate'
          : 'Weak'

    const direction =
      value > 0
        ? 'positive'
        : 'negative'

    description =
      `${strength} ${direction} linear correlation.`
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <div>
        <h3 className="font-semibold text-text-primary">
          Inspect feature pair
        </h3>

        <p className="mt-1 text-sm text-text-secondary">
          Select any two numerical features to
          inspect their Pearson correlation.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="First feature"
          value={columns[firstIndex]}
          onChange={(event) =>
            setFirstFeature(event.target.value)
          }
        >
          {columns.map((column) => (
            <option
              key={column}
              value={column}
            >
              {column}
            </option>
          ))}
        </Select>

        <Select
          label="Second feature"
          value={columns[secondIndex]}
          onChange={(event) =>
            setSecondFeature(event.target.value)
          }
        >
          {columns.map((column) => (
            <option
              key={column}
              value={column}
            >
              {column}
            </option>
          ))}
        </Select>
      </div>

      <div
        className="rounded-lg p-4"
        style={getCorrelationStyle(value)}
        aria-live="polite"
      >
        <p className="break-all text-xs font-medium">
          {columns[firstIndex]} ×{' '}
          {columns[secondIndex]}
        </p>

        <p className="mt-2 text-3xl font-semibold tabular-nums">
          {formatCorrelation(value)}
        </p>

        <p className="mt-2 text-sm">
          {description}
        </p>
      </div>

      <p className="text-xs leading-relaxed text-text-secondary">
        Strength labels are descriptive heuristics,
        not statistical significance tests.
        Correlation does not imply causation.
      </p>
    </div>
  )
}


export function CorrelationHeatmap({
  correlations,
}) {
  const { columns, matrix } = correlations

  const [
    rowStart,
    setRowStart,
  ] = useState(0)

  const [
    columnStart,
    setColumnStart,
  ] = useState(0)

  const effectiveRowStart =
    rowStart < columns.length
      ? rowStart
      : 0

  const effectiveColumnStart =
    columnStart < columns.length
      ? columnStart
      : 0

  const requiresWindowing =
    columns.length > MAX_VISIBLE_FEATURES

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Correlation heatmap
        </CardTitle>

        <CardDescription>
          Pearson correlation coefficients
          between numerical features.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {columns.length === 0 ? (
          <EmptyState
            icon={Grid3X3}
            title="No numerical correlations"
            description="Numerical features are required to calculate a Pearson correlation matrix."
          />
        ) : (
          <>
            <p className="text-sm text-text-secondary">
              {formatNumber(columns.length)} numerical
              features ·{' '}

              {formatNumber(
                columns.length ** 2,
              )}{' '}

              matrix entries
            </p>

            {columns.length === 1 && (
              <p className="rounded-lg border border-border bg-background p-3 text-sm text-text-secondary">
                Only one numerical feature is
                available. Relationships between
                distinct features cannot be evaluated.
              </p>
            )}

            {requiresWindowing && (
              <div className="space-y-3 rounded-lg border border-border bg-background p-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <CorrelationWindowSelect
                    label="Row features"
                    value={effectiveRowStart}
                    onChange={setRowStart}
                    featureCount={columns.length}
                  />

                  <CorrelationWindowSelect
                    label="Column features"
                    value={effectiveColumnStart}
                    onChange={setColumnStart}
                    featureCount={columns.length}
                  />
                </div>

                <p className="text-xs text-text-secondary">
                  Displaying up to{' '}

                  {MAX_VISIBLE_FEATURES} ×{' '}
                  {MAX_VISIBLE_FEATURES} coefficients
                  at a time. Use the selectors to
                  inspect the complete matrix.
                </p>
              </div>
            )}

            <CorrelationLegend />

            <CorrelationMatrix
              columns={columns}
              matrix={matrix}
              rowStart={effectiveRowStart}
              columnStart={effectiveColumnStart}
            />

            <CorrelationInspector
              columns={columns}
              matrix={matrix}
            />

            <p className="text-xs leading-relaxed text-text-secondary">
              Undefined coefficients are shown as
              N/A rather than zero. Pearson
              correlation measures linear
              relationships and does not capture
              every possible feature dependency.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}
