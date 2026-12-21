
import {
  CircleAlert,
  RefreshCw,
} from 'lucide-react'

import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'

export function ErrorState({
  title = 'Something went wrong',
  description = 'Please try again.',
  onRetry,
  retrying = false,
  retryLabel = 'Try again',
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
          'rounded-xl bg-danger-soft text-danger',
        )}
      >
        <CircleAlert className="h-6 w-6" />
      </div>

      <div role="alert" className="space-y-2">
        <h2 className="text-base font-semibold text-text-primary">
          {title}
        </h2>

        {description && (
          <p className="max-w-sm text-sm leading-relaxed text-text-secondary">
            {description}
          </p>
        )}
      </div>

      {typeof onRetry === 'function' && (
        <Button
          variant="secondary"
          size="sm"
          loading={retrying}
          loadingText="Retrying..."
          onClick={onRetry}
          leftIcon={
            <RefreshCw className="h-4 w-4" />
          }
          className="mt-2"
        >
          {retryLabel}
        </Button>
      )}
    </div>
  )
}
