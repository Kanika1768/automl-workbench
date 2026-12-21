
import { Brand } from './Brand'
import { SidebarNav } from './SidebarNav'
import { WorkspaceProfile } from './WorkspaceProfile'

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

      <WorkspaceProfile collapsed={collapsed} />

    </aside>
  )
}
