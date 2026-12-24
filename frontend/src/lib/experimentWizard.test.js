
import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  WIZARD_STEP_IDS,
  EXPERIMENT_WIZARD_STEPS,
  WIZARD_STEP_COUNT,
  FIRST_WIZARD_STEP,
  LAST_WIZARD_STEP,
  getWizardStepIndex,
  isValidWizardStep,
  getWizardStep,
  getNextWizardStep,
  getPreviousWizardStep,
  isFirstWizardStep,
  isLastWizardStep,
  getWizardProgress,
  validateWizardStep,
  validateAllWizardSteps,
  getFirstInvalidWizardStep,
  isWizardStepValid,
  getWizardNavigationBlocker,
  canNavigateToWizardStep,
} from './experimentWizard'

import {
  createDefaultExperimentForm,
} from './experimentConfig'

import {
  validateExperimentDetails,
  validateFeatureSelection,
  validatePreprocessingConfig,
  validateSplitConfig,
  validateSelectedModels,
  validateHyperparameters,
  validateEvaluationConfig,
  validateExperimentForm,
} from './experimentValidation'

import {
  DATASET_ID,
  makeDataset,
} from '../test/datasetFixtures'


// ============================================================
// Test fixtures
// ============================================================

const STEP_IDS = [
  'details',
  'features',
  'preparation',
  'models',
  'evaluation',
  'review',
]

const STEP_TITLES = [
  'Experiment details',
  'Feature selection',
  'Data preparation',
  'Model configuration',
  'Evaluation strategy',
  'Review and save',
]

const INVALID_STEPS = [
  '',
  'unknown',
  'DETAILS',
  'training',
  'prediction',
  ' details ',
  null,
  undefined,
  0,
  1,
  true,
  false,
  {},
  [],
]


function makeValidForm() {
  const form = createDefaultExperimentForm({
    datasetId: DATASET_ID,
    targetColumn: 'churn',
  })

  form.name = 'Customer churn classification'

  form.description =
    'Compare classification algorithms.'

  return form
}


function makeInvalidForm(stepId) {
  const form = makeValidForm()

  const preparation =
    form.configuration.data_preparation

  const training =
    form.configuration.training

  switch (stepId) {
    case 'details':
      form.name = ''
      break

    case 'features':
      preparation.feature_selection
        .target_column = ''
      break

    case 'preparation':
      preparation.split.test_size = 0.9
      break

    case 'models':
      training.selected_models = []
      break

    case 'evaluation':
      training.cross_validation.n_splits = 1
      break

    case 'review':
      form.configuration.unsupported_option = true
      break

    default:
      throw new TypeError('Invalid test step.')
  }

  return form
}


// ============================================================
// Step definitions
// ============================================================

describe('Experiment wizard definitions', () => {
  it('defines exactly six wizard steps', () => {
    expect(WIZARD_STEP_COUNT).toBe(6)

    expect(
      EXPERIMENT_WIZARD_STEPS,
    ).toHaveLength(6)
  })


  it('defines the expected step identifiers', () => {
    expect(WIZARD_STEP_IDS).toEqual({
      DETAILS: 'details',
      FEATURES: 'features',
      PREPARATION: 'preparation',
      MODELS: 'models',
      EVALUATION: 'evaluation',
      REVIEW: 'review',
    })
  })


  it('preserves the intended step order', () => {
    expect(
      EXPERIMENT_WIZARD_STEPS.map(
        (step) => step.id,
      ),
    ).toEqual(STEP_IDS)
  })


  it('defines the expected step titles', () => {
    expect(
      EXPERIMENT_WIZARD_STEPS.map(
        (step) => step.title,
      ),
    ).toEqual(STEP_TITLES)
  })


  it('defines the correct first step', () => {
    expect(FIRST_WIZARD_STEP).toBe('details')
  })


  it('defines the correct last step', () => {
    expect(LAST_WIZARD_STEP).toBe('review')
  })


  it('does not contain duplicate identifiers', () => {
    const identifiers =
      EXPERIMENT_WIZARD_STEPS.map(
        (step) => step.id,
      )

    expect(
      new Set(identifiers).size,
    ).toBe(WIZARD_STEP_COUNT)
  })


  it('freezes the step identifier collection', () => {
    expect(
      Object.isFrozen(WIZARD_STEP_IDS),
    ).toBe(true)
  })


  it('freezes the step definitions array', () => {
    expect(
      Object.isFrozen(EXPERIMENT_WIZARD_STEPS),
    ).toBe(true)
  })


  it.each(STEP_IDS)(
    'defines immutable and complete metadata for %s',
    (stepId) => {
      const step = getWizardStep(stepId)

      expect(Object.isFrozen(step)).toBe(true)

      expect(step.title.trim()).not.toBe('')

      expect(
        step.shortTitle.trim(),
      ).not.toBe('')

      expect(
        step.description.trim(),
      ).not.toBe('')
    },
  )
})


// ============================================================
// Step lookup
// ============================================================

describe('Experiment wizard step lookup', () => {
  it.each(
    STEP_IDS.map(
      (stepId, index) => [stepId, index],
    ),
  )(
    'returns index for %s',
    (stepId, index) => {
      expect(
        getWizardStepIndex(stepId),
      ).toBe(index)
    },
  )


  it.each(STEP_IDS)(
    'recognizes valid step %s',
    (stepId) => {
      expect(
        isValidWizardStep(stepId),
      ).toBe(true)
    },
  )


  it.each(STEP_IDS)(
    'retrieves metadata for %s',
    (stepId) => {
      const index =
        STEP_IDS.indexOf(stepId)

      expect(
        getWizardStep(stepId),
      ).toBe(
        EXPERIMENT_WIZARD_STEPS[index],
      )
    },
  )


  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'rejects invalid step identifier %j',
    (stepId) => {
      expect(
        getWizardStepIndex(stepId),
      ).toBe(-1)

      expect(
        isValidWizardStep(stepId),
      ).toBe(false)

      expect(
        getWizardStep(stepId),
      ).toBeNull()
    },
  )
})


// ============================================================
// Sequential navigation
// ============================================================

describe('Experiment wizard sequential navigation', () => {
  it.each([
    ['details', 'features'],
    ['features', 'preparation'],
    ['preparation', 'models'],
    ['models', 'evaluation'],
    ['evaluation', 'review'],
    ['review', null],
  ])(
    'returns the next step after %s',
    (stepId, expected) => {
      expect(
        getNextWizardStep(stepId),
      ).toBe(expected)
    },
  )


  it.each([
    ['details', null],
    ['features', 'details'],
    ['preparation', 'features'],
    ['models', 'preparation'],
    ['evaluation', 'models'],
    ['review', 'evaluation'],
  ])(
    'returns the previous step before %s',
    (stepId, expected) => {
      expect(
        getPreviousWizardStep(stepId),
      ).toBe(expected)
    },
  )


  it.each(STEP_IDS)(
    'correctly identifies first-step status for %s',
    (stepId) => {
      expect(
        isFirstWizardStep(stepId),
      ).toBe(stepId === 'details')
    },
  )


  it.each(STEP_IDS)(
    'correctly identifies last-step status for %s',
    (stepId) => {
      expect(
        isLastWizardStep(stepId),
      ).toBe(stepId === 'review')
    },
  )


  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'handles navigation from invalid step %j',
    (stepId) => {
      expect(
        getNextWizardStep(stepId),
      ).toBeNull()

      expect(
        getPreviousWizardStep(stepId),
      ).toBeNull()

      expect(
        isFirstWizardStep(stepId),
      ).toBe(false)

      expect(
        isLastWizardStep(stepId),
      ).toBe(false)
    },
  )
})


// ============================================================
// Progress calculation
// ============================================================

describe('Experiment wizard progress', () => {
  it.each([
    ['details', 1, 17],
    ['features', 2, 33],
    ['preparation', 3, 50],
    ['models', 4, 67],
    ['evaluation', 5, 83],
    ['review', 6, 100],
  ])(
    'calculates progress for %s',
    (stepId, currentStep, percentage) => {
      expect(
        getWizardProgress(stepId),
      ).toEqual({
        currentStep,
        totalSteps: 6,
        percentage,
      })
    },
  )


  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'does not calculate progress for invalid step %j',
    (stepId) => {
      expect(
        getWizardProgress(stepId),
      ).toBeNull()
    },
  )


  it('increases progress consistently across steps', () => {
    const percentages = STEP_IDS.map(
      (stepId) =>
        getWizardProgress(stepId).percentage,
    )

    for (
      let index = 1;
      index < percentages.length;
      index += 1
    ) {
      expect(
        percentages[index],
      ).toBeGreaterThan(
        percentages[index - 1],
      )
    }
  })
})


// ============================================================
// Step-specific validation
// ============================================================

describe('Experiment wizard step validation', () => {
  it.each(STEP_IDS)(
    'accepts valid configuration at %s',
    (stepId) => {
      expect(
        validateWizardStep(
          stepId,
          makeValidForm(),
          makeDataset(),
        ),
      ).toEqual({})
    },
  )


  it.each(STEP_IDS)(
    'rejects invalid configuration at %s',
    (stepId) => {
      const errors = validateWizardStep(
        stepId,
        makeInvalidForm(stepId),
        makeDataset(),
      )

      expect(
        Object.keys(errors).length,
      ).toBeGreaterThan(0)
    },
  )


  it('delegates details validation to the existing validator', () => {
    const form = makeInvalidForm('details')

    const dataset = makeDataset()

    expect(
      validateWizardStep(
        'details',
        form,
        dataset,
      ),
    ).toEqual(
      validateExperimentDetails(
        form,
        dataset,
      ),
    )
  })


  it('delegates feature validation to the existing validator', () => {
    const form = makeInvalidForm('features')

    const dataset = makeDataset()

    expect(
      validateWizardStep(
        'features',
        form,
        dataset,
      ),
    ).toEqual(
      validateFeatureSelection(
        form.configuration.data_preparation
          .feature_selection,
        dataset.column_names,
      ),
    )
  })


  it('combines preprocessing and split validation', () => {
    const form = makeValidForm()

    const preparation =
      form.configuration.data_preparation

    preparation.preprocessing
      .numerical_imputation = 'unsupported'

    preparation.split.test_size = 0.8

    const preprocessingErrors =
      validatePreprocessingConfig(
        preparation.preprocessing,
      )

    const splitErrors =
      validateSplitConfig(
        preparation.split,
      )

    expect(
      Object.keys(preprocessingErrors).length,
    ).toBeGreaterThan(0)

    expect(
      Object.keys(splitErrors).length,
    ).toBeGreaterThan(0)

    expect(
      validateWizardStep(
        'preparation',
        form,
        makeDataset(),
      ),
    ).toEqual({
      ...preprocessingErrors,
      ...splitErrors,
    })
  })


  it('combines model selection and hyperparameter validation', () => {
    const form = makeValidForm()

    const training =
      form.configuration.training

    training.selected_models = []

    training.hyperparameters
      .random_forest.n_estimators = 0

    const selectionErrors =
      validateSelectedModels(
        training.selected_models,
      )

    const parameterErrors =
      validateHyperparameters(
        training.hyperparameters,
      )

    expect(
      Object.keys(selectionErrors).length,
    ).toBeGreaterThan(0)

    expect(
      Object.keys(parameterErrors).length,
    ).toBeGreaterThan(0)

    expect(
      validateWizardStep(
        'models',
        form,
        makeDataset(),
      ),
    ).toEqual({
      ...selectionErrors,
      ...parameterErrors,
    })
  })


  it('delegates evaluation validation to the existing validator', () => {
    const form = makeInvalidForm('evaluation')

    expect(
      validateWizardStep(
        'evaluation',
        form,
        makeDataset(),
      ),
    ).toEqual(
      validateEvaluationConfig(
        form.configuration.training,
      ),
    )
  })


  it('delegates review validation to complete form validation', () => {
    const form = makeInvalidForm('review')

    const dataset = makeDataset()

    expect(
      validateWizardStep(
        'review',
        form,
        dataset,
      ),
    ).toEqual(
      validateExperimentForm(
        form,
        dataset,
      ),
    )
  })


  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'rejects validation of unknown step %j',
    (stepId) => {
      expect(() =>
        validateWizardStep(
          stepId,
          makeValidForm(),
          makeDataset(),
        ),
      ).toThrow(TypeError)
    },
  )
})


// ============================================================
// Validation isolation
// ============================================================

describe('Experiment wizard validation isolation', () => {
  const editableSteps =
    STEP_IDS.slice(0, -1)

  const isolationCases =
    editableSteps.flatMap(
      (invalidStep) =>
        editableSteps
          .filter(
            (stepId) =>
              stepId !== invalidStep,
          )
          .map(
            (validStep) => [
              invalidStep,
              validStep,
            ],
          ),
    )


  it.each(isolationCases)(
    'isolates %s errors from %s validation',
    (invalidStep, validStep) => {
      const form =
        makeInvalidForm(invalidStep)

      const dataset = makeDataset()

      expect(
        isWizardStepValid(
          invalidStep,
          form,
          dataset,
        ),
      ).toBe(false)

      expect(
        validateWizardStep(
          validStep,
          form,
          dataset,
        ),
      ).toEqual({})
    },
  )


  it.each(editableSteps)(
    'detects %s errors during final review',
    (stepId) => {
      expect(
        isWizardStepValid(
          'review',
          makeInvalidForm(stepId),
          makeDataset(),
        ),
      ).toBe(false)
    },
  )


  it('detects unsupported configuration fields during final review', () => {
    const form = makeInvalidForm('review')

    const dataset = makeDataset()

    for (const stepId of editableSteps) {
      expect(
        isWizardStepValid(
          stepId,
          form,
          dataset,
        ),
      ).toBe(true)
    }

    expect(
      isWizardStepValid(
        'review',
        form,
        dataset,
      ),
    ).toBe(false)
  })
})


// ============================================================
// Complete wizard validation
// ============================================================

describe('Experiment wizard complete validation', () => {
  it('returns validation results for all six steps', () => {
    const results = validateAllWizardSteps(
      makeValidForm(),
      makeDataset(),
    )

    expect(
      Object.keys(results),
    ).toEqual(STEP_IDS)
  })


  it('returns empty errors for a valid configuration', () => {
    expect(
      validateAllWizardSteps(
        makeValidForm(),
        makeDataset(),
      ),
    ).toEqual({
      details: {},
      features: {},
      preparation: {},
      models: {},
      evaluation: {},
      review: {},
    })
  })


  it.each(STEP_IDS)(
    'returns the correct first invalid step for %s',
    (stepId) => {
      expect(
        getFirstInvalidWizardStep(
          makeInvalidForm(stepId),
          makeDataset(),
        ),
      ).toBe(stepId)
    },
  )


  it('returns null when every step is valid', () => {
    expect(
      getFirstInvalidWizardStep(
        makeValidForm(),
        makeDataset(),
      ),
    ).toBeNull()
  })


  it('returns the earliest error when multiple steps are invalid', () => {
    const form = makeInvalidForm('models')

    form.name = ''

    form.configuration.data_preparation
      .split.test_size = 0.9

    expect(
      getFirstInvalidWizardStep(
        form,
        makeDataset(),
      ),
    ).toBe('details')
  })


  it('returns independent error objects for each step', () => {
    const results = validateAllWizardSteps(
      makeValidForm(),
      makeDataset(),
    )

    expect(
      new Set(Object.values(results)).size,
    ).toBe(WIZARD_STEP_COUNT)
  })


  it.each(STEP_IDS)(
    'reports valid step status for %s',
    (stepId) => {
      expect(
        isWizardStepValid(
          stepId,
          makeValidForm(),
          makeDataset(),
        ),
      ).toBe(true)
    },
  )


  it.each(STEP_IDS)(
    'reports invalid step status for %s',
    (stepId) => {
      expect(
        isWizardStepValid(
          stepId,
          makeInvalidForm(stepId),
          makeDataset(),
        ),
      ).toBe(false)
    },
  )
})


// ============================================================
// Forward navigation protection
// ============================================================

describe('Experiment wizard forward navigation', () => {
  const forwardCases =
    STEP_IDS.flatMap(
      (currentStep, currentIndex) =>
        STEP_IDS
          .slice(currentIndex + 1)
          .map(
            (destinationStep) => [
              currentStep,
              destinationStep,
            ],
          ),
    )


  it.each(forwardCases)(
    'allows valid navigation from %s to %s',
    (currentStep, destinationStep) => {
      const form = makeValidForm()

      const dataset = makeDataset()

      expect(
        getWizardNavigationBlocker(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toBeNull()

      expect(
        canNavigateToWizardStep(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toBe(true)
    },
  )


  it.each([
    ['details', 'features'],
    ['features', 'preparation'],
    ['preparation', 'models'],
    ['models', 'evaluation'],
    ['evaluation', 'review'],
  ])(
    'blocks advancement from invalid %s to %s',
    (currentStep, destinationStep) => {
      const form =
        makeInvalidForm(currentStep)

      const dataset = makeDataset()

      expect(
        getWizardNavigationBlocker(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toEqual({
        stepId: currentStep,

        errors: validateWizardStep(
          currentStep,
          form,
          dataset,
        ),
      })

      expect(
        canNavigateToWizardStep(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toBe(false)
    },
  )


  it.each(STEP_IDS.slice(0, -1))(
    'prevents bypassing invalid %s by jumping to review',
    (invalidStep) => {
      const form =
        makeInvalidForm(invalidStep)

      const dataset = makeDataset()

      expect(
        getWizardNavigationBlocker(
          'details',
          'review',
          form,
          dataset,
        ),
      ).toEqual({
        stepId: invalidStep,

        errors: validateWizardStep(
          invalidStep,
          form,
          dataset,
        ),
      })
    },
  )


  it('revalidates earlier steps when advancing', () => {
    const form = makeInvalidForm('features')

    expect(
      getWizardNavigationBlocker(
        'evaluation',
        'review',
        form,
        makeDataset(),
      )?.stepId,
    ).toBe('features')
  })


  it('returns the earliest preceding validation blocker', () => {
    const form = makeInvalidForm('models')

    form.name = ''

    expect(
      getWizardNavigationBlocker(
        'details',
        'review',
        form,
        makeDataset(),
      )?.stepId,
    ).toBe('details')
  })


  it('allows opening a step before its own validation passes', () => {
    const form = makeInvalidForm('features')

    expect(
      canNavigateToWizardStep(
        'details',
        'features',
        form,
        makeDataset(),
      ),
    ).toBe(true)
  })


  it('does not validate future steps unnecessarily', () => {
    const form = makeInvalidForm('evaluation')

    expect(
      canNavigateToWizardStep(
        'details',
        'models',
        form,
        makeDataset(),
      ),
    ).toBe(true)
  })


  it('allows opening review to display complete-form errors', () => {
    const form = makeInvalidForm('review')

    const dataset = makeDataset()

    expect(
      canNavigateToWizardStep(
        'evaluation',
        'review',
        form,
        dataset,
      ),
    ).toBe(true)

    expect(
      isWizardStepValid(
        'review',
        form,
        dataset,
      ),
    ).toBe(false)
  })


  it('allows advancement after correcting an invalid configuration', () => {
    const form =
      makeInvalidForm('preparation')

    const dataset = makeDataset()

    expect(
      canNavigateToWizardStep(
        'preparation',
        'models',
        form,
        dataset,
      ),
    ).toBe(false)

    form.configuration.data_preparation
      .split.test_size = 0.2

    expect(
      canNavigateToWizardStep(
        'preparation',
        'models',
        form,
        dataset,
      ),
    ).toBe(true)
  })
})


// ============================================================
// Backward navigation
// ============================================================

describe('Experiment wizard backward navigation', () => {
  const backwardCases =
    STEP_IDS.flatMap(
      (currentStep, currentIndex) =>
        STEP_IDS
          .slice(0, currentIndex)
          .map(
            (destinationStep) => [
              currentStep,
              destinationStep,
            ],
          ),
    )


  it.each(backwardCases)(
    'allows backward navigation from %s to %s despite invalid data',
    (currentStep, destinationStep) => {
      const form =
        makeInvalidForm(currentStep)

      form.name = ''

      const dataset = makeDataset()

      expect(
        getWizardNavigationBlocker(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toBeNull()

      expect(
        canNavigateToWizardStep(
          currentStep,
          destinationStep,
          form,
          dataset,
        ),
      ).toBe(true)
    },
  )


  it.each(STEP_IDS)(
    'allows remaining on invalid step %s',
    (stepId) => {
      expect(
        canNavigateToWizardStep(
          stepId,
          stepId,
          makeInvalidForm(stepId),
          makeDataset(),
        ),
      ).toBe(true)
    },
  )
})


// ============================================================
// Invalid navigation requests
// ============================================================

describe('Experiment wizard invalid navigation', () => {
  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'rejects invalid current step %j',
    (stepId) => {
      expect(() =>
        getWizardNavigationBlocker(
          stepId,
          'review',
          makeValidForm(),
          makeDataset(),
        ),
      ).toThrow(TypeError)
    },
  )


  it.each(
    INVALID_STEPS.map((value) => [value]),
  )(
    'rejects invalid destination step %j',
    (stepId) => {
      expect(() =>
        getWizardNavigationBlocker(
          'details',
          stepId,
          makeValidForm(),
          makeDataset(),
        ),
      ).toThrow(TypeError)
    },
  )


  it('propagates invalid navigation errors through the boolean helper', () => {
    expect(() =>
      canNavigateToWizardStep(
        'details',
        'unknown',
        makeValidForm(),
        makeDataset(),
      ),
    ).toThrow(
      'Invalid experiment wizard step.',
    )
  })
})


// ============================================================
// Dataset-dependent validation
// ============================================================

describe('Experiment wizard dataset requirements', () => {
  it.each([null, undefined])(
    'blocks details validation when dataset metadata is %j',
    (dataset) => {
      expect(
        isWizardStepValid(
          'details',
          makeValidForm(),
          dataset,
        ),
      ).toBe(false)
    },
  )


  it('rejects metadata belonging to a different dataset', () => {
    const dataset = makeDataset({
      id: '123e4567-e89b-12d3-a456-426614174010',
    })

    expect(
      getFirstInvalidWizardStep(
        makeValidForm(),
        dataset,
      ),
    ).toBe('details')
  })


  it('rejects a target absent from the selected dataset', () => {
    const form = makeValidForm()

    form.configuration.data_preparation
      .feature_selection.target_column =
        'unknown_column'

    expect(
      getFirstInvalidWizardStep(
        form,
        makeDataset(),
      ),
    ).toBe('features')
  })


  it('rejects exclusion of every available input feature', () => {
    const form = makeValidForm()

    form.configuration.data_preparation
      .feature_selection.excluded_columns = [
        'age',
        'income',
        'active',
      ]

    expect(
      isWizardStepValid(
        'features',
        form,
        makeDataset(),
      ),
    ).toBe(false)
  })


  it('rejects excluding the target column', () => {
    const form = makeValidForm()

    form.configuration.data_preparation
      .feature_selection.excluded_columns = [
        'churn',
      ]

    expect(
      isWizardStepValid(
        'features',
        form,
        makeDataset(),
      ),
    ).toBe(false)
  })


  it('blocks forward navigation without dataset metadata', () => {
    expect(
      getWizardNavigationBlocker(
        'details',
        'features',
        makeValidForm(),
        null,
      )?.stepId,
    ).toBe('details')
  })
})


// ============================================================
// Data immutability
// ============================================================

describe('Experiment wizard data immutability', () => {
  it.each(STEP_IDS)(
    'does not mutate form or dataset during %s validation',
    (stepId) => {
      const form = makeValidForm()

      const dataset = makeDataset()

      const originalForm =
        structuredClone(form)

      const originalDataset =
        structuredClone(dataset)

      validateWizardStep(
        stepId,
        form,
        dataset,
      )

      expect(form).toEqual(originalForm)

      expect(dataset).toEqual(originalDataset)
    },
  )


  it('does not mutate invalid configurations during complete validation', () => {
    const form = makeInvalidForm('models')

    const dataset = makeDataset()

    const originalForm =
      structuredClone(form)

    const originalDataset =
      structuredClone(dataset)

    validateAllWizardSteps(
      form,
      dataset,
    )

    getFirstInvalidWizardStep(
      form,
      dataset,
    )

    expect(form).toEqual(originalForm)

    expect(dataset).toEqual(originalDataset)
  })


  it('does not mutate configuration while checking navigation', () => {
    const form =
      makeInvalidForm('preparation')

    const dataset = makeDataset()

    const originalForm =
      structuredClone(form)

    const originalDataset =
      structuredClone(dataset)

    getWizardNavigationBlocker(
      'details',
      'review',
      form,
      dataset,
    )

    canNavigateToWizardStep(
      'details',
      'review',
      form,
      dataset,
    )

    expect(form).toEqual(originalForm)

    expect(dataset).toEqual(originalDataset)
  })
})


describe('Optimization wizard validation', () => {
  const path =
    'configuration.training.optimization.n_trials'

  it('blocks forward navigation until optimization is valid', () => {
    const form = makeValidForm()
    const dataset = makeDataset()

    const optimization =
      form.configuration.training.optimization

    optimization.enabled = true
    optimization.n_trials = 31

    const errors = validateWizardStep(
      WIZARD_STEP_IDS.MODELS,
      form,
      dataset,
    )

    expect(errors).toHaveProperty(
      [path],
      expect.any(String),
    )

    expect(
      getWizardNavigationBlocker(
        WIZARD_STEP_IDS.MODELS,
        WIZARD_STEP_IDS.EVALUATION,
        form,
        dataset,
      ),
    ).toEqual({
      stepId: WIZARD_STEP_IDS.MODELS,
      errors,
    })

    expect(
      getFirstInvalidWizardStep(form, dataset),
    ).toBe(WIZARD_STEP_IDS.MODELS)

    optimization.n_trials = 15

    expect(
      getWizardNavigationBlocker(
        WIZARD_STEP_IDS.MODELS,
        WIZARD_STEP_IDS.EVALUATION,
        form,
        dataset,
      ),
    ).toBeNull()
  })

  it('accepts historical configurations without optimization', () => {
    const form = makeValidForm()
    const dataset = makeDataset()

    delete form.configuration.training.optimization

    expect(
      validateWizardStep(
        WIZARD_STEP_IDS.MODELS,
        form,
        dataset,
      ),
    ).toEqual({})

    expect(
      getFirstInvalidWizardStep(form, dataset),
    ).toBeNull()
  })
})
