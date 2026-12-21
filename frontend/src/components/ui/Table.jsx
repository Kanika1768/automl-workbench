
import { cn } from '../../lib/cn'

export function Table({
  children,
  caption,
  className,
  containerClassName,
  ...props
}) {
  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-lg',
        'border border-border bg-surface',
        containerClassName,
      )}
    >
      <table
        {...props}
        className={cn(
          'w-full border-collapse text-left text-sm',
          className,
        )}
      >
        {caption && (
          <caption className="sr-only">
            {caption}
          </caption>
        )}

        {children}
      </table>
    </div>
  )
}

export function TableHeader({
  children,
  className,
  ...props
}) {
  return (
    <thead
      {...props}
      className={cn(
        'border-b border-border bg-background',
        className,
      )}
    >
      {children}
    </thead>
  )
}

export function TableBody({
  children,
  className,
  ...props
}) {
  return (
    <tbody
      {...props}
      className={cn(
        'divide-y divide-border',
        className,
      )}
    >
      {children}
    </tbody>
  )
}

export function TableRow({
  children,
  className,
  ...props
}) {
  return (
    <tr
      {...props}
      className={cn(
        'transition-colors hover:bg-primary/5',
        'motion-reduce:transition-none',
        className,
      )}
    >
      {children}
    </tr>
  )
}

export function TableHead({
  children,
  scope = 'col',
  className,
  ...props
}) {
  return (
    <th
      {...props}
      scope={scope}
      className={cn(
        'whitespace-nowrap px-4 py-3',
        'text-xs font-semibold text-text-secondary',
        className,
      )}
    >
      {children}
    </th>
  )
}

export function TableCell({
  children,
  className,
  ...props
}) {
  return (
    <td
      {...props}
      className={cn(
        'px-4 py-3 align-middle text-text-primary',
        className,
      )}
    >
      {children}
    </td>
  )
}
