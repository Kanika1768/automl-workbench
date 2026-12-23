
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'

import {
  WizardNavigation,
} from './WizardNavigation'

import {
  WIZARD_STEP_IDS,
} from '../../../lib/experimentWizard'

import {
  useExperimentForm,
} from '../../../hooks/useExperimentForm'

import {
  makeDataset,
} from '../../../test/datasetFixtures'

import {
  makeExperiment,
} from '../../../test/experimentFixtures'


// ============================================================
// Test fixtures and helpers
// ============================================================

const DATASET = makeDataset()

const NAVIGATION_CASES = [
  {
    label: 'first create step',
    isFirstStep: true,
    isLastStep: false,
    isEditMode: false,
    primaryLabel: 'Continue',
  },
  {
    label: 'intermediate create step',
    isFirstStep: false,
    isLastStep: false,
    isEditMode: false,
    primaryLabel: 'Continue',
  },
  {
    label: 'final create step',
    isFirstStep: false,
    isLastStep: true,
    isEditMode: false,
    primaryLabel: 'Create experiment',
  },
  {
    label: 'first edit step',
    isFirstStep: true,
    isLastStep: false,
    isEditMode: true,
    primaryLabel: 'Continue',
  },
  {
    label: 'intermediate edit step',
    isFirstStep: false,
    isLastStep: false,
    isEditMode: true,
    primaryLabel: 'Continue',
  },
  {
    label: 'final edit step',
    isFirstStep: false,
    isLastStep: true,
    isEditMode: true,
    primaryLabel: 'Save changes',
  },
]


function renderNavigation(overrides = {}) {
  const props = {
    isFirstStep: false,
    isLastStep: false,
    isEditMode: false,

    onBack: vi.fn(),
    onContinue: vi.fn(),
    onCancel: vi.fn(),
    onSubmit: vi.fn(),

    disabled: false,
    submitting: false,

    ...overrides,
  }

  const result = render(
    <WizardNavigation {...props} />,
  )

  return {
    ...result,
    props,
  }
}


function getNavigation() {
  return screen.getByRole('navigation', {
    name: 'Experiment wizard navigation',
  })
}


function getButton(name) {
  return within(
    getNavigation(),
  ).getByRole('button', {
    name,
    exact: true,
  })
}


function getAllButtons() {
  return within(
    getNavigation(),
  ).getAllByRole('button')
}


function expectNoCallbacks(props) {
  expect(
    props.onBack,
  ).not.toHaveBeenCalled()

  expect(
    props.onContinue,
  ).not.toHaveBeenCalled()

  expect(
    props.onCancel,
  ).not.toHaveBeenCalled()

  expect(
    props.onSubmit,
  ).not.toHaveBeenCalled()
}


// ============================================================
// Basic rendering and accessibility
// ============================================================

describe('WizardNavigation rendering', () => {
  it('renders an accessible navigation region', () => {
    renderNavigation()

    expect(
      getNavigation(),
    ).toBeInTheDocument()
  })

  it('renders exactly three navigation buttons', () => {
    renderNavigation()

    expect(
      getAllButtons(),
    ).toHaveLength(3)
  })

  it('renders the Cancel button', () => {
    renderNavigation()

    expect(
      getButton('Cancel'),
    ).toBeInTheDocument()
  })

  it('renders the Back button', () => {
    renderNavigation()

    expect(
      getButton('Back'),
    ).toBeInTheDocument()
  })

  it('renders Continue by default', () => {
    renderNavigation()

    expect(
      getButton('Continue'),
    ).toBeInTheDocument()
  })

  it('uses non-submitting buttons', () => {
    renderNavigation()

    for (const button of getAllButtons()) {
      expect(button).toHaveAttribute(
        'type',
        'button',
      )
    }
  })

  it('enables all buttons on an intermediate step', () => {
    renderNavigation()

    for (const button of getAllButtons()) {
      expect(button).toBeEnabled()
    }
  })

  it('does not invoke callbacks during rendering', () => {
    const { props } = renderNavigation()

    expectNoCallbacks(props)
  })
})


// ============================================================
// Step boundaries and mode-specific labels
// ============================================================

describe('WizardNavigation step boundaries', () => {
  it.each(NAVIGATION_CASES)(
    'renders the correct primary action for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
      primaryLabel,
    }) => {
      renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      expect(
        getButton(primaryLabel),
      ).toBeEnabled()
    },
  )

  it.each(NAVIGATION_CASES)(
    'renders the correct Back state for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      if (isFirstStep) {
        expect(
          getButton('Back'),
        ).toBeDisabled()
      } else {
        expect(
          getButton('Back'),
        ).toBeEnabled()
      }
    },
  )

  it.each(NAVIGATION_CASES)(
    'allows cancellation for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      expect(
        getButton('Cancel'),
      ).toBeEnabled()
    },
  )

  it('does not display Continue on the final step', () => {
    renderNavigation({
      isLastStep: true,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Continue',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not display Create experiment in edit mode', () => {
    renderNavigation({
      isLastStep: true,
      isEditMode: true,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Create experiment',
      }),
    ).not.toBeInTheDocument()
  })

  it('does not display Save changes in create mode', () => {
    renderNavigation({
      isLastStep: true,
    })

    expect(
      screen.queryByRole('button', {
        name: 'Save changes',
      }),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Navigation callbacks
// ============================================================

describe('WizardNavigation callbacks', () => {
  it.each(NAVIGATION_CASES)(
    'dispatches the correct primary action for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
      primaryLabel,
    }) => {
      const { props } = renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      fireEvent.click(
        getButton(primaryLabel),
      )

      if (isLastStep) {
        expect(
          props.onSubmit,
        ).toHaveBeenCalledTimes(1)

        expect(
          props.onContinue,
        ).not.toHaveBeenCalled()
      } else {
        expect(
          props.onContinue,
        ).toHaveBeenCalledTimes(1)

        expect(
          props.onSubmit,
        ).not.toHaveBeenCalled()
      }

      expect(
        props.onBack,
      ).not.toHaveBeenCalled()

      expect(
        props.onCancel,
      ).not.toHaveBeenCalled()
    },
  )

  it.each(NAVIGATION_CASES)(
    'dispatches cancellation for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      const { props } = renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      fireEvent.click(
        getButton('Cancel'),
      )

      expect(
        props.onCancel,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onBack,
      ).not.toHaveBeenCalled()

      expect(
        props.onContinue,
      ).not.toHaveBeenCalled()

      expect(
        props.onSubmit,
      ).not.toHaveBeenCalled()
    },
  )

  it.each(NAVIGATION_CASES)(
    'handles backward navigation for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      const { props } = renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
      })

      fireEvent.click(
        getButton('Back'),
      )

      expect(
        props.onBack,
      ).toHaveBeenCalledTimes(
        isFirstStep ? 0 : 1,
      )

      expect(
        props.onContinue,
      ).not.toHaveBeenCalled()

      expect(
        props.onSubmit,
      ).not.toHaveBeenCalled()

      expect(
        props.onCancel,
      ).not.toHaveBeenCalled()
    },
  )

  it('does not independently change the active step', () => {
    const { props } = renderNavigation()

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      props.onContinue,
    ).toHaveBeenCalledTimes(1)

    expect(
      getButton('Continue'),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Disabled and submitting states
// ============================================================

describe('WizardNavigation interaction protection', () => {
  it.each(NAVIGATION_CASES)(
    'disables every button for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
        disabled: true,
      })

      for (const button of getAllButtons()) {
        expect(button).toBeDisabled()
      }
    },
  )

  it.each(NAVIGATION_CASES)(
    'ignores disabled actions for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      const { props } = renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
        disabled: true,
      })

      for (const button of getAllButtons()) {
        fireEvent.click(button)
      }

      expectNoCallbacks(props)
    },
  )

  it.each(NAVIGATION_CASES)(
    'disables interactions during submission for $label',
    ({
      isFirstStep,
      isLastStep,
      isEditMode,
    }) => {
      const { props } = renderNavigation({
        isFirstStep,
        isLastStep,
        isEditMode,
        submitting: true,
      })

      for (const button of getAllButtons()) {
        expect(button).toBeDisabled()

        fireEvent.click(button)
      }

      expectNoCallbacks(props)
    },
  )

  it('displays the creation loading label', () => {
    renderNavigation({
      isLastStep: true,
      submitting: true,
    })

    expect(
      getButton('Creating experiment...'),
    ).toBeDisabled()
  })

  it('displays the update loading label', () => {
    renderNavigation({
      isLastStep: true,
      isEditMode: true,
      submitting: true,
    })

    expect(
      getButton('Saving changes...'),
    ).toBeDisabled()
  })

  it('exposes the creation loading state accessibly', () => {
    renderNavigation({
      isLastStep: true,
      submitting: true,
    })

    expect(
      getButton('Creating experiment...'),
    ).toHaveAttribute(
      'aria-busy',
      'true',
    )
  })

  it('exposes the update loading state accessibly', () => {
    renderNavigation({
      isLastStep: true,
      isEditMode: true,
      submitting: true,
    })

    expect(
      getButton('Saving changes...'),
    ).toHaveAttribute(
      'aria-busy',
      'true',
    )
  })

  it('does not display a saving indicator on intermediate steps', () => {
    renderNavigation({
      submitting: true,
    })

    const button = getButton('Continue')

    expect(button).toBeDisabled()

    expect(button).not.toHaveAttribute(
      'aria-busy',
    )
  })

  it('does not display a loading indicator when only disabled', () => {
    renderNavigation({
      isLastStep: true,
      disabled: true,
    })

    const button = getButton(
      'Create experiment',
    )

    expect(button).toBeDisabled()

    expect(button).not.toHaveAttribute(
      'aria-busy',
    )
  })

  it('preserves loading when disabled and submitting', () => {
    renderNavigation({
      isLastStep: true,
      disabled: true,
      submitting: true,
    })

    expect(
      getButton('Creating experiment...'),
    ).toHaveAttribute(
      'aria-busy',
      'true',
    )
  })
})


// ============================================================
// Native form safety
// ============================================================

describe('WizardNavigation native form safety', () => {
  it.each([
    ['Cancel', false],
    ['Back', false],
    ['Continue', false],
    ['Create experiment', true],
  ])(
    'does not submit an enclosing form through %s',
    (buttonName, isLastStep) => {
      const onNativeSubmit = vi.fn(
        (event) => event.preventDefault(),
      )

      const callbacks = {
        onBack: vi.fn(),
        onContinue: vi.fn(),
        onCancel: vi.fn(),
        onSubmit: vi.fn(),
      }

      render(
        <form onSubmit={onNativeSubmit}>
          <WizardNavigation
            {...callbacks}
            isLastStep={isLastStep}
          />
        </form>,
      )

      fireEvent.click(
        getButton(buttonName),
      )

      expect(
        onNativeSubmit,
      ).not.toHaveBeenCalled()

      const expectedCallback = {
        Cancel: callbacks.onCancel,
        Back: callbacks.onBack,
        Continue: callbacks.onContinue,
        'Create experiment': callbacks.onSubmit,
      }[buttonName]

      expect(
        expectedCallback,
      ).toHaveBeenCalledTimes(1)
    },
  )
})


// ============================================================
// Controlled prop updates
// ============================================================

describe('WizardNavigation controlled updates', () => {
  it('enables Back after leaving the first step', () => {
    const { props, rerender } =
      renderNavigation({
        isFirstStep: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        isFirstStep={false}
      />,
    )

    expect(
      getButton('Back'),
    ).toBeEnabled()
  })

  it('disables Back after returning to the first step', () => {
    const { props, rerender } =
      renderNavigation()

    rerender(
      <WizardNavigation
        {...props}
        isFirstStep
      />,
    )

    expect(
      getButton('Back'),
    ).toBeDisabled()
  })

  it('changes Continue to Create experiment on the final step', () => {
    const { props, rerender } =
      renderNavigation()

    rerender(
      <WizardNavigation
        {...props}
        isLastStep
      />,
    )

    expect(
      getButton('Create experiment'),
    ).toBeInTheDocument()
  })

  it('changes the submission label when edit mode changes', () => {
    const { props, rerender } =
      renderNavigation({
        isLastStep: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        isEditMode
      />,
    )

    expect(
      getButton('Save changes'),
    ).toBeInTheDocument()
  })

  it('restores Continue when leaving the final step', () => {
    const { props, rerender } =
      renderNavigation({
        isLastStep: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        isLastStep={false}
      />,
    )

    expect(
      getButton('Continue'),
    ).toBeInTheDocument()
  })

  it('disables controls when submission begins', () => {
    const { props, rerender } =
      renderNavigation({
        isLastStep: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        submitting
      />,
    )

    for (const button of getAllButtons()) {
      expect(button).toBeDisabled()
    }
  })

  it('restores controls when submission ends', () => {
    const { props, rerender } =
      renderNavigation({
        isLastStep: true,
        submitting: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        submitting={false}
      />,
    )

    for (const button of getAllButtons()) {
      expect(button).toBeEnabled()
    }

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      props.onSubmit,
    ).toHaveBeenCalledTimes(1)
  })

  it('restores controls when disabled is removed', () => {
    const { props, rerender } =
      renderNavigation({
        disabled: true,
      })

    rerender(
      <WizardNavigation
        {...props}
        disabled={false}
      />,
    )

    for (const button of getAllButtons()) {
      expect(button).toBeEnabled()
    }
  })

  it.each([
    ['onBack', 'Back', false],
    ['onCancel', 'Cancel', false],
    ['onContinue', 'Continue', false],
    ['onSubmit', 'Create experiment', true],
  ])(
    'uses the latest %s callback',
    (callbackName, buttonName, isLastStep) => {
      const { props, rerender } =
        renderNavigation({
          isLastStep,
        })

      const nextCallback = vi.fn()

      rerender(
        <WizardNavigation
          {...props}
          {...{
            [callbackName]: nextCallback,
          }}
        />,
      )

      fireEvent.click(
        getButton(buttonName),
      )

      expect(
        nextCallback,
      ).toHaveBeenCalledTimes(1)

      expect(
        props[callbackName],
      ).not.toHaveBeenCalled()
    },
  )
})


// ============================================================
// Real form hook integration harness
// ============================================================

function renderIntegratedNavigation({
  initialExperiment = null,
  dataset = DATASET,
  disabled = false,
  submitting = false,
} = {}) {
  let currentState

  const onCancel = vi.fn()
  const onSave = vi.fn()


  function Harness() {
    const state = useExperimentForm({
      initialExperiment,
      dataset,
    })

    currentState = state


    function handleSubmit() {
      if (!state.validateForSubmission()) {
        return
      }

      onSave(
        state.buildPayload(),
      )
    }


    return (
      <WizardNavigation
        isFirstStep={state.isFirstStep}
        isLastStep={state.isLastStep}
        isEditMode={state.isEditMode}
        onBack={state.previousStep}
        onContinue={state.nextStep}
        onCancel={onCancel}
        onSubmit={handleSubmit}
        disabled={disabled}
        submitting={submitting}
      />
    )
  }

  const result = render(<Harness />)

  return {
    ...result,

    onCancel,
    onSave,

    getState: () => currentState,

    update: (callback) => {
      act(() => {
        callback(currentState)
      })
    },
  }
}


function initializeDetails(harness) {
  harness.update((state) => {
    state.setDatasetId(DATASET.id)
    state.setName('Customer churn classification')
    state.setDescription('Compare classification models.')
  })
}


function initializeCompleteForm(harness) {
  initializeDetails(harness)

  harness.update((state) => {
    state.setTargetColumn('churn')
  })
}


function openReview(harness) {
  harness.update((state) => {
    expect(
      state.goToStep(WIZARD_STEP_IDS.REVIEW),
    ).toBe(true)
  })
}


// ============================================================
// Real navigation and validation integration
// ============================================================

describe('WizardNavigation real form integration', () => {
  it('starts a new experiment at the first step', () => {
    const harness =
      renderIntegratedNavigation()

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      getButton('Back'),
    ).toBeDisabled()
  })

  it('blocks Continue when experiment details are incomplete', () => {
    const harness =
      renderIntegratedNavigation()

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      harness.getState().validatedSteps,
    ).toContain(WIZARD_STEP_IDS.DETAILS)

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()
  })

  it('continues after experiment details become valid', () => {
    const harness =
      renderIntegratedNavigation()

    initializeDetails(harness)

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.FEATURES)

    expect(
      getButton('Back'),
    ).toBeEnabled()
  })

  it('blocks Continue when the target is missing', () => {
    const harness =
      renderIntegratedNavigation()

    initializeDetails(harness)

    fireEvent.click(
      getButton('Continue'),
    )

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.FEATURES)

    expect(
      harness.getState().validatedSteps,
    ).toContain(WIZARD_STEP_IDS.FEATURES)
  })

  it('continues after selecting a valid target', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    fireEvent.click(
      getButton('Continue'),
    )

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.PREPARATION)
  })

  it('navigates through all six steps sequentially', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    const destinations = [
      WIZARD_STEP_IDS.FEATURES,
      WIZARD_STEP_IDS.PREPARATION,
      WIZARD_STEP_IDS.MODELS,
      WIZARD_STEP_IDS.EVALUATION,
      WIZARD_STEP_IDS.REVIEW,
    ]

    for (const destination of destinations) {
      fireEvent.click(
        getButton('Continue'),
      )

      expect(
        harness.getState().currentStep,
      ).toBe(destination)
    }

    expect(
      getButton('Create experiment'),
    ).toBeInTheDocument()

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()
  })

  it('navigates backward through all six steps', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    const destinations = [
      WIZARD_STEP_IDS.EVALUATION,
      WIZARD_STEP_IDS.MODELS,
      WIZARD_STEP_IDS.PREPARATION,
      WIZARD_STEP_IDS.FEATURES,
      WIZARD_STEP_IDS.DETAILS,
    ]

    for (const destination of destinations) {
      fireEvent.click(
        getButton('Back'),
      )

      expect(
        harness.getState().currentStep,
      ).toBe(destination)
    }

    expect(
      getButton('Back'),
    ).toBeDisabled()
  })

  it('preserves configuration during backward navigation', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    const originalForm = structuredClone(
      harness.getState().form,
    )

    fireEvent.click(
      getButton('Back'),
    )

    expect(
      harness.getState().form,
    ).toEqual(originalForm)
  })

  it('blocks navigation with an invalid split configuration', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.goToStep(
        WIZARD_STEP_IDS.PREPARATION,
      )
    })

    harness.update((state) => {
      state.setSplitField(
        'test_size',
        0.9,
      )
    })

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.PREPARATION)
  })

  it('blocks navigation when no algorithms are selected', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.goToStep(
        WIZARD_STEP_IDS.MODELS,
      )
    })

    harness.update((state) => {
      state.setSelectedModels([])
    })

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.MODELS)
  })

  it('blocks navigation with invalid evaluation settings', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.goToStep(
        WIZARD_STEP_IDS.EVALUATION,
      )
    })

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.EVALUATION)
  })

  it('allows navigation after correcting evaluation settings', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.goToStep(
        WIZARD_STEP_IDS.EVALUATION,
      )
    })

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    fireEvent.click(
      getButton('Continue'),
    )

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        5,
      )
    })

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })

  it('delegates cancellation without modifying form values', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    const originalForm = structuredClone(
      harness.getState().form,
    )

    fireEvent.click(
      getButton('Cancel'),
    )

    expect(
      harness.onCancel,
    ).toHaveBeenCalledTimes(1)

    expect(
      harness.getState().form,
    ).toEqual(originalForm)

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()
  })

  it('prevents navigation when globally disabled', () => {
    const harness =
      renderIntegratedNavigation({
        disabled: true,
      })

    initializeCompleteForm(harness)

    fireEvent.click(
      getButton('Continue'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)
  })

  it('preserves the saved configuration during edit navigation', () => {
    const harness =
      renderIntegratedNavigation({
        initialExperiment: makeExperiment(),
      })

    fireEvent.click(
      getButton('Continue'),
    )

    fireEvent.click(
      getButton('Back'),
    )

    expect(
      harness.getState().isDirty,
    ).toBe(false)
  })
})


// ============================================================
// Validated submission integration
// ============================================================

describe('WizardNavigation real submission integration', () => {
  it('submits a complete validated creation payload', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      harness.onSave,
    ).toHaveBeenCalledTimes(1)

    expect(
      harness.onSave,
    ).toHaveBeenCalledWith({
      dataset_id: DATASET.id,
      name: 'Customer churn classification',
      description: 'Compare classification models.',
      configuration:
        harness.getState().form.configuration,
    })
  })

  it('submits a validated update payload without dataset identity', () => {
    const harness =
      renderIntegratedNavigation({
        initialExperiment: makeExperiment(),
      })

    harness.update((state) => {
      state.setName('Updated experiment')
    })

    openReview(harness)

    fireEvent.click(
      getButton('Save changes'),
    )

    expect(
      harness.onSave,
    ).toHaveBeenCalledTimes(1)

    const payload =
      harness.onSave.mock.calls[0][0]

    expect(payload).toEqual({
      name: 'Updated experiment',
      description:
        harness.getState().form.description,
      configuration:
        harness.getState().form.configuration,
    })

    expect(payload).not.toHaveProperty(
      'dataset_id',
    )
  })

  it('normalizes metadata before submitting', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.setName('  Churn experiment  ')
      state.setDescription('   ')
    })

    openReview(harness)

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      harness.onSave,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Churn experiment',
        description: null,
      }),
    )
  })

  it('blocks submission if configuration becomes invalid on review', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    harness.update((state) => {
      state.setSelectedModels([])
    })

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.MODELS)
  })

  it('redirects invalid submission to the first invalid step', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    harness.update((state) => {
      state.setName('')

      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      harness.getState().validatedSteps,
    ).toContain(WIZARD_STEP_IDS.DETAILS)
  })

  it('allows submission after correcting invalid configuration', () => {
    const harness =
      renderIntegratedNavigation()

    initializeCompleteForm(harness)
    openReview(harness)

    harness.update((state) => {
      state.setSelectedModels([])
    })

    fireEvent.click(
      getButton('Create experiment'),
    )

    harness.update((state) => {
      state.setSelectedModels([
        'random_forest',
      ])
    })

    openReview(harness)

    fireEvent.click(
      getButton('Create experiment'),
    )

    expect(
      harness.onSave,
    ).toHaveBeenCalledTimes(1)
  })

  it('prevents creation while submission is pending', () => {
    const harness =
      renderIntegratedNavigation({
        submitting: true,
      })

    initializeCompleteForm(harness)
    openReview(harness)

    fireEvent.click(
      getButton('Creating experiment...'),
    )

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })

  it('prevents updates while submission is pending', () => {
    const harness =
      renderIntegratedNavigation({
        initialExperiment: makeExperiment(),
        submitting: true,
      })

    openReview(harness)

    fireEvent.click(
      getButton('Saving changes...'),
    )

    expect(
      harness.onSave,
    ).not.toHaveBeenCalled()
  })

  it('prevents cancellation while submission is pending', () => {
    const harness =
      renderIntegratedNavigation({
        submitting: true,
      })

    initializeCompleteForm(harness)
    openReview(harness)

    fireEvent.click(
      getButton('Cancel'),
    )

    expect(
      harness.onCancel,
    ).not.toHaveBeenCalled()
  })

  it('prevents backward navigation while submission is pending', () => {
    const harness =
      renderIntegratedNavigation({
        submitting: true,
      })

    initializeCompleteForm(harness)
    openReview(harness)

    fireEvent.click(
      getButton('Back'),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })
})
