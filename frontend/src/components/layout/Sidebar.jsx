
import { UserRound } from 'lucide-react'
import { Brand } from './Brand'
import { SidebarNav } from './SidebarNav'
import { cn } from '../../lib/cn'

export function Sidebar({
  collapsed = false,
}) {
  return (
    <aside
      id="desktop-sidebar"
      aria-label="Desktop workspace sidebar"
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col',
        'border-r border-border bg-surface lg:flex',
        'transition-[width] duration-200',
        'motion-reduce:transition-none',
        collapsed ? 'w-20' : 'w-64',
      )}
    >
      <div className="flex min-h-20 items-center border-b border-border px-4">
        <Brand
          collapsed={collapsed}
          className="w-full"
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-6">
        <SidebarNav collapsed={collapsed} />
      </div>

      <div className="border-t border-border p-4">
        <div
          className={cn(
            'flex items-center gap-3',
            collapsed && 'justify-center',
          )}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <UserRound
              aria-hidden="true"
              className="h-5 w-5"
            />
          </div>

          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-text-primary">
                My workspace
              </p>

              <p className="text-xs text-text-secondary">
                Personal workspace
              </p>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
