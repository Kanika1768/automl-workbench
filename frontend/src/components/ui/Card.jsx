
import { cn } from '../../lib/cn'

export function Card({
  children,
  className,
  ...props
}) {
  return (
    <div
      {...props}
      className={cn(
        'rounded-xl border border-border bg-surface shadow-sm',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function CardHeader({
  children,
  className,
  ...props
}) {
  return (
    <div
      {...props}
      className={cn(
        'flex flex-col gap-1.5 p-6',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function CardTitle({
  children,
  as: Component = 'h2',
  className,
  ...props
}) {
  return (
    <Component
      {...props}
      className={cn(
        'text-lg font-semibold tracking-tight text-text-primary',
        className,
      )}
    >
      {children}
    </Component>
  )
}

export function CardDescription({
  children,
  className,
  ...props
}) {
  return (
    <p
      {...props}
      className={cn(
        'text-sm leading-relaxed text-text-secondary',
        className,
      )}
    >
      {children}
    </p>
  )
}

export function CardContent({
  children,
  className,
  ...props
}) {
  return (
    <div
      {...props}
      className={cn('p-6 pt-0', className)}
    >
      {children}
    </div>
  )
}

export function CardFooter({
  children,
  className,
  ...props
}) {
  return (
    <div
      {...props}
      className={cn(
        'flex flex-wrap items-center gap-3 border-t border-border p-6',
        className,
      )}
    >
      {children}
    </div>
  )
}
