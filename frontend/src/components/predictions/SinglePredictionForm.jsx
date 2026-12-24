
import { useState } from 'react'

import {
  Play,
  RotateCcw,
} from 'lucide-react'

import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { Checkbox } from '../ui/Checkbox'
import { Button } from '../ui/Button'
import { Alert } from '../ui/Alert'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../ui/Card'

import {
  createInitialPredictionInputs,
  validatePredictionInputs,
} from '../../lib/predictionInputs'

const FEATURE_TYPE_LABELS = {
  numerical: 'Numerical',
  categorical: 'Categorical',
  boolean: 'Boolean',
}

export function SinglePredictionForm({
  schema,
  onPredict,
  onCancel,
  onReset,
  isSubmitting = false,
}) {
  const [inputs, setInputs] = useState(
    () =>
      createInitialPredictionInputs(
        schema.features,
      ),
  )

  const [hasSubmitted, setHasSubmitted] =
    useState(false)

  const validation =
    hasSubmitted
      ? validatePredictionInputs(
          schema.features,
          inputs,
        )
      : null

  function updateInput(featureName, changes) {
    setInputs((previous) => ({
      ...previous,

      [featureName]: {
        ...previous[featureName],
        ...changes,
      },
    }))

    onReset?.()
  }

  function handleReset() {
    if (isSubmitting) {
      return
    }

    setInputs(
      createInitialPredictionInputs(
        schema.features,
      ),
    )

    setHasSubmitted(false)

    onReset?.()
  }

  function handleSubmit(event) {
    event.preventDefault()

    if (isSubmitting) {
      return
    }

    setHasSubmitted(true)

    const result = validatePredictionInputs(
      schema.features,
      inputs,
    )

    if (!result.isValid) {
      return
    }

    onPredict(result.features)
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>
          Input features
        </CardTitle>

        <CardDescription>
          Enter values for the features used
          during model training.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <Alert variant="info">
          Mark a feature as missing to submit
          a null value. Missing values are
          processed by the trained pipeline.
          An empty categorical value is
          treated as an empty string.
        </Alert>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="space-y-6"
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {schema.features.map((feature) => {
              const input =
                inputs[feature.name]

              const error =
                validation?.errors[
                  feature.name
                ]

              const typeLabel =
                FEATURE_TYPE_LABELS[
                  feature.feature_type
                ] ?? 'Unknown'

              const disabled =
                isSubmitting || input.missing

              return (
                <div
                  key={feature.name}
                  className="min-w-0 space-y-3 rounded-xl border border-border p-4"
                >
                  {feature.feature_type ===
                  'boolean' ? (
                    <Select
                      label={feature.name}
                      helperText={typeLabel}
                      placeholder="Select a value"
                      value={input.value}
                      error={error}
                      disabled={disabled}
                      onChange={(event) =>
                        updateInput(
                          feature.name,
                          {
                            value:
                              event.target.value,
                          },
                        )
                      }
                    >
                      <option value="true">
                        True
                      </option>

                      <option value="false">
                        False
                      </option>
                    </Select>
                  ) : (
                    <Input
                      label={feature.name}
                      helperText={typeLabel}
                      type="text"
                      inputMode={
                        feature.feature_type ===
                        'numerical'
                          ? 'decimal'
                          : undefined
                      }
                      placeholder={
                        feature.feature_type ===
                        'numerical'
                          ? 'Enter a number'
                          : 'Enter a category'
                      }
                      value={input.value}
                      error={error}
                      disabled={disabled}
                      autoComplete="off"
                      onChange={(event) =>
                        updateInput(
                          feature.name,
                          {
                            value:
                              event.target.value,
                          },
                        )
                      }
                    />
                  )}

                  {feature.nullable && (
                    <Checkbox
                      label={`Mark ${feature.name} as missing`}
                      checked={input.missing}
                      disabled={isSubmitting}
                      onChange={(event) =>
                        updateInput(
                          feature.name,
                          {
                            missing:
                              event.target.checked,
                          },
                        )
                      }
                    />
                  )}
                </div>
              )
            })}
          </div>

          {validation &&
            !validation.isValid && (
              <Alert variant="danger">
                Please correct the highlighted
                feature values before generating
                a prediction.
              </Alert>
            )}

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={handleReset}
              leftIcon={
                <RotateCcw className="h-4 w-4" />
              }
            >
              Reset inputs
            </Button>

            {isSubmitting && (
              <Button
                type="button"
                variant="secondary"
                onClick={onCancel}
              >
                Cancel
              </Button>
            )}

            <Button
              type="submit"
              loading={isSubmitting}
              loadingText="Generating prediction..."
              leftIcon={
                <Play className="h-4 w-4" />
              }
            >
              Generate prediction
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
