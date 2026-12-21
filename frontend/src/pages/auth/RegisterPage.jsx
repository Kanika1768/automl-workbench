
import { useState } from 'react'

import {
  Link,
  useNavigate,
} from 'react-router-dom'

import { ArrowRight } from 'lucide-react'

import { AuthLayout } from '../../components/auth/AuthLayout'
import { PasswordInput } from '../../components/auth/PasswordInput'

import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Alert } from '../../components/ui/Alert'

import { useAuth } from '../../hooks/useAuth'


export function RegisterPage() {
  const {
    register,
    error,
    clearError,
  } = useAuth()

  const navigate = useNavigate()

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] =
    useState('')

  const [submitting, setSubmitting] =
    useState(false)

  const [validationErrors, setValidationErrors] =
    useState({})


  function validateForm() {
    const errors = {}

    if (fullName.trim().length < 2) {
      errors.fullName =
        'Enter at least two characters.'
    }

    if ([...password].length < 15) {
      errors.password =
        'Use at least 15 characters.'
    }

    if (password !== confirmPassword) {
      errors.confirmPassword =
        'Passwords do not match.'
    }

    setValidationErrors(errors)

    return Object.keys(errors).length === 0
  }


  async function handleSubmit(event) {
    event.preventDefault()

    if (submitting) {
      return
    }

    clearError()

    if (!validateForm()) {
      return
    }

    setSubmitting(true)

    try {
      await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
      })

      navigate('/login', {
        replace: true,
        state: {
          registrationSuccessful: true,
          registeredEmail: email.trim(),
        },
      })
    } catch {
      // AuthProvider exposes the registration error.
    } finally {
      setSubmitting(false)
    }
  }


  return (
    <AuthLayout
      title="Create your account"
      description="Start building, comparing and managing your machine learning models."
      footer={
        <>
          Already have an account?{' '}

          <Link
            to="/login"
            onClick={clearError}
            className="font-semibold text-primary hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >

      <form
        onSubmit={handleSubmit}
        className="space-y-5"
      >

        {error && (
          <Alert
            variant="danger"
            title="Unable to create account"
          >
            {error}
          </Alert>
        )}

        <Input
          label="Full name"
          name="fullName"
          autoComplete="name"
          placeholder="Your full name"
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value)
          }}
          error={validationErrors.fullName}
          maxLength={100}
          disabled={submitting}
          required
        />

        <Input
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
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
          autoComplete="new-password"
          placeholder="Create a strong password"
          helperText="Use at least 15 characters."
          value={password}
          onChange={(event) => {
            setPassword(event.target.value)
          }}
          error={validationErrors.password}
          maxLength={128}
          disabled={submitting}
          required
        />

        <PasswordInput
          label="Confirm password"
          name="confirmPassword"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value)
          }}
          error={validationErrors.confirmPassword}
          maxLength={128}
          disabled={submitting}
          required
        />

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={submitting}
          loadingText="Creating account..."
          rightIcon={
            <ArrowRight
              size={17}
              aria-hidden="true"
            />
          }
        >
          Create account
        </Button>

      </form>

    </AuthLayout>
  )
}
