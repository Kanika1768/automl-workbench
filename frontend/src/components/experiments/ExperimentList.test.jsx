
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
  ExperimentList,
} from './ExperimentList'

import {
  makeExperiment,
  EXPERIMENT_ID,
  SECOND_EXPERIMENT_ID,
  THIRD_EXPERIMENT_ID,
} from '../../test/experimentFixtures'


// ============================================================
// Test helpers
// ============================================================

function makeExperiments() {
  return [
    makeExperiment({
      id: EXPERIMENT_ID,
      name: 'Customer churn classification',
    }),

    makeExperiment({
      id: SECOND_EXPERIMENT_ID,
      name: 'Loan approval prediction',
    }),

    makeExperiment({
      id: THIRD_EXPERIMENT_ID,
      name: 'Customer purchase prediction',
    }),
  ]
}


function renderList(
  experiments = makeExperiments(),
  overrides = {},
) {
  const props = {
    experiments,

    onView: vi.fn(),

    onEdit: vi.fn(),

    onDelete: vi.fn(),

    disabled: false,

    ...overrides,
  }

  const rendered = render(
    <ExperimentList {...props} />,
  )

  return {
    ...rendered,
    props,
    experiments,
  }
}


function getExperimentList() {
  return screen.getByRole('list', {
    name: 'Saved experiments',
  })
}


function getExperimentCard(experiment) {
  return within(
    getExperimentList(),
  ).getByRole('article', {
    name: experiment.name,
  })
}


// ============================================================
// Experiment collection rendering
// ============================================================

describe('Experiment list rendering', () => {
  it('renders an accessible experiment collection', () => {
    renderList()

    expect(
      getExperimentList(),
    ).toBeInTheDocument()
  })


  it('renders every supplied experiment', () => {
    const { experiments } = renderList()

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article'),
    ).toHaveLength(experiments.length)

    for (const experiment of experiments) {
      expect(
        getExperimentCard(experiment),
      ).toBeInTheDocument()
    }
  })


  it('renders one direct list item per experiment', () => {
    const { experiments } = renderList()

    const list = getExperimentList()

    expect(list.children).toHaveLength(
      experiments.length,
    )

    for (const child of list.children) {
      expect(child.tagName).toBe('LI')

      expect(
        within(child).getByRole('article'),
      ).toBeInTheDocument()
    }
  })


  it('preserves the order returned by the backend', () => {
    const experiments =
      makeExperiments().reverse()

    renderList(experiments)

    const articles = within(
      getExperimentList(),
    ).getAllByRole('article')

    const names = articles.map(
      (article) =>
        within(article).getByRole('heading')
          .textContent,
    )

    expect(names).toEqual(
      experiments.map(
        (experiment) => experiment.name,
      ),
    )
  })


  it('supports a single experiment', () => {
    const experiment = makeExperiment()

    renderList([experiment])

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article'),
    ).toHaveLength(1)

    expect(
      getExperimentCard(experiment),
    ).toBeInTheDocument()
  })


  it('supports an empty experiment collection', () => {
    renderList([])

    expect(
      getExperimentList(),
    ).toBeEmptyDOMElement()

    expect(
      screen.queryByRole('article'),
    ).not.toBeInTheDocument()
  })


  it('renders a complete page of experiments', () => {
    const experiments = Array.from(
      { length: 20 },
      (_, index) =>
        makeExperiment({
          id: `experiment-${index + 1}`,
          name: `Experiment ${index + 1}`,
        }),
    )

    renderList(experiments)

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article'),
    ).toHaveLength(20)
  })


  it('preserves individual experiment configurations', () => {
    const experiments = makeExperiments()

    experiments[0].configuration.training
      .selected_models = [
        'random_forest',
      ]

    experiments[0].configuration.training
      .selection_metric = 'accuracy'

    experiments[1].configuration
      .data_preparation.feature_selection
      .target_column = 'approved'

    experiments[1].configuration.training
      .cross_validation.n_splits = 3

    renderList(experiments)

    const first = getExperimentCard(
      experiments[0],
    )

    const second = getExperimentCard(
      experiments[1],
    )

    expect(
      within(first).getByText('1 algorithm'),
    ).toBeInTheDocument()

    expect(
      within(first).getByText('Accuracy'),
    ).toBeInTheDocument()

    expect(
      within(second).getByText('approved'),
    ).toBeInTheDocument()

    expect(
      within(second).getByText('3 folds'),
    ).toBeInTheDocument()
  })


  it('supports experiments with identical names', () => {
    const experiments = makeExperiments()

    experiments[1].name = experiments[0].name

    renderList(experiments)

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article', {
        name: experiments[0].name,
      }),
    ).toHaveLength(2)
  })
})


// ============================================================
// Action forwarding
// ============================================================

describe('Experiment list action forwarding', () => {
  const ACTION_CASES = [
    ['View', 'onView'],
    ['Edit', 'onEdit'],
    ['Delete', 'onDelete'],
  ]


  it.each(ACTION_CASES)(
    'forwards the %s action for the correct experiment',
    async (action, callbackName) => {
      const user = userEvent.setup()

      const {
        experiments,
        props,
      } = renderList()

      const selected = experiments[1]

      await user.click(
        within(
          getExperimentCard(selected),
        ).getByRole('button', {
          name:
            `${action} experiment ${selected.name}`,
        }),
      )

      expect(
        props[callbackName],
      ).toHaveBeenCalledTimes(1)

      expect(
        props[callbackName],
      ).toHaveBeenCalledWith(selected)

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


  it.each([0, 1, 2])(
    'forwards deletion for experiment at index %i',
    async (index) => {
      const user = userEvent.setup()

      const {
        experiments,
        props,
      } = renderList()

      const selected = experiments[index]

      await user.click(
        within(
          getExperimentCard(selected),
        ).getByRole('button', {
          name:
            `Delete experiment ${selected.name}`,
        }),
      )

      expect(
        props.onDelete,
      ).toHaveBeenCalledTimes(1)

      expect(
        props.onDelete,
      ).toHaveBeenCalledWith(selected)
    },
  )


  it('distinguishes experiments with identical names by their identity', async () => {
    const user = userEvent.setup()

    const experiments = makeExperiments()

    experiments[1].name = experiments[0].name

    const { props } = renderList(experiments)

    const matchingCards = within(
      getExperimentList(),
    ).getAllByRole('article', {
      name: experiments[0].name,
    })

    await user.click(
      within(matchingCards[1]).getByRole(
        'button',
        {
          name:
            `Delete experiment ${experiments[1].name}`,
        },
      ),
    )

    expect(
      props.onDelete,
    ).toHaveBeenCalledTimes(1)

    expect(
      props.onDelete,
    ).toHaveBeenCalledWith(experiments[1])
  })
})


// ============================================================
// Disabled state
// ============================================================

describe('Experiment list disabled state', () => {
  it('enables all experiment actions by default', () => {
    renderList()

    const buttons = within(
      getExperimentList(),
    ).getAllByRole('button')

    expect(buttons).toHaveLength(9)

    for (const button of buttons) {
      expect(button).toBeEnabled()
    }
  })


  it('disables actions across every experiment card', () => {
    renderList(
      makeExperiments(),
      { disabled: true },
    )

    const buttons = within(
      getExperimentList(),
    ).getAllByRole('button')

    expect(buttons).toHaveLength(9)

    for (const button of buttons) {
      expect(button).toBeDisabled()
    }
  })


  it('does not invoke callbacks while disabled', async () => {
    const user = userEvent.setup({
      pointerEventsCheck: 0,
    })

    const { props } = renderList(
      makeExperiments(),
      { disabled: true },
    )

    const buttons = within(
      getExperimentList(),
    ).getAllByRole('button')

    for (const button of buttons) {
      await user.click(button)
    }

    expect(props.onView).not.toHaveBeenCalled()

    expect(props.onEdit).not.toHaveBeenCalled()

    expect(props.onDelete).not.toHaveBeenCalled()
  })


  it('restores actions when the disabled state is removed', () => {
    const {
      props,
      rerender,
    } = renderList(
      makeExperiments(),
      { disabled: true },
    )

    rerender(
      <ExperimentList
        {...props}
        disabled={false}
      />,
    )

    for (const button of within(
      getExperimentList(),
    ).getAllByRole('button')) {
      expect(button).toBeEnabled()
    }
  })
})


// ============================================================
// Collection updates and data integrity
// ============================================================

describe('Experiment list updates', () => {
  it('renders newly added experiments', () => {
    const experiments = makeExperiments()

    const {
      props,
      rerender,
    } = renderList([experiments[0]])

    rerender(
      <ExperimentList
        {...props}
        experiments={experiments}
      />,
    )

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article'),
    ).toHaveLength(3)
  })


  it('removes deleted experiments from the collection', () => {
    const {
      experiments,
      props,
      rerender,
    } = renderList()

    rerender(
      <ExperimentList
        {...props}
        experiments={[
          experiments[0],
          experiments[2],
        ]}
      />,
    )

    expect(
      screen.queryByRole('article', {
        name: experiments[1].name,
      }),
    ).not.toBeInTheDocument()

    expect(
      within(
        getExperimentList(),
      ).getAllByRole('article'),
    ).toHaveLength(2)
  })


  it('renders an empty collection after all experiments are removed', () => {
    const {
      props,
      rerender,
    } = renderList()

    rerender(
      <ExperimentList
        {...props}
        experiments={[]}
      />,
    )

    expect(
      getExperimentList(),
    ).toBeEmptyDOMElement()
  })


  it('renders updated experiment configurations', () => {
    const {
      experiments,
      props,
      rerender,
    } = renderList()

    const updated = makeExperiment({
      ...experiments[0],
      name: 'Updated churn experiment',
    })

    rerender(
      <ExperimentList
        {...props}
        experiments={[
          updated,
          experiments[1],
          experiments[2],
        ]}
      />,
    )

    expect(
      getExperimentCard(updated),
    ).toBeInTheDocument()

    expect(
      screen.queryByRole('article', {
        name: experiments[0].name,
      }),
    ).not.toBeInTheDocument()
  })


  it('preserves component identity when experiments are reordered', () => {
    const {
      experiments,
      props,
      rerender,
    } = renderList()

    const originalArticle = getExperimentCard(
      experiments[0],
    )

    rerender(
      <ExperimentList
        {...props}
        experiments={[
          experiments[2],
          experiments[1],
          experiments[0],
        ]}
      />,
    )

    expect(
      getExperimentCard(experiments[0]),
    ).toBe(originalArticle)
  })


  it('does not mutate the supplied experiment collection', async () => {
    const user = userEvent.setup()

    const experiments = makeExperiments()

    const original =
      structuredClone(experiments)

    renderList(experiments)

    await user.click(
      within(
        getExperimentCard(experiments[1]),
      ).getByRole('button', {
        name:
          `View experiment ${experiments[1].name}`,
      }),
    )

    expect(experiments).toEqual(original)
  })
})
