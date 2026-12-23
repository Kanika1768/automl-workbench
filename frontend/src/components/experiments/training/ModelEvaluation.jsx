import {
  formatNumber,
  formatPercentage,
} from '../../../lib/formatters'

import { Badge } from '../../ui/Badge'
import { Alert } from '../../ui/Alert'

import {
  ConfusionMatrix,
} from './ConfusionMatrix'

import {
  ClassificationReport,
} from './ClassificationReport'


// ============================================================
// Evaluation metric definitions
// ============================================================

const EVALUATION_METRICS = [
  {
    key: 'accuracy',
    label: 'Accuracy',
    description:
      'Proportion of all predictions that are correct.',
  },
  {
    key: 'precision_macro',
    label: 'Macro Precision',
    description:
      'Average precision across all classes.',
  },
  {
    key: 'recall_macro',
    label: 'Macro Recall',
    description:
      'Average recall across all classes.',
  },
  {
    key: 'f1_macro',
    label: 'Macro F1',
    description:
      'Average class-level F1 score.',
  },
  {
    key: 'f1_weighted',
    label: 'Weighted F1',
    description:
      'Average class-level F1 score weighted by support.',
  },
  {
    key: 'balanced_accuracy',
    label: 'Balanced Accuracy',
    description:
      'Average recall across observed classes.',
  },
]

const ROC_AUC_METHODS = {
  binary_probability:
    'Binary classification using probabilities',

  binary_decision_function:
    'Binary classification using decision scores',

  multiclass_ovr_macro_probability:
    'Multiclass one-vs-rest macro average using probabilities',
}


// ============================================================
// Prediction duration formatting
// ============================================================

function formatPredictionDuration(value) {
  if (
    !Number.isFinite(value) ||
    value < 0
  ) {
    return '—'
  }

  if (value === 0) {
    return '0 s'
  }

  if (value < 0.001) {
    return '< 0.001 s'
  }

  return `${value.toFixed(3)} s`
}


// ============================================================
// Evaluation summary
// ============================================================

function EvaluationSummary({
  evaluation,
}) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Test observations
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(evaluation.sample_count)}
        </dd>
      </div>

      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Classes
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatNumber(evaluation.class_count)}
        </dd>
      </div>

      <div className="rounded-lg border border-border p-4">
        <dt className="text-xs font-medium text-text-secondary">
          Prediction time
        </dt>

        <dd className="mt-2 text-xl font-semibold text-text-primary">
          {formatPredictionDuration(
            evaluation.prediction_duration_seconds,
          )}
        </dd>
      </div>
    </dl>
  )
}


// ============================================================
// Aggregate evaluation metric
// ============================================================

function EvaluationMetric({
  label,
  value,
  description,
}) {
  const validValue =
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1

  return (
    <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <dt className="text-sm font-medium text-text-secondary">
        {label}
      </dt>

      <dd className="space-y-3">
        <span className="block text-2xl font-semibold tracking-tight tabular-nums text-primary">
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

        <p className="text-xs leading-relaxed text-text-secondary">
          {description}
        </p>
      </dd>
    </div>
  )
}


// ============================================================
// Aggregate evaluation metrics
// ============================================================

function AggregateMetrics({
  metrics,
}) {
  return (
    <section
      aria-label="Aggregate evaluation metrics"
      className="space-y-4"
    >
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-text-primary">
          Evaluation metrics
        </h4>

        <p className="text-sm text-text-secondary">
          Aggregate classification performance
          measured on the held-out test dataset.
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {EVALUATION_METRICS.map((metric) => (
          <EvaluationMetric
            key={metric.key}
            label={metric.label}
            value={metrics?.[metric.key]}
            description={metric.description}
          />
        ))}
      </dl>
    </section>
  )
}


// ============================================================
// ROC-AUC evaluation
// ============================================================

function RocAucEvaluation({
  rocAuc,
}) {
  if (!rocAuc) {
    return null
  }

  const methodLabel =
    Object.hasOwn(
      ROC_AUC_METHODS,
      rocAuc.method,
    )
      ? ROC_AUC_METHODS[rocAuc.method]
      : 'Unknown calculation method'

  return (
    <section
      aria-label="ROC-AUC evaluation"
      className="space-y-4"
    >
      <div className="space-y-1">
        <h4 className="text-base font-semibold text-text-primary">
          ROC-AUC
        </h4>

        <p className="text-sm text-text-secondary">
          Measures the model's ability to
          distinguish between classes across
          classification thresholds.
        </p>
      </div>

      {rocAuc.available ? (
        <div className="space-y-4 rounded-lg border border-border bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <p className="text-xs font-medium text-text-secondary">
                ROC-AUC score
              </p>

              <p className="text-3xl font-semibold tracking-tight tabular-nums text-primary">
                {formatPercentage(rocAuc.score)}
              </p>
            </div>

            <Badge variant="success" dot>
              Available
            </Badge>
          </div>

          <dl className="border-t border-border pt-4">
            <dt className="text-xs font-medium text-text-secondary">
              Calculation method
            </dt>

            <dd className="mt-1 text-sm font-medium text-text-primary">
              {methodLabel}
            </dd>
          </dl>
        </div>
      ) : (
        <Alert
          variant="info"
          title="ROC-AUC unavailable"
        >
          {rocAuc.reason ||
            'ROC-AUC could not be calculated for this evaluation.'}
        </Alert>
      )}

      <p className="text-xs leading-relaxed text-text-secondary">
        ROC-AUC measures ranking performance
        and is distinct from classification
        accuracy. The calculation method
        depends on the classification task
        and model outputs.
      </p>
    </section>
  )
}


// ============================================================
// Complete held-out model evaluation
// ============================================================

export function ModelEvaluation({
  evaluation,
}) {
  if (!evaluation) {
    return null
  }

  return (
    <section
      aria-label="Model evaluation"
      className="min-w-0 space-y-6"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-semibold tracking-tight text-text-primary">
            Model evaluation
          </h3>

          <Badge variant="primary">
            Held-out test set
          </Badge>
        </div>

        <p className="text-sm leading-relaxed text-text-secondary">
          Evaluate the winning model using
          test observations excluded from
          model fitting and cross-validation.
        </p>
      </div>

      <EvaluationSummary
        evaluation={evaluation}
      />

      <AggregateMetrics
        metrics={evaluation.metrics}
      />

      <div className="border-t border-border pt-6">
        <RocAucEvaluation
          rocAuc={evaluation.roc_auc}
        />
      </div>

      <div className="border-t border-border pt-6">
        <ConfusionMatrix
          confusionMatrix={
            evaluation.confusion_matrix
          }
        />
      </div>

      <div className="border-t border-border pt-6">
        <ClassificationReport
          report={
            evaluation.classification_report
          }
        />
      </div>

      <Alert
        variant="info"
        title="Understanding evaluation results"
      >
        Cross-validation scores are used to
        compare candidate models. Held-out
        evaluation metrics measure the
        winning model's performance on
        unseen test observations. These
        scores serve different purposes
        and should not be treated as
        interchangeable.
      </Alert>
    </section>
  )
}