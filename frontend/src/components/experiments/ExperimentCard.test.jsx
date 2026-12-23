
import {
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  render,
  screen,
  within,
} from '@testing-library/react'

import userEvent from '@testing-library/user-event'

import {
  ExperimentCard,
} from './ExperimentCard'

import {
  makeExperiment,
  makeExperimentConfiguration,
  SECOND_EXPERIMENT_ID,
} from '../../test/experimentFixtures'

import {
  formatDate,
} from '../../lib/formatters'


// ============================================================
// Test helpers
// ============================================================

function renderCard(
  experiment = makeExperiment(),
  overrides = {},
) {
  const props = {
    experiment,

    onView: vi.fn(),

    onEdit: vi.fn(),

    onDelete: vi.fn(),

    disabled: false,

    ...overrides,
  }

  const rendered = render(
    <ExperimentCard {...props} />,
  )

  return {
    ...rendered,
    props,
    experiment,
  }
}


function makeConfiguredExperiment(
  configure,
  overrides = {},
) {
  const configuration =
    makeExperimentConfiguration()

  configure(configuration)

  return makeExperiment({
    configuration,
    ...overrides,
  })
}


function getAlgorithmsList() {
  return screen.getByRole('list', {
    name: 'Selected algorithms',
  })
}


function getActionButton(
  action,
  experiment = makeExperiment(),
) {
  return screen.getByRole('button', {
    name: `${action} experiment ${experiment.name}`,
  })
}


// ============================================================
// Experiment information
// ============================================================

describe('Experiment card information', () => {
  it('renders the experiment name', () => {
    const experiment = makeExperiment()

    renderCard(experiment)

    expect(
      screen.getByRole('heading', {
        name: experiment.name,
        level: 3,
      }),
    ).toBeInTheDocument()
  })


  it('renders the experiment description', () => {
    const experiment = makeExperiment()

    renderCard(experiment)

    expect(
      screen.getByText(experiment.description),
    ).toBeInTheDocument()
  })


  it('identifies the experiment as classification', () => {
    renderCard()

    expect(
      screen.getByText('Classification', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })


  it.each([
    null,
    undefined,
    '',
    '   ',
    '\n\t',
  ])(
    'provides a fallback for an empty description: %s',
    (description) => {
      renderCard(
        makeExperiment({ description }),
      )

      expect(
        screen.getByText(
          'No description provided.',
        ),
      ).toBeInTheDocument()
    },
  )


  it('renders a custom experiment name', () => {
    renderCard(
      makeExperiment({
        name: 'Loan approval prediction',
      }),
    )

    expect(
      screen.getByRole('heading', {
        name: 'Loan approval prediction',
      }),
    ).toBeInTheDocument()
  })


  it('renders multiline descriptions', () => {
    renderCard(
      makeExperiment({
        description:
          'First configuration.\nSecond configuration.',
      }),
    )

    expect(
      screen.getByText(
        'First configuration. Second configuration.',
      ),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Target variable
// ============================================================

describe('Experiment card target variable', () => {
  it('renders the configured target variable', () => {
    renderCard()

    expect(
      screen.getByText('Target variable'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('churn', {
        exact: true,
      }),
    ).toBeInTheDocument()
  })


  it.each([
    'approved',
    'purchased',
    'customer_status',
    'Target Column',
    'target.variable',
  ])(
    'renders the exact target column name: %s',
    (targetColumn) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.data_preparation
              .feature_selection.target_column =
                targetColumn
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText(targetColumn, {
          exact: true,
        }),
      ).toBeInTheDocument()
    },
  )


  it('provides a fallback when the target is unavailable', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.data_preparation
            .feature_selection.target_column = null
        },
      )

    renderCard(experiment)

    expect(
      screen.getByText('—'),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Model selection
// ============================================================

describe('Experiment card model selection', () => {
  const MODEL_CASES = [
    [
      'logistic_regression',
      'Logistic Regression',
    ],
    [
      'knn',
      'K-Nearest Neighbors',
    ],
    [
      'decision_tree',
      'Decision Tree',
    ],
    [
      'random_forest',
      'Random Forest',
    ],
    [
      'svm',
      'Support Vector Machine',
    ],
  ]


  it('renders all five default classification models', () => {
    renderCard()

    const list = getAlgorithmsList()

    expect(
      within(list).getAllByRole('listitem'),
    ).toHaveLength(5)

    for (const [, label] of MODEL_CASES) {
      expect(
        within(list).getByText(label),
      ).toBeInTheDocument()
    }

    expect(
      screen.getByText('5 algorithms'),
    ).toBeInTheDocument()
  })


  it.each(MODEL_CASES)(
    'renders the selected model %s',
    (model, label) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training.selected_models =
              [model]
          },
        )

      renderCard(experiment)

      const list = getAlgorithmsList()

      expect(
        within(list).getAllByRole('listitem'),
      ).toHaveLength(1)

      expect(
        within(list).getByText(label),
      ).toBeInTheDocument()

      expect(
        screen.getByText('1 algorithm'),
      ).toBeInTheDocument()
    },
  )


  it('renders only the selected subset of models', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.training.selected_models = [
            'random_forest',
            'svm',
          ]
        },
      )

    renderCard(experiment)

    const list = getAlgorithmsList()

    expect(
      within(list).getAllByRole('listitem'),
    ).toHaveLength(2)

    expect(
      within(list).getByText('Random Forest'),
    ).toBeInTheDocument()

    expect(
      within(list).getByText(
        'Support Vector Machine',
      ),
    ).toBeInTheDocument()

    expect(
      within(list).queryByText(
        'Logistic Regression',
      ),
    ).not.toBeInTheDocument()

    expect(
      screen.getByText('2 algorithms'),
    ).toBeInTheDocument()
  })


  it('preserves the configured algorithm order', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.training.selected_models = [
            'svm',
            'knn',
            'random_forest',
          ]
        },
      )

    renderCard(experiment)

    const items = within(
      getAlgorithmsList(),
    ).getAllByRole('listitem')

    expect(
      items.map((item) => item.textContent),
    ).toEqual([
      'Support Vector Machine',
      'K-Nearest Neighbors',
      'Random Forest',
    ])
  })


  it('provides a fallback for an unknown model', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.training.selected_models = [
            'unsupported_model',
          ]
        },
      )

    renderCard(experiment)

    expect(
      within(
        getAlgorithmsList(),
      ).getByText('Unknown model'),
    ).toBeInTheDocument()
  })


  it.each([
    [[]],
    [null],
    [undefined],
    ['random_forest'],
    [123],
    [{}],
  ])(
    'handles unavailable model selections: %s',
    (selectedModels) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training.selected_models =
              selectedModels
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('0 algorithms'),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          'No algorithms available.',
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByRole('list', {
          name: 'Selected algorithms',
        }),
      ).not.toBeInTheDocument()
    },
  )
})


// ============================================================
// Evaluation metrics
// ============================================================

describe('Experiment card selection metric', () => {
  it.each([
    ['accuracy', 'Accuracy'],
    ['precision_macro', 'Macro Precision'],
    ['recall_macro', 'Macro Recall'],
    ['f1_macro', 'Macro F1'],
    ['f1_weighted', 'Weighted F1'],
    ['balanced_accuracy', 'Balanced Accuracy'],
  ])(
    'renders metric %s',
    (metric, label) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training.selection_metric =
              metric
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('Selection metric'),
      ).toBeInTheDocument()

      expect(
        screen.getByText(label, {
          exact: true,
        }),
      ).toBeInTheDocument()
    },
  )


  it.each([
    null,
    undefined,
    '',
    'unsupported_metric',
  ])(
    'provides a fallback for an unknown metric: %s',
    (metric) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training.selection_metric =
              metric
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('Unknown metric'),
      ).toBeInTheDocument()
    },
  )
})


// ============================================================
// Cross-validation
// ============================================================

describe('Experiment card cross-validation', () => {
  it.each([
    2, 3, 4, 5, 6, 7, 8, 9, 10,
  ])(
    'renders %i cross-validation folds',
    (folds) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training
              .cross_validation.n_splits = folds
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('Cross-validation'),
      ).toBeInTheDocument()

      expect(
        screen.getByText(`${folds} folds`),
      ).toBeInTheDocument()
    },
  )


  it.each([
    0,
    1,
    11,
    -1,
    2.5,
    '5',
    NaN,
    Infinity,
    -Infinity,
    null,
    undefined,
    true,
    {},
    [],
  ].map((value) => [value]))(
    'handles an invalid fold count: %s',
    (folds) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.training
              .cross_validation.n_splits = folds
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('—'),
      ).toBeInTheDocument()

      expect(
        screen.queryByText(/\d+ folds/),
      ).not.toBeInTheDocument()
    },
  )
})


// ============================================================
// Train-test split
// ============================================================

describe('Experiment card train-test split', () => {
  it.each([
    [0.10, '90.00%', '10.00%'],
    [0.15, '85.00%', '15.00%'],
    [0.20, '80.00%', '20.00%'],
    [0.25, '75.00%', '25.00%'],
    [0.30, '70.00%', '30.00%'],
    [0.35, '65.00%', '35.00%'],
    [0.40, '60.00%', '40.00%'],
    [0.125, '87.50%', '12.50%'],
  ])(
    'renders the correct split for test size %s',
    (testSize, trainingLabel, testingLabel) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.data_preparation
              .split.test_size = testSize
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('Train / test split'),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          `Training: ${trainingLabel}`,
        ),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          `Testing: ${testingLabel}`,
        ),
      ).toBeInTheDocument()

      expect(
        screen.queryByText('Split unavailable'),
      ).not.toBeInTheDocument()
    },
  )


  it.each([
    0,
    0.09,
    0.41,
    0.5,
    1,
    -0.2,
    '0.2',
    null,
    undefined,
    NaN,
    Infinity,
    -Infinity,
    true,
    {},
    [],
  ].map((value) => [value]))(
    'handles an invalid test size: %s',
    (testSize) => {
      const experiment =
        makeConfiguredExperiment(
          (configuration) => {
            configuration.data_preparation
              .split.test_size = testSize
          },
        )

      renderCard(experiment)

      expect(
        screen.getByText('Split unavailable'),
      ).toBeInTheDocument()

      expect(
        screen.queryByText(/^Training:/),
      ).not.toBeInTheDocument()

      expect(
        screen.queryByText(/^Testing:/),
      ).not.toBeInTheDocument()
    },
  )


  it('renders the visual split using the correct proportions', () => {
    const { container } = renderCard()

    const splitBar = container.querySelector(
      'div[aria-hidden="true"].overflow-hidden',
    )

    expect(splitBar).not.toBeNull()

    expect(splitBar.children).toHaveLength(2)

    expect(
      splitBar.children[0],
    ).toHaveStyle({
      width: '80%',
    })

    expect(
      splitBar.children[1],
    ).toHaveStyle({
      width: '20%',
    })
  })
})


// ============================================================
// Experiment timestamps
// ============================================================

describe('Experiment card timestamps', () => {
  it('renders creation and modification dates', () => {
    const experiment = makeExperiment({
      created_at: '2026-12-20T12:00:00Z',
      updated_at: '2026-12-23T12:00:00Z',
    })

    renderCard(experiment)

    expect(
      screen.getByText('Created'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Last updated'),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        formatDate(experiment.created_at),
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByText(
        formatDate(experiment.updated_at),
      ),
    ).toBeInTheDocument()
  })


  it('supports identical creation and modification dates', () => {
    const experiment = makeExperiment()

    renderCard(experiment)

    expect(
      screen.getAllByText(
        formatDate(experiment.created_at),
      ),
    ).toHaveLength(2)
  })


  it.each([
    null,
    undefined,
    '',
    'invalid-date',
  ])(
    'provides a fallback for invalid timestamps: %s',
    (timestamp) => {
      renderCard(
        makeExperiment({
          created_at: timestamp,
          updated_at: timestamp,
        }),
      )

      expect(
        screen.getAllByText('—'),
      ).toHaveLength(2)
    },
  )
})


// ============================================================
// Experiment actions
// ============================================================

describe('Experiment card actions', () => {
  it.each([
    ['View', 'onView'],
    ['Edit', 'onEdit'],
    ['Delete', 'onDelete'],
  ])(
    'invokes the %s callback with the complete experiment',
    async (action, callbackName) => {
      const user = userEvent.setup()

      const {
        props,
        experiment,
      } = renderCard()

      await user.click(
        getActionButton(action, experiment),
      )

      expect(
        props[callbackName],
      ).toHaveBeenCalledTimes(1)

      expect(
        props[callbackName],
      ).toHaveBeenCalledWith(experiment)

      for (const otherCallback of [
        'onView',
        'onEdit',
        'onDelete',
      ]) {
        if (otherCallback !== callbackName) {
          expect(
            props[otherCallback],
          ).not.toHaveBeenCalled()
        }
      }
    },
  )


  it('enables all actions by default', () => {
    renderCard()

    for (const action of [
      'View',
      'Edit',
      'Delete',
    ]) {
      expect(
        getActionButton(action),
      ).toBeEnabled()
    }
  })


  it('disables every action when requested', () => {
    renderCard(
      makeExperiment(),
      { disabled: true },
    )

    for (const action of [
      'View',
      'Edit',
      'Delete',
    ]) {
      expect(
        getActionButton(action),
      ).toBeDisabled()
    }
  })


  it('does not invoke disabled action callbacks', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { props } = renderCard(
      makeExperiment(),
      { disabled: true },
    )

    for (const action of [
      'View',
      'Edit',
      'Delete',
    ]) {
      await user.click(
        getActionButton(action),
      )
    }

    expect(props.onView).not.toHaveBeenCalled()
    expect(props.onEdit).not.toHaveBeenCalled()
    expect(props.onDelete).not.toHaveBeenCalled()
  })


  it('supports keyboard navigation and activation', async () => {
    const user = userEvent.setup()

    const { props, experiment } = renderCard()

    await user.tab()

    expect(
      getActionButton('View'),
    ).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(
      props.onView,
    ).toHaveBeenCalledWith(experiment)

    await user.tab()

    expect(
      getActionButton('Edit'),
    ).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(
      props.onEdit,
    ).toHaveBeenCalledWith(experiment)

    await user.tab()

    expect(
      getActionButton('Delete'),
    ).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(
      props.onDelete,
    ).toHaveBeenCalledWith(experiment)
  })


  it('does not submit an enclosing form', async () => {
    const user = userEvent.setup()

    const onSubmit = vi.fn(
      (event) => event.preventDefault(),
    )

    const onView = vi.fn()

    render(
      <form onSubmit={onSubmit}>
        <ExperimentCard
          experiment={makeExperiment()}
          onView={onView}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </form>,
    )

    await user.click(
      getActionButton('View'),
    )

    expect(onView).toHaveBeenCalledTimes(1)

    expect(onSubmit).not.toHaveBeenCalled()
  })
})


// ============================================================
// Defensive rendering
// ============================================================

describe('Experiment card defensive rendering', () => {
  it.each([
    null,
    undefined,
    {},
  ])(
    'renders safely without a complete configuration: %s',
    (configuration) => {
      const experiment = makeExperiment({
        configuration,
      })

      renderCard(experiment)

      expect(
        screen.getByRole('heading', {
          name: experiment.name,
        }),
      ).toBeInTheDocument()

      expect(
        screen.getByText('0 algorithms'),
      ).toBeInTheDocument()

      expect(
        screen.getByText('Unknown metric'),
      ).toBeInTheDocument()

      expect(
        screen.getByText('Split unavailable'),
      ).toBeInTheDocument()

      expect(
        screen.getByText(
          'No algorithms available.',
        ),
      ).toBeInTheDocument()
    },
  )


  it('renders safely without data preparation', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.data_preparation = null
        },
      )

    renderCard(experiment)

    expect(
      screen.getByText('Split unavailable'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('5 algorithms'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Macro F1'),
    ).toBeInTheDocument()
  })


  it('renders safely without training configuration', () => {
    const experiment =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.training = null
        },
      )

    renderCard(experiment)

    expect(
      screen.getByText('0 algorithms'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Unknown metric'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('churn'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Training: 80.00%'),
    ).toBeInTheDocument()
  })
})


// ============================================================
// Accessibility and component isolation
// ============================================================

describe('Experiment card accessibility', () => {
  it('associates the article with its experiment heading', () => {
    const experiment = makeExperiment()

    renderCard(experiment)

    const article = screen.getByRole(
      'article',
      {
        name: experiment.name,
      },
    )

    const heading = within(article).getByRole(
      'heading',
      {
        name: experiment.name,
      },
    )

    expect(heading.id).not.toBe('')

    expect(article).toHaveAttribute(
      'aria-labelledby',
      heading.id,
    )
  })


  it('provides accessible names for every action', () => {
    renderCard()

    expect(
      getActionButton('View'),
    ).toBeInTheDocument()

    expect(
      getActionButton('Edit'),
    ).toBeInTheDocument()

    expect(
      getActionButton('Delete'),
    ).toBeInTheDocument()
  })


  it('provides an accessible list of selected algorithms', () => {
    renderCard()

    expect(
      getAlgorithmsList(),
    ).toBeInTheDocument()

    expect(
      within(
        getAlgorithmsList(),
      ).getAllByRole('listitem'),
    ).toHaveLength(5)
  })


  it('generates unique heading associations for multiple cards', () => {
    const first = makeExperiment()

    const second = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
      name: 'Loan approval prediction',
    })

    const callbacks = {
      onView: vi.fn(),
      onEdit: vi.fn(),
      onDelete: vi.fn(),
    }

    render(
      <>
        <ExperimentCard
          experiment={first}
          {...callbacks}
        />

        <ExperimentCard
          experiment={second}
          {...callbacks}
        />
      </>,
    )

    const firstArticle = screen.getByRole(
      'article',
      { name: first.name },
    )

    const secondArticle = screen.getByRole(
      'article',
      { name: second.name },
    )

    expect(
      firstArticle.getAttribute(
        'aria-labelledby',
      ),
    ).not.toBe(
      secondArticle.getAttribute(
        'aria-labelledby',
      ),
    )
  })


  it('invokes actions for the correct experiment when multiple cards exist', async () => {
    const user = userEvent.setup()

    const first = makeExperiment()

    const second = makeExperiment({
      id: SECOND_EXPERIMENT_ID,
      name: 'Loan approval prediction',
    })

    const onDelete = vi.fn()

    const callbacks = {
      onView: vi.fn(),
      onEdit: vi.fn(),
      onDelete,
    }

    render(
      <>
        <ExperimentCard
          experiment={first}
          {...callbacks}
        />

        <ExperimentCard
          experiment={second}
          {...callbacks}
        />
      </>,
    )

    await user.click(
      getActionButton('Delete', second),
    )

    expect(onDelete).toHaveBeenCalledTimes(1)

    expect(onDelete).toHaveBeenCalledWith(
      second,
    )
  })
})


// ============================================================
// Component updates and data integrity
// ============================================================

describe('Experiment card configuration updates', () => {
  it('renders updated experiment information', () => {
    const {
      rerender,
      props,
    } = renderCard()

    const updated = makeExperiment({
      name: 'Updated churn experiment',
      description: 'Updated description.',
    })

    rerender(
      <ExperimentCard
        {...props}
        experiment={updated}
      />,
    )

    expect(
      screen.getByRole('heading', {
        name: updated.name,
      }),
    ).toBeInTheDocument()

    expect(
      screen.getByText(updated.description),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('heading', {
        name: 'Customer churn classification',
      }),
    ).not.toBeInTheDocument()
  })


  it('renders updated model and evaluation settings', () => {
    const {
      rerender,
      props,
    } = renderCard()

    const updated =
      makeConfiguredExperiment(
        (configuration) => {
          configuration.training.selected_models = [
            'random_forest',
          ]

          configuration.training.selection_metric =
            'accuracy'

          configuration.training
            .cross_validation.n_splits = 3

          configuration.data_preparation
            .split.test_size = 0.3
        },
      )

    rerender(
      <ExperimentCard
        {...props}
        experiment={updated}
      />,
    )

    expect(
      screen.getByText('1 algorithm'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Accuracy'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('3 folds'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Training: 70.00%'),
    ).toBeInTheDocument()

    expect(
      screen.getByText('Testing: 30.00%'),
    ).toBeInTheDocument()

    expect(
      screen.queryByText('5 algorithms'),
    ).not.toBeInTheDocument()
  })


  it('uses the updated experiment in action callbacks', async () => {
    const user = userEvent.setup()

    const {
      rerender,
      props,
    } = renderCard()

    const updated = makeExperiment({
      name: 'Updated experiment',
    })

    rerender(
      <ExperimentCard
        {...props}
        experiment={updated}
      />,
    )

    await user.click(
      getActionButton('Edit', updated),
    )

    expect(
      props.onEdit,
    ).toHaveBeenCalledTimes(1)

    expect(
      props.onEdit,
    ).toHaveBeenCalledWith(updated)
  })


  it('responds to changes in the disabled state', () => {
    const {
      rerender,
      props,
    } = renderCard()

    rerender(
      <ExperimentCard
        {...props}
        disabled
      />,
    )

    expect(
      getActionButton('View'),
    ).toBeDisabled()

    expect(
      getActionButton('Edit'),
    ).toBeDisabled()

    expect(
      getActionButton('Delete'),
    ).toBeDisabled()

    rerender(
      <ExperimentCard
        {...props}
        disabled={false}
      />,
    )

    expect(
      getActionButton('View'),
    ).toBeEnabled()

    expect(
      getActionButton('Edit'),
    ).toBeEnabled()

    expect(
      getActionButton('Delete'),
    ).toBeEnabled()
  })


  it('does not mutate the supplied experiment configuration', async () => {
    const user = userEvent.setup()

    const experiment = makeExperiment()

    const original = structuredClone(experiment)

    renderCard(experiment)

    await user.click(
      getActionButton('View', experiment),
    )

    await user.click(
      getActionButton('Edit', experiment),
    )

    await user.click(
      getActionButton('Delete', experiment),
    )

    expect(experiment).toEqual(original)
  })
})
