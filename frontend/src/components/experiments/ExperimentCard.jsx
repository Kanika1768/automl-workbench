
import { useId } from 'react'

import {
  Eye,
  FlaskConical,
  Pencil,
  Trash2,
} from 'lucide-react'

import { Button } from '../ui/Button'
import { Badge } from '../ui/Badge'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '../ui/Card'

import {
  formatDate,
  formatNumber,
  formatPercentage,
  formatModelName,
  formatMetricName,
} from '../../lib/formatters'


// ============================================================
// Reusable configuration summary field.
// ============================================================

function ConfigurationField({
  label,
  children,
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-text-secondary">
        {label}
      </dt>

      <dd className="mt-1 break-words text-sm font-semibold text-text-primary">
        {children}
      </dd>
    </div>
  )
}


// ============================================================
// Training and testing split visualization.
// ============================================================

function SplitSummary({ testSize }) {
  const isValid =
    Number.isFinite(testSize) &&
    testSize >= 0.1 &&
    testSize <= 0.4

  const trainingSize = isValid
    ? 1 - testSize
    : null

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-text-primary">
        Train / test split
      </p>

      {isValid ? (
        <>
          <div
            aria-hidden="true"
            className="flex h-2.5 overflow-hidden rounded-full bg-primary/20"
          >
            <div
              className="h-full bg-primary"
              style={{
                width: `${trainingSize * 100}%`,
              }}
            />

            <div
              className="h-full bg-primary/20"
              style={{
                width: `${testSize * 100}%`,
              }}
            />
          </div>

          <div className="flex flex-wrap justify-between gap-2 text-xs text-text-secondary">
            <span>
              Training: {formatPercentage(trainingSize)}
            </span>

            <span>
              Testing: {formatPercentage(testSize)}
            </span>
          </div>
        </>
      ) : (
        <p className="text-sm text-text-secondary">
          Split unavailable
        </p>
      )}
    </div>
  )
}


// ============================================================
// Individual experiment configuration card.
// ============================================================

export function ExperimentCard({
  experiment,
  onView,
  onEdit,
  onDelete,
  disabled = false,
}) {
  const titleId = useId()

  const configuration =
    experiment.configuration

  const dataPreparation =
    configuration?.data_preparation

  const training =
    configuration?.training

  const targetColumn =
    dataPreparation?.feature_selection
      ?.target_column

  const selectedModels =
    Array.isArray(training?.selected_models)
      ? training.selected_models
      : []

  const selectionMetric =
    training?.selection_metric

  const crossValidationFolds =
    training?.cross_validation?.n_splits

  const testSize =
    dataPreparation?.split?.test_size

  const hasValidFolds =
    Number.isInteger(crossValidationFolds) &&
    crossValidationFolds >= 2 &&
    crossValidationFolds <= 10


  return (
    <article
      aria-labelledby={titleId}
      className="min-w-0"
    >
      <Card className="flex h-full min-w-0 flex-col">

        <CardHeader className="gap-4 p-5">

          <div className="flex items-start gap-3">

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <FlaskConical
                aria-hidden="true"
                className="h-5 w-5"
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <CardTitle
                as="h3"
                id={titleId}
                className="break-words text-base"
              >
                {experiment.name}
              </CardTitle>

              <CardDescription className="whitespace-pre-wrap break-words">
                {experiment.description?.trim()
                  ? experiment.description
                  : 'No description provided.'}
              </CardDescription>
            </div>

          </div>

          <Badge variant="primary">
            Classification
          </Badge>

        </CardHeader>


        <CardContent className="flex-1 space-y-5 px-5 pb-5 pt-0">

          <dl className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">

            <ConfigurationField label="Target variable">
              {targetColumn || '—'}
            </ConfigurationField>

            <ConfigurationField label="Selected models">
              {formatNumber(selectedModels.length)}
              {selectedModels.length === 1
                ? ' algorithm'
                : ' algorithms'}
            </ConfigurationField>

            <ConfigurationField label="Selection metric">
              {formatMetricName(selectionMetric)}
            </ConfigurationField>

            <ConfigurationField label="Cross-validation">
              {hasValidFolds
                ? `${formatNumber(crossValidationFolds)} folds`
                : '—'}
            </ConfigurationField>

          </dl>


          <div className="space-y-2">

            <p className="text-xs font-medium text-text-secondary">
              Selected algorithms
            </p>

            {selectedModels.length > 0 ? (
              <ul
                aria-label="Selected algorithms"
                className="flex flex-wrap gap-1.5"
              >
                {selectedModels.map((model) => (
                  <li key={model}>
                    <Badge
                      variant="outline"
                      className="whitespace-normal leading-relaxed"
                    >
                      {formatModelName(model)}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-secondary">
                No algorithms available.
              </p>
            )}

          </div>


          <SplitSummary testSize={testSize} />


          <dl className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">

            <ConfigurationField label="Created">
              {formatDate(experiment.created_at)}
            </ConfigurationField>

            <ConfigurationField label="Last updated">
              {formatDate(experiment.updated_at)}
            </ConfigurationField>

          </dl>

        </CardContent>


        <CardFooter className="gap-2 p-5">

          <Button
            size="sm"
            className="flex-1"
            disabled={disabled}
            aria-label={`View experiment ${experiment.name}`}
            leftIcon={
              <Eye className="h-4 w-4" />
            }
            onClick={() => onView(experiment)}
          >
            View experiment
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={disabled}
            aria-label={`Edit experiment ${experiment.name}`}
            leftIcon={
              <Pencil className="h-4 w-4" />
            }
            onClick={() => onEdit(experiment)}
          >
            Edit
          </Button>

          <Button
            variant="ghost"
            size="sm"
            disabled={disabled}
            aria-label={`Delete experiment ${experiment.name}`}
            title="Delete experiment"
            className="text-danger hover:text-danger"
            onClick={() => onDelete(experiment)}
          >
            <Trash2
              aria-hidden="true"
              className="h-4 w-4"
            />
          </Button>

        </CardFooter>

      </Card>
    </article>
  )
}
