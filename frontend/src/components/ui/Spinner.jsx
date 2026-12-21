
import { LoaderCircle } from 'lucide-react'
import { cn } from '../../lib/cn'

const sizes = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-8 w-8',
  xl: 'h-12 w-12',
}

export function Spinner({
  size = 'md',
  label = 'Loading',
  decorative = false,
  className,
}) {
  return (
    <span
      role={decorative ? undefined : 'status'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        className,
      )}
    >
      <LoaderCircle
        aria-hidden="true"
        className={cn(
          'motion-safe:animate-spin',
          sizes[size] ?? sizes.md,
        )}
      />
    </span>
  )
}
