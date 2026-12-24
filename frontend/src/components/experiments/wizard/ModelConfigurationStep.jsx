
import { Alert } from '../../ui/Alert'

import { ModelSelection } from './ModelSelection'
import { ModelHyperparameters } from './ModelHyperparameters'
import { OptimizationConfiguration } from './OptimizationConfiguration'

import {
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
} from '../../../lib/experimentConfig'


// ============================================================
// Validation paths
// ============================================================

const TRAINING_PATH =
  'configuration.training'

const SELECTED_MODELS_PATH =
  `${TRAINING_PATH}.selected_models`

const HYPERPARAMETER_PATH =
  `${TRAINING_PATH}.hyperparameters`


// ============================================================
// Configuration summary
// ============================================================

function ConfigurationOverview({
  selectedModels,
}) {
  const selected = SUPPORTED_MODELS.filter(
    (modelName) =>
      selectedModels.includes(modelName),
  )

  const selectedParameterCount =
    selected.reduce(
      (total, modelName) =>
        total +
        Object.keys(
          HYPERPARAMETER_DEFINITIONS[
            modelName
          ],
        ).length,
      0,
    )

  const totalParameterCount =
    SUPPORTED_MODELS.reduce(
      (total, modelName) =>
        total +
        Object.keys(
          HYPERPARAMETER_DEFINITIONS[
            modelName
          ],
        ).length,
      0,
    )

  return (
    <dl
      aria-label="Model configuration overview"
      className="grid grid-cols-1 gap-3 sm:grid-cols-3"
    >
      <div className="rounded-lg border border-border bg-surface p-4">
        <dt className="text-sm text-text-secondary">
          Selected algorithms
        </dt>

        <dd className="mt-1 text-2xl font-semibold tabular-nums text-primary">
          {selected.length}
          <span className="text-sm font-normal text-text-secondary">
            {' / '}
            {SUPPORTED_MODELS.length}
          </span>
        </dd>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <dt className="text-sm text-text-secondary">
          Selected model hyperparameters
        </dt>

        <dd className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">
          {selectedParameterCount}
        </dd>
      </div>

      <div className="rounded-lg border border-border bg-surface p-4">
        <dt className="text-sm text-text-secondary">
          Total configurable hyperparameters
        </dt>

        <dd className="mt-1 text-2xl font-semibold tabular-nums text-text-primary">
          {totalParameterCount}
        </dd>
      </div>
    </dl>
  )
}


// ============================================================
// Hyperparameter error filtering
// ============================================================

function getHyperparameterErrors(errors) {
  return Object.fromEntries(
    Object.entries(errors).filter(
      ([path]) =>
        path === HYPERPARAMETER_PATH ||
        path.startsWith(
          `${HYPERPARAMETER_PATH}.`,
        ),
    ),
  )
}


// ============================================================
// Model configuration wizard step
// ============================================================

export function ModelConfigurationStep({
  form,
  errors = {},
  onToggleModel,
  onSelectedModelsChange,
  onModelHyperparameterChange,
  onResetModelHyperparameters,
  onOptimizationChange,
  disabled = false,
}) {
  const training =
    form?.configuration?.training

  const selectedModels =
    Array.isArray(training?.selected_models)
      ? training.selected_models
      : []

  const hyperparameters =
    training?.hyperparameters

  const hyperparameterErrors =
    getHyperparameterErrors(errors)

  return (
    <div className="min-w-0 space-y-6">
      <p className="text-sm leading-relaxed text-text-secondary">
        Select classification algorithms
        and configure their hyperparameters
        for automated model comparison.
      </p>

      {errors[TRAINING_PATH] && (
        <Alert
          variant="danger"
          title="Invalid training configuration"
        >
          {errors[TRAINING_PATH]}
        </Alert>
      )}

      <ConfigurationOverview
        selectedModels={selectedModels}
      />

      <ModelSelection
        selectedModels={selectedModels}
        onToggleModel={onToggleModel}
        onSelectedModelsChange={
          onSelectedModelsChange
        }
        error={errors[SELECTED_MODELS_PATH]}
        disabled={disabled}
      />

      <OptimizationConfiguration
        optimization={training?.optimization}
        selectedModels={selectedModels}
        errors={errors}
        onChange={onOptimizationChange}
        disabled={disabled}
      />

      <ModelHyperparameters
        hyperparameters={hyperparameters}
        selectedModels={selectedModels}
        errors={hyperparameterErrors}
        onParameterChange={
          onModelHyperparameterChange
        }
        onResetModel={
          onResetModelHyperparameters
        }
        disabled={disabled}
      />

      <Alert
        variant="info"
        title="Hyperparameters and learned parameters"
      >
        Hyperparameters are settings supplied
        before model training. Model parameters
        are learned from training data.
        Each selected algorithm is evaluated
        using its configured hyperparameters
        and the experiment's cross-validation
        strategy. When optimization is enabled,
        these hyperparameters define the baseline
        configuration for comparison with
        additional search trials.
      </Alert>
    </div>
  )
}
