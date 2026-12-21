
import { Badge } from '../ui/Badge'

const statuses = {
  not_started: {
  label: 'Not started',
  variant: 'neutral',
},
  pending: {
    label: 'Pending',
    variant: 'neutral',
  },
  running: {
    label: 'Running',
    variant: 'info',
  },
  succeeded: {
    label: 'Succeeded',
    variant: 'success',
  },
  failed: {
    label: 'Failed',
    variant: 'danger',
  },
  success: {
    label: 'Success',
    variant: 'success',
  },
  skipped: {
    label: 'Skipped',
    variant: 'warning',
  },
}

export function StatusBadge({
  status,
  className,
}) {
  const config = Object.hasOwn(statuses, status)
    ? statuses[status]
    : {
        label: 'Unknown',
        variant: 'neutral',
      }

  return (
    <Badge
      variant={config.variant}
      dot
      className={className}
    >
      {config.label}
    </Badge>
  )
}
