import { useId } from 'react'

import { SlidersHorizontal } from 'lucide-react'

import { Checkbox } from '../../ui/Checkbox'
import { Input } from '../../ui/Input'
import { Alert } from '../../ui/Alert'

import {
  EXPERIMENT_LIMITS,
  createDefaultOptimizationConfig,
} from '../../../lib/experimentConfig'


// ============================================================
// Configuration paths
// ============================================================

const OPTIMIZATION_PATH =
  'configuration.training.optimization'


// ============================================================
// Numeric input helpers
// ============================================================

function getNumericInputValue(value) {
  return (
    typeof value === 'number' &&
    Number.isFinite(value)
  )
    ? value
    : ''
}


function parseNumericInput(rawValue) {
  if (rawValue.trim() === '') {
    return ''
  }

  const value = Number(rawValue)

  return Number.isFinite(value)
    ? value
    : ''
}


// ============================================================
// Optimization configuration
// ============================================================

export function OptimizationConfiguration({
  optimization,
  selectedModels = [],
  errors = {},
  onChange,
  disabled = false,
}) {
  const headingId = useId()

  const configuration =
    optimization === undefined
      ? createDefaultOptimizationConfig()
      : optimization

  const enabled =
    configuration?.enabled === true

  const nTrials =
    configuration?.n_trials

  const timeoutSeconds =
    configuration?.timeout_seconds

  const selectedModelCount =
    Array.isArray(selectedModels)
      ? selectedModels.length
      : 0

  const validTrialBudget =
    Number.isInteger(nTrials) &&
    nTrials >=
      EXPERIMENT_LIMITS.optimizationTrialsMin &&
    nTrials <=
      EXPERIMENT_LIMITS.optimizationTrialsMax

  const maximumAdditionalTrials =
    enabled
      ? validTrialBudget
        ? selectedModelCount * nTrials
        : null
      : 0


  function handleChange(field, value) {
    if (!disabled) {
      onChange?.(field, value)
    }
  }


  return (
    <section
      aria-labelledby={headingId}
      className="min-w-0 space-y-5 border-t border-border pt-6"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <SlidersHorizontal
            aria-hidden="true"
            className="h-5 w-5"
          />
        </div>

        <div className="min-w-0">
          <h3
            id={headingId}
            className="text-base font-semibold text-text-primary"
          >
            Hyperparameter optimization
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-text-secondary">
            Automatically search for better
            algorithm configurations using
            Optuna and cross-validation.
          </p>
        </div>
      </div>

      {errors[OPTIMIZATION_PATH] && (
        <Alert
          variant="danger"
          title="Invalid optimization configuration"
        >
          {errors[OPTIMIZATION_PATH]}
        </Alert>
      )}

      <div className="space-y-5 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <Checkbox
          name="optimization_enabled"
          label="Enable automatic hyperparameter optimization"
          checked={enabled}
          onChange={(event) =>
            handleChange(
              'enabled',
              event.target.checked,
            )
          }
          helperText="Evaluate the configured baseline before searching for improved hyperparameters."
          error={
            errors[`${OPTIMIZATION_PATH}.enabled`]
          }
          disabled={disabled}
        />

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Input
            name="optimization_n_trials"
            label="Trials per algorithm"
            type="number"
            min={
              EXPERIMENT_LIMITS.optimizationTrialsMin
            }
            max={
              EXPERIMENT_LIMITS.optimizationTrialsMax
            }
            step={1}
            value={getNumericInputValue(nTrials)}
            onChange={(event) =>
              handleChange(
                'n_trials',
                parseNumericInput(
                  event.target.value,
                ),
              )
            }
            helperText="Maximum additional search trials per selected algorithm. Allowed range: 1–30."
            error={
              errors[`${OPTIMIZATION_PATH}.n_trials`]
            }
            required
            disabled={disabled}
          />

          <Input
            name="optimization_timeout_seconds"
            label="Search timeout (seconds)"
            type="number"
            min={
              EXPERIMENT_LIMITS.optimizationTimeoutMin
            }
            max={
              EXPERIMENT_LIMITS.optimizationTimeoutMax
            }
            step={1}
            value={getNumericInputValue(
              timeoutSeconds,
            )}
            onChange={(event) =>
              handleChange(
                'timeout_seconds',
                parseNumericInput(
                  event.target.value,
                ),
              )
            }
            helperText="Search time budget per algorithm. Allowed range: 10–120 seconds."
            error={
              errors[
                `${OPTIMIZATION_PATH}.timeout_seconds`
              ]
            }
            required
            disabled={disabled}
          />
        </div>

        <dl
          aria-label="Optimization search overview"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs text-text-secondary">
              Training strategy
            </dt>

            <dd className="mt-1 font-semibold text-text-primary">
              {enabled
                ? 'Optimized'
                : 'Standard'}
            </dd>
          </div>

          <div className="rounded-lg border border-border p-3">
            <dt className="text-xs text-text-secondary">
              Maximum additional trials
            </dt>

            <dd className="mt-1 font-semibold tabular-nums text-text-primary">
              {maximumAdditionalTrials ?? '—'}
            </dd>
          </div>
        </dl>
      </div>

      {enabled ? (
        <Alert
          variant="info"
          title="Optimization search budget"
        >
          The timeout applies separately to
          each algorithm's search. Baseline
          evaluation, an ongoing trial, final
          model fitting and evaluation may
          increase total training time.
          Optimization does not guarantee
          improved performance on unseen data.
        </Alert>
      ) : (
        <p className="text-xs leading-relaxed text-text-secondary">
          Standard training uses the configured
          algorithm hyperparameters without
          additional optimization trials.
          Search settings are preserved for
          future use.
        </p>
      )}
    </section>
  )
}