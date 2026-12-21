
import { cn } from '../../lib/cn'
import { getFormControlClasses } from '../../lib/formStyles'
import { useFormField } from '../../hooks/useFormField'
import { FieldLabel, FieldMessages } from './FormField'

export function Input({
  id,
  label,
  helperText,
  error,
  required = false,
  disabled = false,
  type = 'text',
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

      <input
        {...props}
        id={field.fieldId}
        type={type}
        required={required}
        disabled={disabled}
        aria-invalid={
          field.hasError ? true : ariaInvalid
        }
        aria-describedby={field.describedBy}
        className={getFormControlClasses({
          hasError: field.hasError,
          className,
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
