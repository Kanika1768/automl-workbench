
import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('combines multiple class names', () => {
    expect(cn('flex', 'items-center', 'gap-2'))
      .toBe('flex items-center gap-2')
  })

  it('ignores falsy class names', () => {
    expect(cn('flex', false, null, undefined, 'gap-2'))
      .toBe('flex gap-2')
  })

  it('supports conditional objects', () => {
    expect(
      cn('flex', {
        'items-center': true,
        'hidden': false,
      }),
    ).toBe('flex items-center')
  })

  it('supports nested arrays', () => {
    expect(
      cn('flex', ['items-center', ['gap-2']]),
    ).toBe('flex items-center gap-2')
  })

  it('resolves conflicting padding classes', () => {
    expect(cn('px-4', 'px-8')).toBe('px-8')
  })

  it('resolves conflicting background classes', () => {
    expect(cn('bg-primary', 'bg-danger'))
      .toBe('bg-danger')
  })

  it('resolves conflicting text color classes', () => {
    expect(cn('text-text-primary', 'text-text-secondary'))
      .toBe('text-text-secondary')
  })

  it('preserves text size and text color together', () => {
    expect(cn('text-sm', 'text-text-primary'))
      .toBe('text-sm text-text-primary')
  })

  it('preserves independent responsive classes', () => {
    expect(cn('px-4', 'sm:px-6'))
      .toBe('px-4 sm:px-6')
  })

  it('resolves conflicts within responsive variants', () => {
    expect(cn('sm:px-4', 'sm:px-8'))
      .toBe('sm:px-8')
  })

  it('preserves independent hover styles', () => {
    expect(cn('bg-primary', 'hover:bg-primary-hover'))
      .toBe('bg-primary hover:bg-primary-hover')
  })

  it('returns an empty string without inputs', () => {
    expect(cn()).toBe('')
  })
})
