
import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'

import { Sidebar } from './Sidebar'
import { MobileSidebar } from './MobileSidebar'
import { Topbar } from './Topbar'

export function WorkspaceLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const desktopQuery = window.matchMedia(
      '(min-width: 1024px)',
    )

    function handleBreakpointChange(event) {
      if (event.matches) {
        setMobileOpen(false)
      }
    }

    desktopQuery.addEventListener(
      'change',
      handleBreakpointChange,
    )

    return () => {
      desktopQuery.removeEventListener(
        'change',
        handleBreakpointChange,
      )
    }
  }, [])

  return (
    <div className="flex min-h-dvh bg-background">

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar collapsed={sidebarCollapsed} />

      <MobileSidebar
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() =>
            setSidebarCollapsed((current) => !current)
          }
          mobileOpen={mobileOpen}
          onOpenMobile={() => setMobileOpen(true)}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
