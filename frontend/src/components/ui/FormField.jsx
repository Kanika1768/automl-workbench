
import { cn } from '../../lib/cn'

export function FieldLabel({
  htmlFor,
  required = false,
  children,
  className,
}) {
  if (!children) {
    return null
  }

  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        'block text-sm font-medium text-text-primary',
        className,
      )}
    >
      {children}

      {required && (
        <span
          aria-hidden="true"
          className="ml-1 text-danger"
        >
          *
        </span>
      )}
    </label>
  )
}

export function FieldMessages({
  helperText,
  helperId,
  error,
  errorId,
}) {
  return (
    <>
      {helperText && (
        <p
          id={helperId}
          className="text-xs leading-relaxed text-text-secondary"
        >
          {helperText}
        </p>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-danger"
        >
          {error}
        </p>
      )}
    </>
  )
}
