import {
  formatNumber,
} from '../../../lib/formatters'


// ============================================================
// Matrix cell styling
// ============================================================

function getCellStyle(
  value,
  rowIndex,
  columnIndex,
  maxCount,
) {
  if (value === 0) {
    return {
      backgroundColor: 'transparent',
    }
  }

  const intensity =
    0.12 + 0.78 * (value / maxCount)

  const isCorrect =
    rowIndex === columnIndex

  return {
    backgroundColor: isCorrect
      ? `rgba(40, 91, 73, ${intensity})`
      : `rgba(217, 119, 6, ${intensity * 0.55})`,
    color:
      isCorrect && intensity >= 0.65
        ? '#ffffff'
        : '#193d31',
  }
}


// ============================================================
// Confusion matrix legend
// ============================================================

function MatrixLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-text-secondary">
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-3 w-3 rounded-sm bg-primary"
        />

        Correct predictions
      </div>

      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="h-3 w-3 rounded-sm bg-amber-300"
        />

        Misclassifications
      </div>
    </div>
  )
}


// ============================================================
// Confusion matrix summary
// ============================================================

function MatrixSummary({
  total,
  correct,
}) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Total predictions
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(total)}
        </dd>
      </div>

      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Correct predictions
        </dt>

        <dd className="mt-2 text-xl font-semibold text-primary">
          {formatNumber(correct)}
        </dd>
      </div>

      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Incorrect predictions
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(total - correct)}
        </dd>
      </div>
    </dl>
  )
}


// ============================================================
// Complete confusion matrix
// ============================================================

export function ConfusionMatrix({
  confusionMatrix,
}) {
  if (!confusionMatrix) {
    return null
  }

  const {
    labels,
    matrix,
  } = confusionMatrix

  const total = matrix.reduce(
    (sum, row) =>
      sum + row.reduce(
        (rowSum, value) => rowSum + value,
        0,
      ),
    0,
  )

  const correct = matrix.reduce(
    (sum, row, index) =>
      sum + row[index],
    0,
  )

  const maxCount = Math.max(
    1,
    ...matrix.map(
      (row) => Math.max(...row),
    ),
  )


  return (
    <section
      aria-label="Confusion matrix"
      className="space-y-4"
    >
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-text-primary">
          Confusion matrix
        </h4>

        <p className="text-sm text-text-secondary">
          Compare actual class labels with
          the winning model's predictions
          on the held-out test dataset.
        </p>
      </div>

      <MatrixSummary
        total={total}
        correct={correct}
      />

      <div
        role="region"
        aria-label="Confusion matrix table"
        tabIndex={0}
        className="max-h-[480px] overflow-auto rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Confusion matrix. Rows represent
            actual classes and columns
            represent predicted classes.
          </caption>

          <thead className="sticky top-0 z-10 bg-surface-secondary">
            <tr>
              <th
                colSpan={labels.length + 1}
                className="border-b border-border px-4 py-3 text-center text-xs font-semibold text-text-secondary"
              >
                Predicted class
              </th>
            </tr>

            <tr>
              <th
                scope="col"
                className="sticky left-0 z-20 border-b border-r border-border bg-surface-secondary px-4 py-3 text-left font-medium text-text-primary"
              >
                Actual class
              </th>

              {labels.map((label) => (
                <th
                  key={String(label)}
                  scope="col"
                  className="min-w-24 max-w-48 break-words border-b border-border px-4 py-3 text-center font-medium text-text-primary"
                >
                  {String(label)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {matrix.map((row, rowIndex) => (
              <tr
                key={String(labels[rowIndex])}
              >
                <th
                  scope="row"
                  className="sticky left-0 z-10 min-w-28 max-w-48 break-words border-b border-r border-border bg-surface-secondary px-4 py-4 text-left font-medium text-text-primary"
                >
                  {String(labels[rowIndex])}
                </th>

                {row.map(
                  (value, columnIndex) => (
                    <td
                      key={
                        String(labels[columnIndex])
                      }
                      className="border-b border-r border-border px-4 py-5 text-center font-semibold tabular-nums"
                      style={getCellStyle(
                        value,
                        rowIndex,
                        columnIndex,
                        maxCount,
                      )}
                      title={
                        `Actual: ${String(labels[rowIndex])}; ` +
                        `Predicted: ${String(labels[columnIndex])}; ` +
                        `Count: ${value}`
                      }
                    >
                      {formatNumber(value)}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <MatrixLegend />

      <p className="text-xs leading-relaxed text-text-secondary">
        Diagonal cells represent correct
        classifications. Off-diagonal cells
        represent misclassifications. Darker
        shading indicates higher observation
        counts.
      </p>
    </section>
  )
}