
import { FlaskConical } from 'lucide-react'

import { Input } from '../../ui/Input'
import { Textarea } from '../../ui/Textarea'
import { Badge } from '../../ui/Badge'
import { Alert } from '../../ui/Alert'

import { DatasetPicker } from './DatasetPicker'

import {
  EXPERIMENT_LIMITS,
} from '../../../lib/experimentConfig'


// ==========================================================
// Experiment problem type
// ==========================================================

function ExperimentProblemType() {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <FlaskConical
          aria-hidden="true"
          className="mt-0.5 h-5 w-5 shrink-0 text-primary"
        />

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-text-primary">
              Problem type
            </h3>

            <Badge variant="primary">
              Classification
            </Badge>
          </div>

          <p className="text-xs leading-relaxed text-text-secondary">
            Train and compare supervised machine learning
            algorithms to predict categorical target values.
          </p>

          <p className="text-xs leading-relaxed text-text-secondary">
            This workspace currently supports binary and
            multiclass classification experiments.
          </p>
        </div>
      </div>
    </div>
  )
}


// ==========================================================
// Experiment identity fields
// ==========================================================

function ExperimentIdentityFields({
  name,
  description,
  onNameChange,
  onDescriptionChange,
  errors,
  disabled,
}) {
  const nameLength = Array.from(
    name.trim(),
  ).length

  const descriptionLength = Array.from(
    description.trim(),
  ).length

  return (
    <div className="space-y-5">
      <Input
        name="experiment_name"
        label="Experiment name"
        placeholder="e.g. Customer churn classification"
        value={name}
        onChange={(event) =>
          onNameChange(event.target.value)
        }
        required
        disabled={disabled}
        error={errors.name}
        helperText={
          `${nameLength}/${EXPERIMENT_LIMITS.nameMaxLength} characters`
        }
      />

      <Textarea
        name="experiment_description"
        label="Description"
        placeholder="Describe the objective of this experiment..."
        value={description}
        onChange={(event) =>
          onDescriptionChange(event.target.value)
        }
        rows={4}
        disabled={disabled}
        error={errors.description}
        helperText={
          `Optional · ${descriptionLength}/${EXPERIMENT_LIMITS.descriptionMaxLength} characters`
        }
      />
    </div>
  )
}


// ==========================================================
// Public experiment details step
// ==========================================================

export function ExperimentDetailsStep({
  form,
  errors = {},

  isEditMode = false,
  disabled = false,

  dataset = null,
  datasetLoading = false,
  datasetError = null,
  onRetryDataset,

  onNameChange,
  onDescriptionChange,
  onDatasetChange,
}) {
  return (
    <div className="min-w-0 space-y-6">
      <ExperimentIdentityFields
        name={form.name}
        description={form.description ?? ''}
        onNameChange={onNameChange}
        onDescriptionChange={onDescriptionChange}
        errors={errors}
        disabled={disabled}
      />

      <ExperimentProblemType />

      <div className="border-t border-border pt-6">
        <DatasetPicker
          selectedDatasetId={form.dataset_id}
          selectedDataset={dataset}
          onSelect={onDatasetChange}
          locked={isEditMode}
          disabled={disabled}
          error={errors.dataset_id}
          metadataLoading={datasetLoading}
          metadataError={datasetError}
          onRetryMetadata={onRetryDataset}
        />
      </div>

      {isEditMode && (
        <Alert
          variant="info"
          title="Editing an existing experiment"
        >
          Changes will update the saved experiment
          configuration. Previously recorded training
          runs retain their original configurations.
        </Alert>
      )}
    </div>
  )
}
