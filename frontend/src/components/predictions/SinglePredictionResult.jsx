
import {
  CircleCheck,
  Clock,
} from 'lucide-react'

import { Badge } from '../ui/Badge'
import { Alert } from '../ui/Alert'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  formatModelName,
  formatPercentage,
} from '../../lib/formatters'

export function SinglePredictionResult({
  response,
}) {
  const {
    prediction,
    probabilities,
  } = response.result

  const hasProbabilities =
    Array.isArray(probabilities) &&
    probabilities.length > 0

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>
              Prediction result
            </CardTitle>

            <CardDescription>
              Classification output from the
              registered model.
            </CardDescription>
          </div>

          <Badge variant="success">
            Completed
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="flex items-start gap-4 rounded-xl border border-border bg-primary/5 p-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <CircleCheck
              aria-hidden="true"
              className="h-6 w-6"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <p className="text-sm text-text-secondary">
              Predicted class
            </p>

            <p className="break-words text-3xl font-semibold text-text-primary">
              {JSON.stringify(prediction)}
            </p>

            <p className="text-sm text-text-secondary">
              {formatModelName(
                response.model_name,
              )}{' '}
              v{response.version}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-sm text-text-secondary">
          <Clock
            aria-hidden="true"
            className="h-4 w-4"
          />

          <span>
            Inference duration:{' '}
            {(
              response.prediction_duration_seconds *
              1000
            ).toFixed(2)}{' '}
            ms
          </span>
        </div>

        {hasProbabilities ? (
          <section className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-text-primary">
                Class probabilities
              </h3>

              <p className="text-xs text-text-secondary">
                Estimated probability assigned
                to each class by the model.
              </p>
            </div>

            {probabilities.map((item, index) => {
              const isPredictedClass =
                item.label === prediction

              return (
                <div
                  key={index}
                  className="space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="break-all text-sm font-medium text-text-primary">
                        {JSON.stringify(
                          item.label,
                        )}
                      </span>

                      {isPredictedClass && (
                        <Badge variant="primary">
                          Predicted
                        </Badge>
                      )}
                    </div>

                    <span className="text-sm font-medium tabular-nums text-text-primary">
                      {formatPercentage(
                        item.probability,
                      )}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`Probability of ${JSON.stringify(item.label)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={
                      item.probability * 100
                    }
                    className="h-2.5 overflow-hidden rounded-full bg-primary/10"
                  >
                    <div
                      className={
                        isPredictedClass
                          ? 'h-full rounded-full bg-primary'
                          : 'h-full rounded-full bg-primary/40'
                      }
                      style={{
                        width:
                          `${item.probability * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )
            })}

            <p className="text-xs leading-relaxed text-text-secondary">
              Probability estimates are model
              outputs and do not guarantee
              prediction correctness.
            </p>
          </section>
        ) : (
          <Alert variant="info">
            Probability estimates are unavailable
            for this model. The predicted class
            is still provided.
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
