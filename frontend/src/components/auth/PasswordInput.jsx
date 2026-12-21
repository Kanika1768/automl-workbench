
import { useState } from 'react'

import {
  Eye,
  EyeOff,
} from 'lucide-react'

import { Input } from '../ui/Input'


export function PasswordInput({
  label = 'Password',
  disabled = false,
  className = '',
  ...props
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="space-y-2">

      <Input
        {...props}
        label={label}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={className}
      />

      <div className="flex justify-end">

        <button
          type="button"
          disabled={disabled}
          aria-pressed={visible}
          aria-label="Password visibility"
          onClick={() => {
            setVisible((previous) => !previous)
          }}
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-primary hover:text-primary-hover disabled:opacity-50"
        >

          {visible ? (
            <EyeOff
              size={15}
              aria-hidden="true"
            />
          ) : (
            <Eye
              size={15}
              aria-hidden="true"
            />
          )}

          {visible
            ? 'Hide password'
            : 'Show password'}

        </button>

      </div>

    </div>
  )
}
