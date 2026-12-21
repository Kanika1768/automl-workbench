
import { useId } from 'react'

export function useFormField({
  id,
  helperText,
  error,
  describedBy,
}) {
  const generatedId = useId()

  const fieldId = id ?? generatedId
  const helperId = `${fieldId}-helper`
  const errorId = `${fieldId}-error`

  const descriptionIds = [
    describedBy,
    helperText ? helperId : null,
    error ? errorId : null,
  ].filter(Boolean).join(' ')

  return {
    fieldId,
    helperId,
    errorId,
    hasError: Boolean(error),
    describedBy: descriptionIds || undefined,
  }
}
