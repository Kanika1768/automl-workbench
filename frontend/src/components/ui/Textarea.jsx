
import { cn } from '../../lib/cn'
import { getFormControlClasses } from '../../lib/formStyles'
import { useFormField } from '../../hooks/useFormField'
import { FieldLabel, FieldMessages } from './FormField'

export function Textarea({
  id,
  label,
  helperText,
  error,
  required = false,
  disabled = false,
  rows = 4,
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
      <FieldLabel
        htmlFor={field.fieldId}
        required={required}
      >
        {label}
      </FieldLabel>

      <textarea
        {...props}
        id={field.fieldId}
        rows={rows}
        required={required}
        disabled={disabled}
        aria-invalid={
          field.hasError ? true : ariaInvalid
        }
        aria-describedby={field.describedBy}
        className={getFormControlClasses({
          hasError: field.hasError,
          className: cn(
            'min-h-24 resize-y',
            className,
          ),
        })}
      />

      <FieldMessages
        helperText={helperText}
        helperId={field.helperId}
        error={error}
        errorId={field.errorId}
      />
    </div>
  )
}
