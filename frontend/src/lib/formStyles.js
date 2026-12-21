
import { cn } from './cn'

export function getFormControlClasses({
  hasError = false,
  className,
} = {}) {
  return cn(
    'block w-full rounded-lg border bg-surface',
    'px-3 py-2.5 text-sm text-text-primary',
    'placeholder:text-text-secondary',
    'transition-colors motion-reduce:transition-none',
    'disabled:cursor-not-allowed disabled:opacity-60',
    hasError
      ? 'border-danger focus-visible:outline-danger'
      : 'border-control-border focus-visible:outline-primary',
    className,
  )
}
