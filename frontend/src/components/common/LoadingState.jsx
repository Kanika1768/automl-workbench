
import { cn } from '../../lib/cn'
import { Spinner } from '../ui/Spinner'

export function LoadingState({
  title = 'Loading...',
  description,
  className,
}) {
  return (
    <div
      role="status"
      className={cn(
        'flex min-h-48 flex-col items-center justify-center',
        'gap-3 px-6 py-10 text-center',
        className,
      )}
    >
      <Spinner
        size="lg"
        decorative
        className="text-primary"
      />

      <p className="text-sm font-semibold text-text-primary">
        {title}
      </p>

      {description && (
        <p className="max-w-sm text-sm leading-relaxed text-text-secondary">
          {description}
        </p>
      )}
    </div>
  )
}
