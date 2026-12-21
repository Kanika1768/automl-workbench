
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Input } from './Input'
import { Select } from './Select'
import { Textarea } from './Textarea'
import { Checkbox } from './Checkbox'

const controls = [
  ['Input', Input],
  ['Select', Select],
  ['Textarea', Textarea],
  ['Checkbox', Checkbox],
]

// Shared behavior across all form controls.

describe.each(controls)('%s shared behavior', (_, Component) => {
  it('renders an accessible label', () => {
    render(<Component label="Test field" />)

    expect(
      screen.getByLabelText('Test field'),
    ).toBeInTheDocument()
  })

  it('generates unique IDs for multiple fields', () => {
    render(
      <>
        <Component label="First field" />
        <Component label="Second field" />
      </>,
    )

    const first = screen.getByLabelText('First field')
    const second = screen.getByLabelText('Second field')

    expect(first.id).toBeTruthy()
    expect(second.id).toBeTruthy()
    expect(first.id).not.toBe(second.id)
  })

  it('supports an explicitly provided ID', () => {
    render(
      <Component
        id="custom-field"
        label="Test field"
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveAttribute('id', 'custom-field')
  })


it('supports required fields', () => {
  render(
    <Component
      label="Test field"
      required
    />,
  )

  const control = screen.getByLabelText(
    /^Test field\s*\*$/,
  )

  expect(control).toBeRequired()
  expect(control).toHaveAccessibleName('Test field')
})


  it('supports disabled fields', () => {
    render(
      <Component
        label="Test field"
        disabled
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toBeDisabled()
  })

  it('associates helper text with the control', () => {
    render(
      <Component
        label="Test field"
        helperText="Additional information"
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveAccessibleDescription(
        'Additional information',
      )
  })

  it('displays accessible validation errors', () => {
    render(
      <Component
        label="Test field"
        error="This field is invalid"
      />,
    )

    const control = screen.getByLabelText('Test field')

    expect(control)
      .toHaveAttribute('aria-invalid', 'true')

    expect(screen.getByRole('alert'))
      .toHaveTextContent('This field is invalid')

    expect(control)
      .toHaveAccessibleDescription(
        'This field is invalid',
      )
  })

  it('associates helper text and error messages together', () => {
    render(
      <Component
        label="Test field"
        helperText="Choose a valid value"
        error="Invalid value"
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveAccessibleDescription(
        'Choose a valid value Invalid value',
      )
  })

  it('preserves external accessible descriptions', () => {
    render(
      <>
        <p id="external-description">
          External information
        </p>

        <Component
          label="Test field"
          aria-describedby="external-description"
          helperText="Helper information"
        />
      </>,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveAccessibleDescription(
        'External information Helper information',
      )
  })

  it('removes validation state when the error clears', () => {
    const { rerender } = render(
      <Component
        label="Test field"
        error="Invalid value"
      />,
    )

    expect(screen.getByRole('alert'))
      .toBeInTheDocument()

    rerender(
      <Component label="Test field" />,
    )

    expect(screen.queryByRole('alert'))
      .not.toBeInTheDocument()

    expect(screen.getByLabelText('Test field'))
      .not.toHaveAttribute('aria-invalid')

    expect(screen.getByLabelText('Test field'))
      .not.toHaveAttribute('aria-describedby')
  })

  it('preserves an explicitly provided invalid state', () => {
    render(
      <Component
        label="Test field"
        aria-invalid="true"
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveAttribute('aria-invalid', 'true')
  })

  it('supports native form attributes', () => {
    render(
      <Component
        label="Test field"
        name="test_field"
        title="Field information"
      />,
    )

    const control = screen.getByLabelText('Test field')

    expect(control)
      .toHaveAttribute('name', 'test_field')

    expect(control)
      .toHaveAttribute('title', 'Field information')
  })

  it('supports custom control classes', () => {
    render(
      <Component
        label="Test field"
        className="mt-4"
      />,
    )

    expect(screen.getByLabelText('Test field'))
      .toHaveClass('mt-4')
  })

  it('supports custom container classes', () => {
    const { container } = render(
      <Component
        label="Test field"
        containerClassName="mb-6"
      />,
    )

    expect(container.firstElementChild)
      .toHaveClass('mb-6')
  })

  it('supports an accessible name without a visible label', () => {
    render(
      <Component aria-label="Accessible field" />,
    )

    expect(
      screen.getByLabelText('Accessible field'),
    ).toBeInTheDocument()
  })
})

// Input-specific behavior.

describe('Input', () => {
  it('uses text as the default input type', () => {
    render(<Input label="Name" />)

    expect(screen.getByLabelText('Name'))
      .toHaveAttribute('type', 'text')
  })

  it.each([
    'email',
    'password',
    'number',
    'search',
  ])('supports the %s input type', (type) => {
    render(<Input label="Field" type={type} />)

    expect(screen.getByLabelText('Field'))
      .toHaveAttribute('type', type)
  })

  it('supports uncontrolled input values', async () => {
    const user = userEvent.setup()

    render(
      <Input
        label="Name"
        defaultValue="AutoML"
      />,
    )

    const input = screen.getByLabelText('Name')

    expect(input).toHaveValue('AutoML')

    await user.clear(input)
    await user.type(input, 'Workbench')

    expect(input).toHaveValue('Workbench')
  })

  it('supports controlled input values', async () => {
    const user = userEvent.setup()

    function ControlledInput() {
      const [value, setValue] = useState('')

      return (
        <Input
          label="Experiment name"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
          }}
        />
      )
    }

    render(<ControlledInput />)

    const input = screen.getByLabelText(
      'Experiment name',
    )

    await user.type(input, 'Iris experiment')

    expect(input).toHaveValue('Iris experiment')
  })

  it('supports placeholders', () => {
    render(
      <Input placeholder="Enter experiment name" />,
    )

    expect(
      screen.getByPlaceholderText(
        'Enter experiment name',
      ),
    ).toBeInTheDocument()
  })

  it('prevents changes when disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <Input
        label="Name"
        disabled
        onChange={onChange}
      />,
    )

    await user.type(
      screen.getByLabelText('Name'),
      'Test',
    )

    expect(onChange).not.toHaveBeenCalled()
  })

  it('supports read-only values', async () => {
    const user = userEvent.setup()

    render(
      <Input
        label="Model ID"
        value="model-123"
        readOnly
      />,
    )

    const input = screen.getByLabelText('Model ID')

    await user.type(input, 'test')

    expect(input).toHaveValue('model-123')
    expect(input).toHaveAttribute('readonly')
  })

  it('applies validation error styling', () => {
    render(
      <Input
        label="Name"
        error="Invalid name"
      />,
    )

    expect(screen.getByLabelText('Name'))
      .toHaveClass('border-danger')

    expect(screen.getByLabelText('Name'))
      .not.toHaveClass('border-control-border')
  })
})

// Select-specific behavior.

describe('Select', () => {
  it('renders native select options', () => {
    render(
      <Select label="Metric">
        <option value="accuracy">Accuracy</option>
        <option value="f1_macro">Macro F1</option>
      </Select>,
    )

    expect(
      screen.getByRole('combobox', { name: 'Metric' }),
    ).toBeInTheDocument()

    expect(screen.getAllByRole('option'))
      .toHaveLength(2)
  })

  it('supports an unselected placeholder', () => {
    render(
      <Select
        label="Target"
        placeholder="Select target"
        defaultValue=""
        required
      >
        <option value="species">Species</option>
      </Select>,
    )

    expect(screen.getByRole('combobox'))
      .toHaveValue('')

    expect(
      screen.getByRole('option', {
        name: 'Select target',
      }),
    ).toBeDisabled()

    expect(screen.getByRole('combobox'))
      .toBeInvalid()
  })

  it('supports uncontrolled selection', async () => {
    const user = userEvent.setup()

    render(
      <Select
        label="Metric"
        defaultValue="accuracy"
      >
        <option value="accuracy">Accuracy</option>
        <option value="f1_macro">Macro F1</option>
      </Select>,
    )

    const select = screen.getByRole('combobox')

    expect(select).toHaveValue('accuracy')

    await user.selectOptions(select, 'f1_macro')

    expect(select).toHaveValue('f1_macro')
  })

  it('supports controlled selection', async () => {
    const user = userEvent.setup()

    function ControlledSelect() {
      const [value, setValue] = useState('accuracy')

      return (
        <Select
          label="Metric"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
          }}
        >
          <option value="accuracy">Accuracy</option>
          <option value="f1_macro">Macro F1</option>
        </Select>
      )
    }

    render(<ControlledSelect />)

    const select = screen.getByRole('combobox')

    await user.selectOptions(select, 'f1_macro')

    expect(select).toHaveValue('f1_macro')
  })

  it('supports disabled options', () => {
    render(
      <Select label="Model">
        <option value="knn">KNN</option>
        <option value="svm" disabled>
          SVM unavailable
        </option>
      </Select>,
    )

    expect(
      screen.getByRole('option', {
        name: 'SVM unavailable',
      }),
    ).toBeDisabled()
  })

  it('applies validation error styling', () => {
    render(
      <Select
        label="Target"
        error="Select a target"
      />,
    )

    expect(screen.getByRole('combobox'))
      .toHaveClass('border-danger')
  })
})

// Textarea-specific behavior.

describe('Textarea', () => {
  it('uses four rows by default', () => {
    render(<Textarea label="Description" />)

    expect(screen.getByRole('textbox'))
      .toHaveAttribute('rows', '4')
  })

  it('supports custom row counts', () => {
    render(
      <Textarea label="Description" rows={8} />,
    )

    expect(screen.getByRole('textbox'))
      .toHaveAttribute('rows', '8')
  })

  it('supports multiline input', async () => {
    const user = userEvent.setup()

    render(<Textarea label="Description" />)

    const textarea = screen.getByRole('textbox')

    await user.type(
      textarea,
      'First line{Enter}Second line',
    )

    expect(textarea)
      .toHaveValue('First line\nSecond line')
  })

  it('supports controlled values', async () => {
    const user = userEvent.setup()

    function ControlledTextarea() {
      const [value, setValue] = useState('')

      return (
        <Textarea
          label="Description"
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
          }}
        />
      )
    }

    render(<ControlledTextarea />)

    const textarea = screen.getByRole('textbox')

    await user.type(textarea, 'Model comparison')

    expect(textarea)
      .toHaveValue('Model comparison')
  })

  it('supports maximum length restrictions', async () => {
    const user = userEvent.setup()

    render(
      <Textarea
        label="Description"
        maxLength={5}
      />,
    )

    const textarea = screen.getByRole('textbox')

    await user.type(textarea, '123456789')

    expect(textarea).toHaveValue('12345')
  })

  it('applies validation error styling', () => {
    render(
      <Textarea
        label="Description"
        error="Invalid description"
      />,
    )

    expect(screen.getByRole('textbox'))
      .toHaveClass('border-danger')
  })
})

// Checkbox-specific behavior.

describe('Checkbox', () => {
  it('renders a native checkbox', () => {
    render(<Checkbox label="Random Forest" />)

    expect(
      screen.getByRole('checkbox', {
        name: 'Random Forest',
      }),
    ).toBeInTheDocument()
  })

  it('is unchecked by default', () => {
    render(<Checkbox label="Random Forest" />)

    expect(screen.getByRole('checkbox'))
      .not.toBeChecked()
  })

  it('supports an initially checked value', () => {
    render(
      <Checkbox
        label="Random Forest"
        defaultChecked
      />,
    )

    expect(screen.getByRole('checkbox'))
      .toBeChecked()
  })

  it('toggles when clicked', async () => {
    const user = userEvent.setup()

    render(<Checkbox label="Random Forest" />)

    const checkbox = screen.getByRole('checkbox')

    await user.click(checkbox)

    expect(checkbox).toBeChecked()

    await user.click(checkbox)

    expect(checkbox).not.toBeChecked()
  })

  it('toggles when its label is clicked', async () => {
    const user = userEvent.setup()

    render(<Checkbox label="Random Forest" />)

    await user.click(
      screen.getByText('Random Forest'),
    )

    expect(screen.getByRole('checkbox'))
      .toBeChecked()
  })

  it('supports keyboard interaction', async () => {
    const user = userEvent.setup()

    render(<Checkbox label="Random Forest" />)

    const checkbox = screen.getByRole('checkbox')

    await user.tab()

    expect(checkbox).toHaveFocus()

    await user.keyboard(' ')

    expect(checkbox).toBeChecked()
  })

  it('supports controlled checked state', async () => {
    const user = userEvent.setup()

    function ControlledCheckbox() {
      const [checked, setChecked] = useState(false)

      return (
        <Checkbox
          label="Random Forest"
          checked={checked}
          onChange={(event) => {
            setChecked(event.target.checked)
          }}
        />
      )
    }

    render(<ControlledCheckbox />)

    const checkbox = screen.getByRole('checkbox')

    await user.click(checkbox)

    expect(checkbox).toBeChecked()

    await user.click(checkbox)

    expect(checkbox).not.toBeChecked()
  })

  it('prevents interaction when disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <Checkbox
        label="Random Forest"
        disabled
        onChange={onChange}
      />,
    )

    const checkbox = screen.getByRole('checkbox')

    await user.click(checkbox)

    expect(checkbox).not.toBeChecked()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('supports native form submission values', () => {
    render(
      <form data-testid="model-form">
        <Checkbox
          label="Random Forest"
          name="models"
          value="random_forest"
          defaultChecked
        />

        <Checkbox
          label="SVM"
          name="models"
          value="svm"
        />
      </form>,
    )

    const form = screen.getByTestId('model-form')
    const data = new FormData(form)

    expect(data.getAll('models'))
      .toEqual(['random_forest'])
  })
})
