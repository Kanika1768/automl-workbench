
import {
  WIZARD_STEP_IDS,
} from '../../../lib/experimentWizard'

import {
  ExperimentDetailsStep,
} from './ExperimentDetailsStep'

import {
  FeatureSelectionStep,
} from './FeatureSelectionStep'

import {
  DataPreparationStep,
} from './DataPreparationStep'

import {
  ModelConfigurationStep,
} from './ModelConfigurationStep'

import {
  EvaluationStrategyStep,
} from './EvaluationStrategyStep'

import {
  ReviewStep,
} from './ReviewStep'

import {
  Alert,
} from '../../ui/Alert'


// ============================================================
// Active wizard step rendering
// ============================================================

export function WizardStepContent({
  formState,
  dataset = null,
  datasetLoading = false,
  datasetError = null,
  onRetryDataset,
  onDatasetChange,
  disabled = false,
}) {
  const {
    form,
    currentStep,
    errors,
    isEditMode,
  } = formState


  // ==========================================================
  // Step 1: Experiment details
  // ==========================================================

  switch (currentStep) {
    case WIZARD_STEP_IDS.DETAILS:
      return (
        <ExperimentDetailsStep
          form={form}
          errors={errors}
          isEditMode={isEditMode}
          disabled={disabled}
          dataset={dataset}
          datasetLoading={datasetLoading}
          datasetError={datasetError}
          onRetryDataset={onRetryDataset}
          onNameChange={formState.setName}
          onDescriptionChange={
            formState.setDescription
          }
          onDatasetChange={onDatasetChange}
        />
      )


    // ========================================================
    // Step 2: Feature selection
    // ========================================================

    case WIZARD_STEP_IDS.FEATURES:
      return (
        <FeatureSelectionStep
          form={form}
          errors={errors}
          dataset={dataset}
          datasetLoading={datasetLoading}
          datasetError={datasetError}
          onRetryDataset={onRetryDataset}
          onTargetChange={
            formState.setTargetColumn
          }
          onToggleExcludedColumn={
            formState.toggleExcludedColumn
          }
          onExcludedColumnsChange={
            formState.setExcludedColumns
          }
          disabled={disabled}
        />
      )


    // ========================================================
    // Step 3: Data preparation
    // ========================================================

    case WIZARD_STEP_IDS.PREPARATION:
      return (
        <DataPreparationStep
          form={form}
          errors={errors}
          dataset={dataset}
          onPreprocessingChange={
            formState.setPreprocessingField
          }
          onSplitChange={
            formState.setSplitField
          }
          disabled={disabled}
        />
      )


    // ========================================================
    // Step 4: Model configuration
    // ========================================================

    case WIZARD_STEP_IDS.MODELS:
      return (
        <ModelConfigurationStep
          form={form}
          errors={errors}
          onToggleModel={
            formState.toggleModel
          }
          onSelectedModelsChange={
            formState.setSelectedModels
          }
          onModelHyperparameterChange={
            formState.setModelHyperparameter
          }
          onResetModelHyperparameters={
            formState.resetModelHyperparameters
          }
          onOptimizationChange={
            formState.setOptimizationField
          }
          disabled={disabled}
        />
      )


    // ========================================================
    // Step 5: Evaluation strategy
    // ========================================================

    case WIZARD_STEP_IDS.EVALUATION:
      return (
        <EvaluationStrategyStep
          form={form}
          errors={errors}
          dataset={dataset}
          onEvaluationChange={
            formState.setEvaluationField
          }
          onCrossValidationChange={
            formState.setCrossValidationField
          }
          disabled={disabled}
        />
      )


    // ========================================================
    // Step 6: Review and save
    // ========================================================

    case WIZARD_STEP_IDS.REVIEW:
      return (
        <ReviewStep
          form={form}
          dataset={dataset}
          isEditMode={isEditMode}
          onEditStep={formState.goToStep}
          disabled={disabled}
        />
      )


    // ========================================================
    // Defensive fallback
    // ========================================================

    default:
      return (
        <Alert
          variant="danger"
          title="Invalid wizard step"
        >
          The requested configuration step
          is unavailable. Select a valid
          wizard step to continue.
        </Alert>
      )
  }
}
