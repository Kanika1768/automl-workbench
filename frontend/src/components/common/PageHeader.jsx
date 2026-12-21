
import { cn } from '../../lib/cn'

export function PageHeader({
  title,
  description,
  breadcrumb,
  actions,
  className,
}) {
  return (
    <header
      className={cn(
        'flex flex-col gap-4',
        'sm:flex-row sm:items-start sm:justify-between',
        className,
      )}
    >
      <div className="min-w-0 space-y-2">
        {breadcrumb && (
          <div className="text-xs font-medium text-text-secondary">
            {breadcrumb}
          </div>
        )}

        <h1
          className={cn(
            'break-words text-2xl font-bold tracking-tight',
            'text-text-primary sm:text-3xl',
          )}
        >
          {title}
        </h1>

        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-text-secondary">
            {description}
          </p>
        )}
      </div>

      {actions && (
        <div
          className={cn(
            'flex shrink-0 flex-wrap items-center gap-2',
            'sm:justify-end',
          )}
        >
          {actions}
        </div>
      )}
    </header>
  )
}
