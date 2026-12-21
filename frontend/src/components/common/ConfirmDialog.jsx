
import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title = 'Confirm action',
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  pending = false,
  destructive = false,
  error,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      closeDisabled={pending}
      footer={
        <>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={onClose}
            autoFocus
          >
            {cancelLabel}
          </Button>

          <Button
            variant={
              destructive ? 'danger' : 'primary'
            }
            loading={pending}
            loadingText="Processing..."
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {error && (
        <Alert variant="danger">
          {error}
        </Alert>
      )}
    </Modal>
  )
}
