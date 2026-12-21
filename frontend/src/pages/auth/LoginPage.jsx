
import { useState } from 'react'

import {
  Link,
  useLocation,
} from 'react-router-dom'

import { ArrowRight } from 'lucide-react'

import { AuthLayout } from '../../components/auth/AuthLayout'
import { PasswordInput } from '../../components/auth/PasswordInput'

import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Alert } from '../../components/ui/Alert'

import { useAuth } from '../../hooks/useAuth'


export function LoginPage() {
  const {
    login,
    status,
    error,
    clearError,
  } = useAuth()

  const location = useLocation()

  const [email, setEmail] = useState(
    location.state?.registeredEmail || ''
  )

  const [password, setPassword] = useState('')

  const submitting = status === 'authenticating'

  const registrationSuccessful =
    location.state?.registrationSuccessful === true


  async function handleSubmit(event) {
    event.preventDefault()

    if (submitting) {
      return
    }

    clearError()

    try {
      await login({
        email: email.trim(),
        password,
      })
    } catch {
      // AuthProvider exposes the authentication error.
    } finally {
      setPassword('')
    }
  }


  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to continue to your machine learning workspace."
      footer={
        <>
          New to AutoML Workbench?{' '}

          <Link
            to="/register"
            onClick={clearError}
            className="font-semibold text-primary hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >

      <form
        onSubmit={handleSubmit}
        className="space-y-5"
      >

        {registrationSuccessful && !error && (
          <Alert
            variant="success"
            title="Account created"
          >
            Your account is ready.
            Sign in to get started.
          </Alert>
        )}

        {error && (
          <Alert
            variant="danger"
            title="Unable to sign in"
          >
            {error}
          </Alert>
        )}

        <Input
          label="Email address"
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
          }}
          maxLength={255}
          disabled={submitting}
          required
        />

        <PasswordInput
          name="password"
          placeholder="Enter your password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
          }}
          maxLength={128}
          disabled={submitting}
          required
        />

        <Button
          type="submit"
          className="w-full"
          size="lg"
          loading={submitting}
          loadingText="Signing in..."
          rightIcon={
            <ArrowRight
              size={17}
              aria-hidden="true"
            />
          }
        >
          Sign in
        </Button>

      </form>

    </AuthLayout>
  )
}
