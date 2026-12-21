
import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'

import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from './Table'

function ExampleTable() {
  return (
    <Table caption="Model comparison">
      <TableHeader>
        <TableRow>
          <TableHead>Algorithm</TableHead>
          <TableHead>Macro F1</TableHead>
        </TableRow>
      </TableHeader>

      <TableBody>
        <TableRow>
          <TableCell>SVM</TableCell>
          <TableCell>0.9665</TableCell>
        </TableRow>

        <TableRow>
          <TableCell>Random Forest</TableCell>
          <TableCell>0.9512</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

describe('Table', () => {
  it('renders a semantic HTML table', () => {
    render(<ExampleTable />)

    expect(screen.getByRole('table'))
      .toBeInTheDocument()
  })

  it('provides an accessible table caption', () => {
    render(<ExampleTable />)

    expect(
      screen.getByRole('table', {
        name: 'Model comparison',
      }),
    ).toBeInTheDocument()
  })

  it('renders column headers', () => {
    render(<ExampleTable />)

    expect(screen.getAllByRole('columnheader'))
      .toHaveLength(2)
  })

  it('assigns column scope by default', () => {
    render(<ExampleTable />)

    expect(
      screen.getByRole('columnheader', {
        name: 'Algorithm',
      }),
    ).toHaveAttribute('scope', 'col')
  })

  it('renders all rows', () => {
    render(<ExampleTable />)

    expect(screen.getAllByRole('row'))
      .toHaveLength(3)
  })

  it('renders all data cells', () => {
    render(<ExampleTable />)

    expect(screen.getAllByRole('cell'))
      .toHaveLength(4)
  })

  it('preserves the relationship between row values', () => {
    render(<ExampleTable />)

    const row = screen.getByText('SVM').closest('tr')

    expect(
      within(row).getByText('0.9665'),
    ).toBeInTheDocument()
  })

  it('supports horizontal overflow', () => {
    render(<ExampleTable />)

    expect(screen.getByRole('table').parentElement)
      .toHaveClass('overflow-x-auto')
  })

  it('supports custom table and container classes', () => {
    render(
      <Table
        className="min-w-max"
        containerClassName="mt-4"
      />,
    )

    const table = screen.getByRole('table')

    expect(table).toHaveClass('min-w-max')
    expect(table.parentElement).toHaveClass('mt-4')
  })

  it('supports custom cell attributes', () => {
    render(
      <Table>
        <TableBody>
          <TableRow>
            <TableCell colSpan={3}>
              No results
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    )

    expect(screen.getByRole('cell'))
      .toHaveAttribute('colspan', '3')
  })

  it('supports row headers', () => {
    render(
      <Table>
        <TableBody>
          <TableRow>
            <TableHead scope="row">
              Accuracy
            </TableHead>
            <TableCell>0.98</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    )

    expect(
      screen.getByRole('rowheader', {
        name: 'Accuracy',
      }),
    ).toBeInTheDocument()
  })

  it('supports dynamically generated rows', () => {
    const models = ['SVM', 'KNN', 'Random Forest']

    render(
      <Table>
        <TableBody>
          {models.map((model) => (
            <TableRow key={model}>
              <TableCell>{model}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>,
    )

    expect(screen.getAllByRole('row'))
      .toHaveLength(3)

    expect(screen.getByText('KNN'))
      .toBeInTheDocument()
  })
})
