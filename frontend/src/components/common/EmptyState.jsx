
import { Inbox } from 'lucide-react'
import { cn } from '../../lib/cn'

export function EmptyState({
  title = 'Nothing here yet',
  description,
  icon: Icon = Inbox,
  action,
  className,
}) {
  return (
    <div
      className={cn(
        'flex min-h-56 flex-col items-center justify-center',
        'gap-3 px-6 py-10 text-center',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'flex h-12 w-12 items-center justify-center',
          'rounded-xl bg-primary/10 text-primary',
        )}
      >
        <Icon className="h-6 w-6" />
      </div>

      <h2 className="text-base font-semibold text-text-primary">
        {title}
      </h2>

      {description && (
        <p className="max-w-sm text-sm leading-relaxed text-text-secondary">
          {description}
        </p>
      )}

      {action && (
        <div className="mt-2">
          {action}
        </div>
      )}
    </div>
  )
}
