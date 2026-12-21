
import { NavLink } from 'react-router-dom'
import { navigationItems } from '../../config/navigation'
import { cn } from '../../lib/cn'

export function SidebarNav({
  collapsed = false,
  onNavigate,
}) {
  return (
    <nav aria-label="Workspace navigation">
      {!collapsed && (
        <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
          Workspace
        </p>
      )}

      <ul className="space-y-1">
        {navigationItems.map((item) => {
          const Icon = item.icon

          return (
            <li key={item.path}>
              <NavLink
                to={item.path}
                end={item.end}
                onClick={onNavigate}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5',
                    'text-sm font-medium',
                    'transition-colors motion-reduce:transition-none',
                    collapsed && 'justify-center px-2',
                    isActive
                      ? 'bg-primary text-white'
                      : 'text-text-secondary hover:bg-background hover:text-text-primary',
                  )
                }
              >
                <Icon
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0"
                />

                {!collapsed && (
                  <span className="truncate">
                    {item.label}
                  </span>
                )}
              </NavLink>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
