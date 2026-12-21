
import { ShieldAlert } from 'lucide-react'

import { AuthLayout } from './AuthLayout'

import { Button } from '../ui/Button'
import { Alert } from '../ui/Alert'
import { Spinner } from '../ui/Spinner'

import { useAuth } from '../../hooks/useAuth'


export function AuthStatusScreen() {
  const {
    status,
    error,
    logout,
  } = useAuth()


  async function handleRetryLogout() {
    try {
      await logout()
    } catch {
      // AuthProvider retains the logout failure state.
    }
  }


  if (status === 'logout-failed') {
    return (
      <AuthLayout
        title="Logout incomplete"
        description="Your local authentication has been cleared."
      >

        <div className="space-y-5">

          <ShieldAlert
            size={36}
            className="text-warning"
            aria-hidden="true"
          />

          <Alert
            variant="warning"
            title="Server logout unconfirmed"
          >
            {error ||
              'Please retry logout before continuing.'}
          </Alert>

          <Button
            className="w-full"
            onClick={handleRetryLogout}
          >
            Retry logout
          </Button>

        </div>

      </AuthLayout>
    )
  }


  const signingOut =
    status === 'signing-out'

  const title = signingOut
    ? 'Signing out'
    : 'Checking your session'


  return (
    <AuthLayout
      title={title}
      description="Please wait a moment."
    >

      <div
        role="status"
        className="flex items-center gap-3 py-4 text-sm text-text-secondary"
      >

        <Spinner
          decorative
          size="lg"
          className="text-primary"
        />

        <span>
          {signingOut
            ? 'Ending your browser session...'
            : 'Connecting to your workspace...'}
        </span>

      </div>

    </AuthLayout>
  )
}
