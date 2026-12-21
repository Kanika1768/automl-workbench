
import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeDisabled = false,
  className,
}) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog) {
      return
    }

    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  function handleCancel(event) {
    event.preventDefault()

    if (!closeDisabled) {
      onClose?.()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={
        description ? descriptionId : undefined
      }
      onCancel={handleCancel}
      className={cn(
        'fixed inset-0 m-auto',
        'w-[calc(100%-2rem)] max-w-lg',
        'max-h-[calc(100dvh-2rem)] overflow-y-auto',
        'rounded-xl border border-border',
        'bg-surface p-0 text-text-primary shadow-xl',
        'backdrop:bg-black/40',
        className,
      )}
    >
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <h2
            id={titleId}
            className="text-lg font-semibold"
          >
            {title}
          </h2>

          <button
            type="button"
            aria-label="Close dialog"
            disabled={closeDisabled}
            onClick={onClose}
            className={cn(
              'rounded-md p-1.5 text-text-secondary',
              'hover:bg-background hover:text-text-primary',
              'disabled:opacity-50',
            )}
          >
            <X
              aria-hidden="true"
              className="h-5 w-5"
            />
          </button>
        </div>

        {description && (
          <p
            id={descriptionId}
            className="text-sm leading-relaxed text-text-secondary"
          >
            {description}
          </p>
        )}

        {children}
      </div>

      {footer && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-end gap-2',
            'border-t border-border px-6 py-4',
          )}
        >
          {footer}
        </div>
      )}
    </dialog>
  )
}
