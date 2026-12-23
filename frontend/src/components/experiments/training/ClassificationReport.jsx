import {
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'


// ============================================================
// Individual metric visualization
// ============================================================

function MetricCell({
  value,
}) {
  const validValue =
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1

  return (
    <div className="min-w-24 space-y-2">
      <span className="font-medium tabular-nums text-text-primary">
        {formatPercentage(value)}
      </span>

      {validValue && (
        <div
          aria-hidden="true"
          className="h-1.5 overflow-hidden rounded-full bg-primary/10"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{
              width: `${value * 100}%`,
            }}
          />
        </div>
      )}
    </div>
  )
}


// ============================================================
// Per-class classification report
// ============================================================

export function ClassificationReport({
  report,
}) {
  if (!Array.isArray(report) || report.length === 0) {
    return null
  }

  return (
    <section
      aria-label="Classification report"
      className="space-y-4"
    >
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-text-primary">
          Classification report
        </h4>

        <p className="text-sm text-text-secondary">
          Inspect precision, recall and F1 score
          for each class in the held-out
          test dataset.
        </p>
      </div>

      <div
        role="region"
        aria-label="Per-class evaluation metrics"
        tabIndex={0}
        className="max-h-[480px] overflow-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Per-class precision, recall,
            F1 score and support.
          </caption>

          <thead className="sticky top-0 z-10 bg-surface-secondary">
            <tr>
              <th
                scope="col"
                className="border-b border-border px-4 py-3 text-left font-medium text-text-primary"
              >
                Class
              </th>

              <th
                scope="col"
                className="border-b border-border px-4 py-3 text-left font-medium text-text-primary"
              >
                Precision
              </th>

              <th
                scope="col"
                className="border-b border-border px-4 py-3 text-left font-medium text-text-primary"
              >
                Recall
              </th>

              <th
                scope="col"
                className="border-b border-border px-4 py-3 text-left font-medium text-text-primary"
              >
                F1 score
              </th>

              <th
                scope="col"
                className="border-b border-border px-4 py-3 text-right font-medium text-text-primary"
              >
                Support
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border">
            {report.map((item) => (
              <tr
                key={String(item.label)}
                className="transition-colors hover:bg-primary/5"
              >
                <th
                  scope="row"
                  className="min-w-28 max-w-56 break-words px-4 py-4 text-left font-medium text-text-primary"
                >
                  {String(item.label)}
                </th>

                <td className="px-4 py-4">
                  <MetricCell
                    value={item.precision}
                  />
                </td>

                <td className="px-4 py-4">
                  <MetricCell
                    value={item.recall}
                  />
                </td>

                <td className="px-4 py-4">
                  <MetricCell
                    value={item.f1_score}
                  />
                </td>

                <td className="px-4 py-4 text-right font-medium tabular-nums text-text-primary">
                  {formatNumber(item.support)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-border bg-surface-secondary p-4">
        <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
          <div className="space-y-1">
            <dt className="font-semibold text-text-primary">
              Precision
            </dt>

            <dd className="leading-relaxed text-text-secondary">
              Proportion of predictions for a class
              that are correct.
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="font-semibold text-text-primary">
              Recall
            </dt>

            <dd className="leading-relaxed text-text-secondary">
              Proportion of actual class observations
              that are correctly identified.
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="font-semibold text-text-primary">
              F1 score
            </dt>

            <dd className="leading-relaxed text-text-secondary">
              Harmonic mean of precision and recall.
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="font-semibold text-text-primary">
              Support
            </dt>

            <dd className="leading-relaxed text-text-secondary">
              Number of actual test observations
              belonging to the class.
            </dd>
          </div>
        </dl>
      </div>
    </section>
  )
}