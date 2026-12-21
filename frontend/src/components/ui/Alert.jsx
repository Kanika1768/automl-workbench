
import {
  CircleCheck,
  TriangleAlert,
  CircleAlert,
  Info,
} from 'lucide-react'

import { cn } from '../../lib/cn'

const variants = {
  success: {
    icon: CircleCheck,
    classes: 'bg-success-soft text-success',
  },
  warning: {
    icon: TriangleAlert,
    classes: 'bg-warning-soft text-warning',
  },
  danger: {
    icon: CircleAlert,
    classes: 'bg-danger-soft text-danger',
  },
  info: {
    icon: Info,
    classes: 'bg-info-soft text-info',
  },
}

export function Alert({
  title,
  children,
  variant = 'info',
  className,
  role,
  ...props
}) {
  const config = Object.hasOwn(variants, variant)
    ? variants[variant]
    : variants.info

  const Icon = config.icon

  return (
    <div
      {...props}
      role={role ?? (
        variant === 'danger' ? 'alert' : 'status'
      )}
      className={cn(
        'flex items-start gap-3 rounded-lg p-4',
        config.classes,
        className,
      )}
    >
      <Icon
        aria-hidden="true"
        className="mt-0.5 h-5 w-5 shrink-0"
      />

      <div className="min-w-0 space-y-1">
        {title && (
          <p className="text-sm font-semibold">
            {title}
          </p>
        )}

        {children && (
          <div className="text-sm leading-relaxed">
            {children}
          </div>
        )}
      </div>
    </div>
  )
}
