
import { cn } from '../../lib/cn'
import { useFormField } from '../../hooks/useFormField'
import { FieldLabel, FieldMessages } from './FormField'

export function Checkbox({
  id,
  label,
  helperText,
  error,
  required = false,
  disabled = false,
  className,
  containerClassName,
  'aria-describedby': describedBy,
  'aria-invalid': ariaInvalid,
  ...props
}) {
  const field = useFormField({
    id,
    helperText,
    error,
    describedBy,
  })

  return (
    <div className={cn('space-y-1.5', containerClassName)}>
      <div className="flex items-start gap-3">
        <input
          {...props}
          id={field.fieldId}
          type="checkbox"
          required={required}
          disabled={disabled}
          aria-invalid={
            field.hasError ? true : ariaInvalid
          }
          aria-describedby={field.describedBy}
          className={cn(
            'mt-0.5 h-4 w-4 shrink-0',
            'cursor-pointer accent-primary',
            'disabled:cursor-not-allowed disabled:opacity-60',
            field.hasError && 'focus-visible:outline-danger',
            className,
          )}
        />

        <div className="min-w-0 space-y-1">
          <FieldLabel
            htmlFor={field.fieldId}
            required={required}
            className={cn(
              disabled
                ? 'cursor-not-allowed opacity-60'
                : 'cursor-pointer',
            )}
          >
            {label}
          </FieldLabel>

          <FieldMessages
            helperText={helperText}
            helperId={field.helperId}
            error={error}
            errorId={field.errorId}
          />
        </div>
      </div>
    </div>
  )
}
