
import { cn } from '../../lib/cn'
import { Spinner } from './Spinner'

const variants = {
  primary:
    'bg-primary text-white hover:bg-primary-hover',

  secondary:
    'border border-control-border bg-surface text-text-primary hover:bg-background',

  ghost:
    'bg-transparent text-primary hover:bg-background',

  danger:
    'bg-danger text-white hover:bg-red-800',
}

const sizes = {
  sm: 'min-h-9 px-3 py-2 text-xs',
  md: 'min-h-10 px-4 py-2.5 text-sm',
  lg: 'min-h-12 px-5 py-3 text-base',
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  loadingText,
  disabled = false,
  leftIcon,
  rightIcon,
  className,
  ...props
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2',
        'rounded-lg font-semibold transition-colors',
        'motion-reduce:transition-none',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant] ?? variants.primary,
        sizes[size] ?? sizes.md,
        className,
      )}
    >
      {loading ? (
        <Spinner size="sm" decorative />
      ) : leftIcon ? (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center"
        >
          {leftIcon}
        </span>
      ) : null}

      {loading ? loadingText ?? children : children}

      {!loading && rightIcon && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center"
        >
          {rightIcon}
        </span>
      )}
    </button>
  )
}
