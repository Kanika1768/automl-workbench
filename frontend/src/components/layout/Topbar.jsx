
import {
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
} from 'lucide-react'

import { useLocation } from 'react-router-dom'
import { getPageTitle } from '../../config/navigation'

export function Topbar({
  sidebarCollapsed,
  onToggleSidebar,
  mobileOpen,
  onOpenMobile,
}) {
  const { pathname } = useLocation()
  const pageTitle = getPageTitle(pathname)

  const SidebarIcon = sidebarCollapsed
    ? PanelLeftOpen
    : PanelLeftClose

  return (
    <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6">

      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Open navigation"
          aria-controls="mobile-sidebar"
          aria-expanded={mobileOpen}
          onClick={onOpenMobile}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-background lg:hidden"
        >
          <Menu
            aria-hidden="true"
            className="h-5 w-5"
          />
        </button>

        <button
          type="button"
          aria-label={
            sidebarCollapsed
              ? 'Expand sidebar'
              : 'Collapse sidebar'
          }
          aria-controls="desktop-sidebar"
          aria-expanded={!sidebarCollapsed}
          onClick={onToggleSidebar}
          className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-background lg:flex"
        >
          <SidebarIcon
            aria-hidden="true"
            className="h-5 w-5"
          />
        </button>

        <div
          aria-hidden="true"
          className="hidden h-6 w-px bg-border sm:block"
        />

        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 items-center gap-2 text-sm"
        >
          <span className="hidden text-text-secondary sm:inline">
            Workspace
          </span>

          <ChevronRight
            aria-hidden="true"
            className="hidden h-4 w-4 shrink-0 text-text-secondary sm:block"
          />

          <span
            aria-current="page"
            className="truncate font-medium text-text-primary"
          >
            {pageTitle}
          </span>
        </nav>
      </div>

      <span className="hidden shrink-0 text-xs font-medium text-text-secondary md:inline">
        Machine Learning Workspace
      </span>
    </header>
  )
}
