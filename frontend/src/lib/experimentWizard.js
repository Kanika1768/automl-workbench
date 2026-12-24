
import {
  validateExperimentDetails,
  validateFeatureSelection,
  validatePreprocessingConfig,
  validateSplitConfig,
  validateSelectedModels,
  validateHyperparameters,
  validateOptimizationConfig,
  validateEvaluationConfig,
  validateExperimentForm,
  hasValidationErrors,
} from './experimentValidation'


// ============================================================
// Wizard step identifiers
// ============================================================

export const WIZARD_STEP_IDS = Object.freeze({
  DETAILS: 'details',
  FEATURES: 'features',
  PREPARATION: 'preparation',
  MODELS: 'models',
  EVALUATION: 'evaluation',
  REVIEW: 'review',
})


// ============================================================
// Wizard step definitions
// ============================================================

export const EXPERIMENT_WIZARD_STEPS =
  Object.freeze([
    Object.freeze({
      id: WIZARD_STEP_IDS.DETAILS,
      title: 'Experiment details',
      shortTitle: 'Details',
      description:
        'Select a dataset and identify your experiment.',
    }),

    Object.freeze({
      id: WIZARD_STEP_IDS.FEATURES,
      title: 'Feature selection',
      shortTitle: 'Features',
      description:
        'Choose the target variable and input features.',
    }),

    Object.freeze({
      id: WIZARD_STEP_IDS.PREPARATION,
      title: 'Data preparation',
      shortTitle: 'Preparation',
      description:
        'Configure preprocessing and the train-test split.',
    }),

    Object.freeze({
      id: WIZARD_STEP_IDS.MODELS,
      title: 'Model configuration',
      shortTitle: 'Models',
      description:
        'Select classification algorithms and configure hyperparameters.',
    }),

    Object.freeze({
      id: WIZARD_STEP_IDS.EVALUATION,
      title: 'Evaluation strategy',
      shortTitle: 'Evaluation',
      description:
        'Configure model selection, cross-validation and reproducibility.',
    }),

    Object.freeze({
      id: WIZARD_STEP_IDS.REVIEW,
      title: 'Review and save',
      shortTitle: 'Review',
      description:
        'Review and validate the complete experiment configuration.',
    }),
  ])


export const WIZARD_STEP_COUNT =
  EXPERIMENT_WIZARD_STEPS.length


export const FIRST_WIZARD_STEP =
  WIZARD_STEP_IDS.DETAILS


export const LAST_WIZARD_STEP =
  WIZARD_STEP_IDS.REVIEW


// ============================================================
// Step lookup and navigation
// ============================================================

export function getWizardStepIndex(stepId) {
  return EXPERIMENT_WIZARD_STEPS.findIndex(
    (step) => step.id === stepId,
  )
}


export function isValidWizardStep(stepId) {
  return getWizardStepIndex(stepId) !== -1
}


export function getWizardStep(stepId) {
  const index = getWizardStepIndex(stepId)

  return index === -1
    ? null
    : EXPERIMENT_WIZARD_STEPS[index]
}


export function getNextWizardStep(stepId) {
  const index = getWizardStepIndex(stepId)

  if (
    index === -1 ||
    index >= WIZARD_STEP_COUNT - 1
  ) {
    return null
  }

  return EXPERIMENT_WIZARD_STEPS[
    index + 1
  ].id
}


export function getPreviousWizardStep(stepId) {
  const index = getWizardStepIndex(stepId)

  if (index <= 0) {
    return null
  }

  return EXPERIMENT_WIZARD_STEPS[
    index - 1
  ].id
}


export function isFirstWizardStep(stepId) {
  return stepId === FIRST_WIZARD_STEP
}


export function isLastWizardStep(stepId) {
  return stepId === LAST_WIZARD_STEP
}


// ============================================================
// Wizard progress
// ============================================================

export function getWizardProgress(stepId) {
  const index = getWizardStepIndex(stepId)

  if (index === -1) {
    return null
  }

  const currentStep = index + 1

  return {
    currentStep,
    totalSteps: WIZARD_STEP_COUNT,

    percentage: Math.round(
      (currentStep / WIZARD_STEP_COUNT) * 100,
    ),
  }
}


// ============================================================
// Step-specific validation
// ============================================================

export function validateWizardStep(
  stepId,
  form,
  dataset,
) {
  const configuration =
    form?.configuration

  const dataPreparation =
    configuration?.data_preparation

  const training =
    configuration?.training


  switch (stepId) {
    case WIZARD_STEP_IDS.DETAILS:
      return validateExperimentDetails(
        form,
        dataset,
      )


    case WIZARD_STEP_IDS.FEATURES:
      return validateFeatureSelection(
        dataPreparation?.feature_selection,
        dataset?.column_names,
      )


    case WIZARD_STEP_IDS.PREPARATION:
      return {
        ...validatePreprocessingConfig(
          dataPreparation?.preprocessing,
        ),

        ...validateSplitConfig(
          dataPreparation?.split,
        ),
      }


    case WIZARD_STEP_IDS.MODELS:
      return {
        ...validateSelectedModels(
          training?.selected_models,
        ),

        ...validateHyperparameters(
          training?.hyperparameters,
        ),

        ...validateOptimizationConfig(
          training?.optimization,
        ),
      }


    case WIZARD_STEP_IDS.EVALUATION:
      return validateEvaluationConfig(
        training,
      )


    case WIZARD_STEP_IDS.REVIEW:
      return validateExperimentForm(
        form,
        dataset,
      )


    default:
      throw new TypeError(
        'Invalid experiment wizard step.',
      )
  }
}


// ============================================================
// Complete wizard validation
// ============================================================

export function validateAllWizardSteps(
  form,
  dataset,
) {
  const errorsByStep = {}

  for (const step of EXPERIMENT_WIZARD_STEPS) {
    errorsByStep[step.id] =
      validateWizardStep(
        step.id,
        form,
        dataset,
      )
  }

  return errorsByStep
}


export function getFirstInvalidWizardStep(
  form,
  dataset,
) {
  for (const step of EXPERIMENT_WIZARD_STEPS) {
    const errors = validateWizardStep(
      step.id,
      form,
      dataset,
    )

    if (hasValidationErrors(errors)) {
      return step.id
    }
  }

  return null
}


export function isWizardStepValid(
  stepId,
  form,
  dataset,
) {
  return !hasValidationErrors(
    validateWizardStep(
      stepId,
      form,
      dataset,
    ),
  )
}


// ============================================================
// Navigation validation
// ============================================================

export function getWizardNavigationBlocker(
  currentStepId,
  destinationStepId,
  form,
  dataset,
) {
  const currentIndex =
    getWizardStepIndex(currentStepId)

  const destinationIndex =
    getWizardStepIndex(destinationStepId)


  if (
    currentIndex === -1 ||
    destinationIndex === -1
  ) {
    throw new TypeError(
      'Invalid experiment wizard step.',
    )
  }


  // Backward navigation and remaining on
  // the current step are always permitted.

  if (destinationIndex <= currentIndex) {
    return null
  }


  // Every preceding step must be valid
  // before the requested step can be opened.

  for (
    let index = 0;
    index < destinationIndex;
    index += 1
  ) {
    const stepId =
      EXPERIMENT_WIZARD_STEPS[index].id

    const errors = validateWizardStep(
      stepId,
      form,
      dataset,
    )

    if (hasValidationErrors(errors)) {
      return {
        stepId,
        errors,
      }
    }
  }

  return null
}


export function canNavigateToWizardStep(
  currentStepId,
  destinationStepId,
  form,
  dataset,
) {
  return getWizardNavigationBlocker(
    currentStepId,
    destinationStepId,
    form,
    dataset,
  ) === null
}
