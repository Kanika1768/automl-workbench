
import { cn } from '../../lib/cn'

const variants = {
  neutral: 'bg-gray-100 text-gray-700',
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  outline: 'border border-border bg-surface text-text-secondary',
}

export function Badge({
  children,
  variant = 'neutral',
  dot = false,
  className,
  ...props
}) {
  return (
    <span
      {...props}
      className={cn(
        'inline-flex w-fit items-center gap-1.5',
        'rounded-full px-2.5 py-1',
        'text-xs font-semibold leading-none',
        variants[variant] ?? variants.neutral,
        className,
      )}
    >
      {dot && (
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
        />
      )}

      {children}
    </span>
  )
}
