
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { Brand } from './Brand'
import { SidebarNav } from './SidebarNav'

export function MobileSidebar({
  open,
  onClose,
}) {
  const dialogRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current

    if (!dialog) return

    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      id="mobile-sidebar"
      aria-label="Mobile workspace navigation"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-border bg-surface p-0 text-text-primary shadow-xl backdrop:bg-black/40 lg:hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex min-h-20 items-center justify-between gap-3 border-b border-border px-4">
          <Brand onClick={onClose} />

          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-background"
          >
            <X
              aria-hidden="true"
              className="h-5 w-5"
            />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-6">
          <SidebarNav onNavigate={onClose} />
        </div>

        <div className="border-t border-border p-4">
          <p className="text-sm font-semibold text-text-primary">
            My workspace
          </p>

          <p className="mt-1 text-xs text-text-secondary">
            Personal workspace
          </p>
        </div>
      </div>
    </dialog>
  )
}
