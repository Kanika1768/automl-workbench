
import { Link } from 'react-router-dom'
import { cn } from '../../lib/cn'

export function Brand({
  collapsed = false,
  onClick,
  className,
}) {
  return (
    <Link
      to="/"
      onClick={onClick}
      aria-label="AutoML Workbench home"
      className={cn(
        'flex min-w-0 items-center gap-3 rounded-lg',
        collapsed && 'justify-center',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white"
      >
        AW
      </div>

      {!collapsed && (
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight text-text-primary">
            AutoML Workbench
          </p>

          <p className="mt-1 text-xs text-text-secondary">
            Machine learning workspace
          </p>
        </div>
      )}
    </Link>
  )
}
