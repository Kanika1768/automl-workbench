
import { LogOut, UserRound } from 'lucide-react'

import { useAuth } from '../../hooks/useAuth'
import { cn } from '../../lib/cn'


function getInitials(fullName) {
  if (typeof fullName !== 'string') {
    return ''
  }

  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join('')
}


export function WorkspaceProfile({
  collapsed = false,
}) {
  const { user, logout, status } = useAuth()

  if (!user) {
    return null
  }

  const initials = getInitials(user.full_name)

  const signingOut = status === 'signing-out'


  async function handleLogout() {
    try {
      await logout()
    } catch {
      // AuthProvider handles unconfirmed server logout.
    }
  }


  return (
    <div
      className="space-y-3 border-t border-border p-4"
    >
      <div
        className={cn(
          'flex items-center gap-3',
          collapsed && 'justify-center',
        )}
        title={collapsed ? user.full_name : undefined}
      >
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary"
          aria-hidden="true"
        >
          {initials || (
            <UserRound className="h-5 w-5" />
          )}
        </div>

        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-sm font-semibold text-text-primary"
              title={user.full_name}
            >
              {user.full_name}
            </p>

            <p
              className="mt-1 truncate text-xs text-text-secondary"
              title={user.email}
            >
              {user.email}
            </p>
          </div>
        )}

        {collapsed && (
          <span className="sr-only">
            {user.full_name}
          </span>
        )}
      </div>

      <button
        type="button"
        aria-label="Sign out"
        title={collapsed ? 'Sign out' : undefined}
        onClick={handleLogout}
        disabled={signingOut}
        className={cn(
          'flex min-h-10 w-full items-center gap-3',
          'rounded-lg text-sm font-medium text-text-secondary',
          'transition-colors hover:bg-background hover:text-primary',
          'disabled:cursor-not-allowed disabled:opacity-50',
          collapsed ? 'justify-center' : 'px-3',
        )}
      >
        <LogOut
          className="h-5 w-5 shrink-0"
          aria-hidden="true"
        />

        {!collapsed && (
          <span>
            {signingOut ? 'Signing out...' : 'Sign out'}
          </span>
        )}
      </button>
    </div>
  )
}
