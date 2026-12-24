
import { useState } from 'react'
import { useDataset } from './useDataset'
import {
  createDefaultExperimentForm,
  createDefaultFeatureSelection,
  createDefaultModelHyperparameters,
  createDefaultOptimizationConfig,
  SUPPORTED_MODELS,
  HYPERPARAMETER_DEFINITIONS,
} from '../lib/experimentConfig'

import {
  validateExperimentForm,
  hasValidationErrors,
  buildExperimentCreatePayload,
  buildExperimentUpdatePayload,
} from '../lib/experimentValidation'

import {
  FIRST_WIZARD_STEP,
  WIZARD_STEP_IDS,
  getWizardStep,
  getWizardProgress,
  getNextWizardStep,
  getPreviousWizardStep,
  isFirstWizardStep,
  isLastWizardStep,
  isValidWizardStep,
  validateWizardStep,
  getFirstInvalidWizardStep,
  getWizardNavigationBlocker,
} from '../lib/experimentWizard'


// ============================================================
// Form initialization
// ============================================================

function initializeForm(initialExperiment) {
  if (!initialExperiment) {
    return createDefaultExperimentForm()
  }

  const configuration = structuredClone(
    initialExperiment.configuration,
  )

  if (
    configuration.training.optimization === undefined
  ) {
    configuration.training.optimization =
      createDefaultOptimizationConfig()
  }

  return {
    dataset_id: initialExperiment.dataset_id,

    name: initialExperiment.name,

    description:
      initialExperiment.description ?? '',

    configuration,
  }
}


// ============================================================
// Supported editable fields
// ============================================================

const PREPROCESSING_FIELDS = Object.freeze([
  'numerical_imputation',
  'categorical_imputation',
  'numerical_scaling',
  'categorical_fill_value',
])

const SPLIT_FIELDS = Object.freeze([
  'test_size',
  'random_state',
])

const OPTIMIZATION_FIELDS = Object.freeze([
  'enabled',
  'n_trials',
  'timeout_seconds',
])


const EVALUATION_FIELDS = Object.freeze([
  'selection_metric',
  'random_state',
])

const CROSS_VALIDATION_FIELDS = Object.freeze([
  'n_splits',
  'random_state',
])


// ============================================================
// Internal immutable update helpers
// ============================================================

function updateDataPreparation(form, updater) {
  return {
    ...form,

    configuration: {
      ...form.configuration,

      data_preparation: updater(
        form.configuration.data_preparation,
      ),
    },
  }
}


function updateTraining(form, updater) {
  return {
    ...form,

    configuration: {
      ...form.configuration,

      training: updater(
        form.configuration.training,
      ),
    },
  }
}


function assertSupportedField(
  field,
  supportedFields,
) {
  if (!supportedFields.includes(field)) {
    throw new TypeError(
      'Unsupported experiment configuration field.',
    )
  }
}


function assertSupportedModel(modelName) {
  if (!SUPPORTED_MODELS.includes(modelName)) {
    throw new TypeError(
      'Unsupported classification model.',
    )
  }
}


// ============================================================
// Experiment form hook
// ============================================================

export function useExperimentForm({
  initialExperiment = null,
  dataset: suppliedDataset,
} = {}) {
  const [initialState] = useState(() => ({
    form: initializeForm(initialExperiment),

    mode: initialExperiment
      ? 'edit'
      : 'create',
  }))

  const [state, setState] = useState(() => ({
  form: structuredClone(initialState.form),
  currentStep: FIRST_WIZARD_STEP,
  validatedSteps: [],
}))

const {
  form,
  currentStep,
  validatedSteps,
} = state
const datasetRequest = useDataset(
    suppliedDataset === undefined
      ? form.dataset_id
      : null,
  )

const dataset =
    suppliedDataset === undefined
      ? datasetRequest.dataset
      : suppliedDataset

function setForm(updater) {
  setState((previous) => {
    const nextForm =
      typeof updater === 'function'
        ? updater(previous.form)
        : updater

    if (nextForm === previous.form) {
      return previous
    }

    return {
      ...previous,
      form: nextForm,
    }
  })
}

function setCurrentStep(stepId) {
  setState((previous) => ({
    ...previous,
    currentStep: stepId,
  }))
}

function setValidatedSteps(updater) {
  setState((previous) => ({
    ...previous,

    validatedSteps:
      typeof updater === 'function'
        ? updater(previous.validatedSteps)
        : updater,
  }))
}


  const mode = initialState.mode

  const isEditMode = mode === 'edit'


  // ==========================================================
  // Derived validation and navigation state
  // ==========================================================

  const currentStepDefinition =
    getWizardStep(currentStep)

  const progress =
    getWizardProgress(currentStep)

  const currentStepErrors =
    validateWizardStep(
      currentStep,
      form,
      dataset,
    )

  const errors =
    validatedSteps.includes(currentStep)
      ? currentStepErrors
      : {}

  const formErrors =
    validateExperimentForm(form, dataset)

  const isCurrentStepValid =
    !hasValidationErrors(currentStepErrors)

  const isFormValid =
    !hasValidationErrors(formErrors)

  const isDirty =
    JSON.stringify(form) !==
    JSON.stringify(initialState.form)


  // ==========================================================
  // Experiment details
  // ==========================================================

  function setName(name) {
    setForm((previous) => ({
      ...previous,
      name,
    }))
  }


  function setDescription(description) {
    setForm((previous) => ({
      ...previous,
      description,
    }))
  }
function setDatasetId(datasetId) {
  if (typeof datasetId !== 'string') {
    throw new TypeError(
      'Dataset ID must be a string.',
    )
  }

  if (isEditMode) {
    return
  }

  setState((previous) => {
    if (datasetId === previous.form.dataset_id) {
      return previous
    }

    const nextForm = updateDataPreparation(
      {
        ...previous.form,
        dataset_id: datasetId,
      },

      (preparation) => ({
        ...preparation,

        feature_selection:
          createDefaultFeatureSelection(),
      }),
    )

    return {
      ...previous,

      form: nextForm,

      currentStep: WIZARD_STEP_IDS.DETAILS,

      validatedSteps: [],
    }
  })
}


  // ==========================================================
  // Feature selection
  // ==========================================================

  function setTargetColumn(targetColumn) {
    if (typeof targetColumn !== 'string') {
      throw new TypeError(
        'Target column must be a string.',
      )
    }

    setForm((previous) =>
      updateDataPreparation(
        previous,

        (preparation) => ({
          ...preparation,

          feature_selection: {
            ...preparation.feature_selection,

            target_column: targetColumn,

            excluded_columns:
              preparation.feature_selection
                .excluded_columns.filter(
                  (column) =>
                    column !== targetColumn,
                ),
          },
        }),
      ),
    )
  }


  function setExcludedColumns(columns) {
    if (!Array.isArray(columns)) {
      throw new TypeError(
        'Excluded columns must be an array.',
      )
    }

    const nextColumns = [...columns]

    setForm((previous) =>
      updateDataPreparation(
        previous,

        (preparation) => ({
          ...preparation,

          feature_selection: {
            ...preparation.feature_selection,

            excluded_columns: nextColumns,
          },
        }),
      ),
    )
  }


  function toggleExcludedColumn(column) {
    if (typeof column !== 'string') {
      throw new TypeError(
        'Column name must be a string.',
      )
    }

    setForm((previous) =>
      updateDataPreparation(
        previous,

        (preparation) => {
          const selection =
            preparation.feature_selection

          if (
            column === selection.target_column
          ) {
            return preparation
          }

          const excluded =
            selection.excluded_columns

          return {
            ...preparation,

            feature_selection: {
              ...selection,

              excluded_columns:
                excluded.includes(column)
                  ? excluded.filter(
                      (value) =>
                        value !== column,
                    )
                  : [...excluded, column],
            },
          }
        },
      ),
    )
  }


  // ==========================================================
  // Data preparation
  // ==========================================================

  function setPreprocessingField(field, value) {
    assertSupportedField(
      field,
      PREPROCESSING_FIELDS,
    )

    setForm((previous) =>
      updateDataPreparation(
        previous,

        (preparation) => ({
          ...preparation,

          preprocessing: {
            ...preparation.preprocessing,
            [field]: value,
          },
        }),
      ),
    )
  }


  function setSplitField(field, value) {
    assertSupportedField(
      field,
      SPLIT_FIELDS,
    )

    setForm((previous) =>
      updateDataPreparation(
        previous,

        (preparation) => ({
          ...preparation,

          split: {
            ...preparation.split,
            [field]: value,
          },
        }),
      ),
    )
  }


  // ==========================================================
  // Model selection
  // ==========================================================

  function setSelectedModels(models) {
    if (!Array.isArray(models)) {
      throw new TypeError(
        'Selected models must be an array.',
      )
    }

    const nextModels = [...models]

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,

          selected_models: nextModels,
        }),
      ),
    )
  }


  function toggleModel(modelName) {
    assertSupportedModel(modelName)

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => {
          const selected =
            training.selected_models

          return {
            ...training,

            selected_models:
              selected.includes(modelName)
                ? selected.filter(
                    (model) =>
                      model !== modelName,
                  )
                : [...selected, modelName],
          }
        },
      ),
    )
  }


  // ==========================================================
  // Hyperparameter configuration
  // ==========================================================

  function setModelHyperparameter(
    modelName,
    field,
    value,
  ) {
    assertSupportedModel(modelName)

    const definitions =
      HYPERPARAMETER_DEFINITIONS[modelName]

    if (
      !Object.hasOwn(definitions, field)
    ) {
      throw new TypeError(
        'Unsupported model hyperparameter.',
      )
    }

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,

          hyperparameters: {
            ...training.hyperparameters,

            [modelName]: {
              ...training.hyperparameters[
                modelName
              ],

              [field]: value,
            },
          },
        }),
      ),
    )
  }


  function resetModelHyperparameters(
    modelName,
  ) {
    assertSupportedModel(modelName)

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,

          hyperparameters: {
            ...training.hyperparameters,

            [modelName]:
              createDefaultModelHyperparameters(
                modelName,
              ),
          },
        }),
      ),
    )
  }


  // ==========================================================
  // Hyperparameter optimization
  // ==========================================================

  function setOptimizationField(field, value) {
    assertSupportedField(
      field,
      OPTIMIZATION_FIELDS,
    )

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,

          optimization: {
            ...training.optimization,
            [field]: value,
          },
        }),
      ),
    )
  }


  // ==========================================================
  // Evaluation configuration
  // ==========================================================

  function setEvaluationField(field, value) {
    assertSupportedField(
      field,
      EVALUATION_FIELDS,
    )

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,
          [field]: value,
        }),
      ),
    )
  }


  function setCrossValidationField(
    field,
    value,
  ) {
    assertSupportedField(
      field,
      CROSS_VALIDATION_FIELDS,
    )

    setForm((previous) =>
      updateTraining(
        previous,

        (training) => ({
          ...training,

          cross_validation: {
            ...training.cross_validation,
            [field]: value,
          },
        }),
      ),
    )
  }


  // ==========================================================
  // Validation visibility
  // ==========================================================

  function markStepValidated(stepId) {
    setValidatedSteps((previous) =>
      previous.includes(stepId)
        ? previous
        : [...previous, stepId],
    )
  }


  function validateCurrentStep() {
    markStepValidated(currentStep)

    return currentStepErrors
  }


  // ==========================================================
  // Wizard navigation
  // ==========================================================

  function goToStep(destinationStep) {
    if (!isValidWizardStep(destinationStep)) {
      throw new TypeError(
        'Invalid experiment wizard step.',
      )
    }

    const blocker =
      getWizardNavigationBlocker(
        currentStep,
        destinationStep,
        form,
        dataset,
      )

    if (blocker) {
      markStepValidated(blocker.stepId)

      setCurrentStep(blocker.stepId)

      return false
    }

    setCurrentStep(destinationStep)

    return true
  }


  function nextStep() {
    const destination =
      getNextWizardStep(currentStep)

    if (!destination) {
      return false
    }

    return goToStep(destination)
  }


  function previousStep() {
    const destination =
      getPreviousWizardStep(currentStep)

    if (!destination) {
      return false
    }

    return goToStep(destination)
  }


  // ==========================================================
  // Complete form validation
  // ==========================================================

  function validateForSubmission() {
    const invalidStep =
      getFirstInvalidWizardStep(
        form,
        dataset,
      )

    if (invalidStep) {
      markStepValidated(invalidStep)

      setCurrentStep(invalidStep)

      return false
    }

    return true
  }


  // ==========================================================
  // Validated API payload preparation
  // ==========================================================

  function buildPayload() {
    if (isEditMode) {
      return buildExperimentUpdatePayload(
        form,
        dataset,
      )
    }

    return buildExperimentCreatePayload(
      form,
      dataset,
    )
  }


  // ==========================================================
  // Reset form
  // ==========================================================

  function resetForm() {
  setState({
    form: structuredClone(initialState.form),

    currentStep: FIRST_WIZARD_STEP,

    validatedSteps: [],
  })
}


  // ==========================================================
  // Public hook interface
  // ==========================================================

  return {
    // Form state
    form,
    mode,
    isEditMode,
    isDirty,

    // Dataset metadata
    dataset,
    datasetLoading: datasetRequest.isLoading,
    datasetError: datasetRequest.error,
    reloadDataset: datasetRequest.reload,

    // Wizard state
    currentStep,
    currentStepDefinition,
    progress,

    isFirstStep:
      isFirstWizardStep(currentStep),

    isLastStep:
      isLastWizardStep(currentStep),

    validatedSteps,

    // Validation
    errors,
    currentStepErrors,
    formErrors,
    isCurrentStepValid,
    isFormValid,
    validateCurrentStep,
    validateForSubmission,

    // Details
    setName,
    setDescription,
    setDatasetId,

    // Features
    setTargetColumn,
    setExcludedColumns,
    toggleExcludedColumn,

    // Preparation
    setPreprocessingField,
    setSplitField,

    // Models
    setSelectedModels,
    toggleModel,
    setModelHyperparameter,
    resetModelHyperparameters,
    setOptimizationField,

    // Evaluation
    setEvaluationField,
    setCrossValidationField,

    // Navigation
    goToStep,
    nextStep,
    previousStep,

    // Submission and reset
    buildPayload,
    resetForm,
  }
}
