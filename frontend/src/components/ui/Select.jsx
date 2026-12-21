
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { getFormControlClasses } from '../../lib/formStyles'
import { useFormField } from '../../hooks/useFormField'
import { FieldLabel, FieldMessages } from './FormField'

export function Select({
  id,
  label,
  helperText,
  error,
  required = false,
  disabled = false,
  placeholder,
  children,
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

      <div className="relative">
        <select
          {...props}
          id={field.fieldId}
          required={required}
          disabled={disabled}
          aria-invalid={
            field.hasError ? true : ariaInvalid
          }
          aria-describedby={field.describedBy}
          className={getFormControlClasses({
            hasError: field.hasError,
            className: cn(
              'appearance-none pr-10',
              className,
            ),
          })}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}

          {children}
        </select>

        <ChevronDown
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute right-3 top-1/2',
            'h-4 w-4 -translate-y-1/2 text-text-secondary',
          )}
        />
      </div>

      <FieldMessages
        helperText={helperText}
        helperId={field.helperId}
        error={error}
        errorId={field.errorId}
      />
    </div>
  )
}
