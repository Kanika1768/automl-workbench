
import { describe, expect, it } from 'vitest'
import { getFormControlClasses } from './formStyles'

describe('getFormControlClasses', () => {
  it('returns default form control styles', () => {
    const classes = getFormControlClasses()

    expect(classes).toContain('w-full')
    expect(classes).toContain('rounded-lg')
    expect(classes).toContain('bg-surface')
    expect(classes).toContain('border-control-border')
  })

  it('applies normal focus styling by default', () => {
    expect(getFormControlClasses())
      .toContain('focus-visible:outline-primary')
  })

  it('applies error border styling', () => {
    const classes = getFormControlClasses({
      hasError: true,
    })

    expect(classes).toContain('border-danger')
    expect(classes).not.toContain('border-control-border')
  })

  it('applies error focus styling', () => {
    const classes = getFormControlClasses({
      hasError: true,
    })

    expect(classes)
      .toContain('focus-visible:outline-danger')

    expect(classes)
      .not.toContain('focus-visible:outline-primary')
  })

  it('supports custom class names', () => {
    const classes = getFormControlClasses({
      className: 'font-mono',
    })

    expect(classes).toContain('font-mono')
  })

  it('resolves conflicting utility classes', () => {
    const classes = getFormControlClasses({
      className: 'px-6',
    })

    expect(classes).toContain('px-6')
    expect(classes).not.toContain('px-3')
  })

  it('includes disabled state styling', () => {
    const classes = getFormControlClasses()

    expect(classes)
      .toContain('disabled:cursor-not-allowed')

    expect(classes)
      .toContain('disabled:opacity-60')
  })

  it('includes reduced motion support', () => {
    expect(getFormControlClasses())
      .toContain('motion-reduce:transition-none')
  })
})
