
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
  WizardProgress,
} from './WizardProgress'

import {
  EXPERIMENT_WIZARD_STEPS,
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

const STEPS = EXPERIMENT_WIZARD_STEPS

const DATASET = makeDataset()

const PROGRESS_CASES = [
  [WIZARD_STEP_IDS.DETAILS, 1, 17],
  [WIZARD_STEP_IDS.FEATURES, 2, 33],
  [WIZARD_STEP_IDS.PREPARATION, 3, 50],
  [WIZARD_STEP_IDS.MODELS, 4, 67],
  [WIZARD_STEP_IDS.EVALUATION, 5, 83],
  [WIZARD_STEP_IDS.REVIEW, 6, 100],
]


function renderProgress(overrides = {}) {
  const props = {
    currentStep: WIZARD_STEP_IDS.DETAILS,
    onStepChange: vi.fn(),
    disabled: false,
    ...overrides,
  }

  const result = render(
    <WizardProgress {...props} />,
  )

  return {
    ...result,
    props,
  }
}


function getNavigation() {
  return screen.getByRole('navigation', {
    name: 'Experiment wizard steps',
  })
}


function getProgressBar() {
  return screen.getByRole('progressbar', {
    name: 'Wizard progress',
  })
}


function getStepButton(stepId) {
  const index = STEPS.findIndex(
    (step) => step.id === stepId,
  )

  const step = STEPS[index]

  return screen.getByRole('button', {
    name: `Step ${index + 1}: ${step.title}`,
  })
}


// ============================================================
// Basic rendering
// ============================================================

describe('WizardProgress rendering', () => {
  it('renders an accessible navigation region', () => {
    renderProgress()

    expect(
      getNavigation(),
    ).toBeInTheDocument()
  })

  it('renders all six wizard steps', () => {
    renderProgress()

    expect(
      within(getNavigation()).getAllByRole(
        'button',
      ),
    ).toHaveLength(6)
  })

  it('renders an ordered list of steps', () => {
    renderProgress()

    const list = within(
      getNavigation(),
    ).getByRole('list')

    expect(list.tagName).toBe('OL')

    expect(
      within(list).getAllByRole('listitem'),
    ).toHaveLength(6)
  })

  it('renders the configuration heading', () => {
    renderProgress()

    expect(
      screen.getByText(
        'Experiment configuration',
        { exact: true },
      ),
    ).toBeInTheDocument()
  })

  it('renders navigation guidance', () => {
    renderProgress()

    expect(
      screen.getByText(
        /Complete the required configuration/,
      ),
    ).toBeInTheDocument()
  })

  it.each(STEPS)(
    'renders the accessible button for $title',
    ({ id }) => {
      renderProgress()

      expect(
        getStepButton(id),
      ).toBeInTheDocument()
    },
  )

  it.each(STEPS)(
    'renders the responsive titles for $title',
    ({ id, title, shortTitle }) => {
      renderProgress()

      const button = getStepButton(id)

      expect(
        within(button).getByText(
          title,
          { exact: true },
        ),
      ).toBeInTheDocument()

      expect(
        within(button).getByText(
          shortTitle,
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )
})


// ============================================================
// Progress calculation
// ============================================================

describe('WizardProgress position calculation', () => {
  it.each(PROGRESS_CASES)(
    'displays the correct position for %s',
    (stepId, position, percentage) => {
      renderProgress({
        currentStep: stepId,
      })

      expect(
        screen.getByText(
          `Step ${position} of 6`,
          { exact: true },
        ),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          `${percentage}%`,
          { exact: true },
        ),
      ).toBeInTheDocument()
    },
  )

  it.each(PROGRESS_CASES)(
    'exposes accessible progress for %s',
    (stepId, position, percentage) => {
      renderProgress({
        currentStep: stepId,
      })

      const progressBar = getProgressBar()

      expect(progressBar).toHaveAttribute(
        'aria-valuemin',
        '0',
      )

      expect(progressBar).toHaveAttribute(
        'aria-valuemax',
        '100',
      )

      expect(progressBar).toHaveAttribute(
        'aria-valuenow',
        String(percentage),
      )

      expect(progressBar).toHaveAttribute(
        'aria-valuetext',
        `Step ${position} of 6`,
      )
    },
  )

  it.each(PROGRESS_CASES)(
    'renders the correct visual width for %s',
    (stepId, _position, percentage) => {
      renderProgress({
        currentStep: stepId,
      })

      expect(
        getProgressBar().firstElementChild,
      ).toHaveStyle({
        width: `${percentage}%`,
      })
    },
  )
})


// ============================================================
// Current, previous and upcoming steps
// ============================================================

describe('WizardProgress step states', () => {
  it.each(PROGRESS_CASES)(
    'identifies %s as the only current step',
    (stepId) => {
      renderProgress({
        currentStep: stepId,
      })

      for (const step of STEPS) {
        const button = getStepButton(
          step.id,
        )

        if (step.id === stepId) {
          expect(button).toHaveAttribute(
            'aria-current',
            'step',
          )
        } else {
          expect(button).not.toHaveAttribute(
            'aria-current',
          )
        }
      }
    },
  )

  it.each(PROGRESS_CASES)(
    'renders correct step states for %s',
    (stepId, position) => {
      renderProgress({
        currentStep: stepId,
      })

      STEPS.forEach((step, index) => {
        const button = getStepButton(
          step.id,
        )

        const stepNumber = index + 1

        const expectedStatus =
          stepNumber === position
            ? 'Current step'
            : stepNumber < position
              ? 'Previous step'
              : 'Upcoming step'

        expect(
          within(button).getByText(
            expectedStatus,
            { exact: true },
          ),
        ).toBeInTheDocument()
      })
    },
  )

  it('does not describe previous steps as completed', () => {
    renderProgress({
      currentStep: WIZARD_STEP_IDS.REVIEW,
    })

    expect(
      screen.getAllByText(
        'Previous step',
        { exact: true },
      ),
    ).toHaveLength(5)

    expect(
      screen.queryByText(
        'Completed',
        { exact: true },
      ),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Navigation callbacks
// ============================================================

describe('WizardProgress navigation', () => {
  it.each(STEPS)(
    'requests navigation to $title',
    ({ id }) => {
      const currentStep =
        id === WIZARD_STEP_IDS.DETAILS
          ? WIZARD_STEP_IDS.REVIEW
          : WIZARD_STEP_IDS.DETAILS

      const { props } = renderProgress({
        currentStep,
      })

      fireEvent.click(
        getStepButton(id),
      )

      expect(
        props.onStepChange,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onStepChange,
      ).toHaveBeenCalledWith(id)
    },
  )

  it.each(STEPS)(
    'ignores clicks on the current step $title',
    ({ id }) => {
      const { props } = renderProgress({
        currentStep: id,
      })

      fireEvent.click(
        getStepButton(id),
      )

      expect(
        props.onStepChange,
      ).not.toHaveBeenCalled()
    },
  )

  it('does not change the controlled step independently', () => {
    const { props } = renderProgress()

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.MODELS,
      ),
    )

    expect(
      props.onStepChange,
    ).toHaveBeenCalledWith(
      WIZARD_STEP_IDS.MODELS,
    )

    expect(
      getStepButton(
        WIZARD_STEP_IDS.DETAILS,
      ),
    ).toHaveAttribute(
      'aria-current',
      'step',
    )

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '17',
    )
  })

  it('uses non-submitting navigation buttons', () => {
    renderProgress()

    for (const step of STEPS) {
      expect(
        getStepButton(step.id),
      ).toHaveAttribute(
        'type',
        'button',
      )
    }
  })

  it('does not submit an enclosing form', () => {
    const onSubmit = vi.fn(
      (event) => event.preventDefault(),
    )

    const onStepChange = vi.fn()

    render(
      <form onSubmit={onSubmit}>
        <WizardProgress
          currentStep={WIZARD_STEP_IDS.DETAILS}
          onStepChange={onStepChange}
        />
      </form>,
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      onStepChange,
    ).toHaveBeenCalledWith(
      WIZARD_STEP_IDS.FEATURES,
    )

    expect(
      onSubmit,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Disabled navigation
// ============================================================

describe('WizardProgress disabled states', () => {
  it.each(STEPS)(
    'disables navigation to $title',
    ({ id }) => {
      renderProgress({
        disabled: true,
      })

      expect(
        getStepButton(id),
      ).toBeDisabled()
    },
  )

  it.each(STEPS)(
    'ignores disabled navigation to $title',
    ({ id }) => {
      const currentStep =
        id === WIZARD_STEP_IDS.DETAILS
          ? WIZARD_STEP_IDS.REVIEW
          : WIZARD_STEP_IDS.DETAILS

      const { props } = renderProgress({
        currentStep,
        disabled: true,
      })

      fireEvent.click(
        getStepButton(id),
      )

      expect(
        props.onStepChange,
      ).not.toHaveBeenCalled()
    },
  )

  it('preserves progress while disabled', () => {
    renderProgress({
      currentStep: WIZARD_STEP_IDS.MODELS,
      disabled: true,
    })

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '67',
    )

    expect(
      getStepButton(
        WIZARD_STEP_IDS.MODELS,
      ),
    ).toHaveAttribute(
      'aria-current',
      'step',
    )
  })

  it('enables navigation by default', () => {
    render(
      <WizardProgress
        currentStep={WIZARD_STEP_IDS.DETAILS}
        onStepChange={vi.fn()}
      />,
    )

    for (const step of STEPS) {
      expect(
        getStepButton(step.id),
      ).toBeEnabled()
    }
  })
})


// ============================================================
// Controlled prop updates
// ============================================================

describe('WizardProgress controlled updates', () => {
  it('updates progress after the current step changes', () => {
    const { rerender, props } =
      renderProgress()

    rerender(
      <WizardProgress
        {...props}
        currentStep={WIZARD_STEP_IDS.EVALUATION}
      />,
    )

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '83',
    )

    expect(
      getStepButton(
        WIZARD_STEP_IDS.EVALUATION,
      ),
    ).toHaveAttribute(
      'aria-current',
      'step',
    )

    expect(
      getStepButton(
        WIZARD_STEP_IDS.DETAILS,
      ),
    ).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('updates progress after backward navigation', () => {
    const { rerender, props } =
      renderProgress({
        currentStep: WIZARD_STEP_IDS.REVIEW,
      })

    rerender(
      <WizardProgress
        {...props}
        currentStep={WIZARD_STEP_IDS.FEATURES}
      />,
    )

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '33',
    )

    expect(
      screen.getAllByText(
        'Upcoming step',
        { exact: true },
      ),
    ).toHaveLength(4)
  })

  it('disables navigation when submission begins', () => {
    const { rerender, props } =
      renderProgress()

    rerender(
      <WizardProgress
        {...props}
        disabled
      />,
    )

    for (const step of STEPS) {
      expect(
        getStepButton(step.id),
      ).toBeDisabled()
    }
  })

  it('restores navigation when submission ends', () => {
    const { rerender, props } =
      renderProgress({
        disabled: true,
      })

    rerender(
      <WizardProgress
        {...props}
        disabled={false}
      />,
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      props.onStepChange,
    ).toHaveBeenCalledWith(
      WIZARD_STEP_IDS.FEATURES,
    )
  })

  it('uses the latest navigation callback', () => {
    const { rerender, props } =
      renderProgress()

    const nextCallback = vi.fn()

    rerender(
      <WizardProgress
        {...props}
        onStepChange={nextCallback}
      />,
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      nextCallback,
    ).toHaveBeenCalledWith(
      WIZARD_STEP_IDS.FEATURES,
    )

    expect(
      props.onStepChange,
    ).not.toHaveBeenCalled()
  })
})


// ============================================================
// Invalid step handling
// ============================================================

describe('WizardProgress invalid step handling', () => {
  it.each([
    ['unknown'],
    [''],
    [null],
    [undefined],
    [0],
    [1],
    [true],
    [{}],
    [[]],
  ])(
    'renders nothing for invalid step %j',
    (currentStep) => {
      const { container } =
        renderProgress({
          currentStep,
        })

      expect(
        container,
      ).toBeEmptyDOMElement()
    },
  )

  it('recovers when a valid step is supplied', () => {
    const { rerender, props } =
      renderProgress({
        currentStep: 'unknown',
      })

    rerender(
      <WizardProgress
        {...props}
        currentStep={WIZARD_STEP_IDS.DETAILS}
      />,
    )

    expect(
      getNavigation(),
    ).toBeInTheDocument()
  })

  it('removes navigation when the step becomes invalid', () => {
    const { rerender, props } =
      renderProgress()

    rerender(
      <WizardProgress
        {...props}
        currentStep="unknown"
      />,
    )

    expect(
      screen.queryByRole('navigation'),
    ).not.toBeInTheDocument()
  })
})


// ============================================================
// Real form hook integration
// ============================================================

function renderIntegratedProgress({
  initialExperiment = null,
  dataset = DATASET,
  disabled = false,
} = {}) {
  let currentState

  function Harness() {
    const state = useExperimentForm({
      initialExperiment,
      dataset,
    })

    currentState = state

    return (
      <WizardProgress
        currentStep={state.currentStep}
        onStepChange={state.goToStep}
        disabled={disabled}
      />
    )
  }

  const result = render(<Harness />)

  return {
    ...result,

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
  })
}


function initializeCompleteForm(harness) {
  initializeDetails(harness)

  harness.update((state) => {
    state.setTargetColumn('churn')
  })
}


// ============================================================
// Real navigation and validation
// ============================================================

describe('WizardProgress real form integration', () => {
  it('starts a new experiment at the details step', () => {
    const harness =
      renderIntegratedProgress()

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '17',
    )
  })

  it('blocks forward navigation with incomplete details', () => {
    const harness =
      renderIntegratedProgress()

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      harness.getState().validatedSteps,
    ).toContain(
      WIZARD_STEP_IDS.DETAILS,
    )
  })

  it('allows navigation after details become valid', () => {
    const harness =
      renderIntegratedProgress()

    initializeDetails(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.FEATURES)

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '33',
    )
  })

  it('redirects forward navigation to the first invalid step', () => {
    const harness =
      renderIntegratedProgress()

    initializeDetails(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.FEATURES)

    expect(
      harness.getState().validatedSteps,
    ).toContain(
      WIZARD_STEP_IDS.FEATURES,
    )
  })

  it('allows a valid configuration to reach review', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '100',
    )
  })

  it.each(STEPS.slice(0, -1))(
    'allows backward navigation to $title',
    ({ id }) => {
      const harness =
        renderIntegratedProgress()

      initializeCompleteForm(harness)

      fireEvent.click(
        getStepButton(
          WIZARD_STEP_IDS.REVIEW,
        ),
      )

      fireEvent.click(
        getStepButton(id),
      )

      expect(
        harness.getState().currentStep,
      ).toBe(id)
    },
  )

  it('preserves form values during navigation', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    const originalForm = structuredClone(
      harness.getState().form,
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.PREPARATION,
      ),
    )

    expect(
      harness.getState().form,
    ).toEqual(originalForm)
  })

  it('blocks review when model configuration becomes invalid', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.setSelectedModels([])
    })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.MODELS)

    expect(
      harness.getState().isFormValid,
    ).toBe(false)
  })

  it('blocks review when evaluation configuration becomes invalid', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.setCrossValidationField(
        'n_splits',
        11,
      )
    })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.EVALUATION)
  })

  it('allows navigation after correcting an invalid configuration', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    harness.update((state) => {
      state.setSelectedModels([])
    })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    harness.update((state) => {
      state.setSelectedModels([
        'random_forest',
      ])
    })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })

  it('prevents navigation while submission is disabled', () => {
    const harness =
      renderIntegratedProgress({
        disabled: true,
      })

    initializeCompleteForm(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)
  })

  it('supports navigation for an existing experiment', () => {
    const harness =
      renderIntegratedProgress({
        initialExperiment: makeExperiment(),
      })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    expect(
      harness.getState().isEditMode,
    ).toBe(true)

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.REVIEW)
  })

  it('does not mark an existing experiment dirty during navigation', () => {
    const harness =
      renderIntegratedProgress({
        initialExperiment: makeExperiment(),
      })

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.FEATURES,
      ),
    )

    expect(
      harness.getState().isDirty,
    ).toBe(false)
  })

  it('resets progress when the form is reset', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    harness.update((state) => {
      state.resetForm()
    })

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '17',
    )
  })

  it('resets progress when the selected dataset changes', () => {
    const harness =
      renderIntegratedProgress()

    initializeCompleteForm(harness)

    fireEvent.click(
      getStepButton(
        WIZARD_STEP_IDS.REVIEW,
      ),
    )

    harness.update((state) => {
      state.setDatasetId(
        '123e4567-e89b-12d3-a456-426614174099',
      )
    })

    expect(
      harness.getState().currentStep,
    ).toBe(WIZARD_STEP_IDS.DETAILS)

    expect(
      harness.getState().form.configuration
        .data_preparation.feature_selection
        .target_column,
    ).toBe('')

    expect(
      getProgressBar(),
    ).toHaveAttribute(
      'aria-valuenow',
      '17',
    )
  })
})
