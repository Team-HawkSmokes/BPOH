'use client'

import { useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { api, fieldError, messageOf } from '@/lib/api'
import { passwordChecks, passwordCheckLabels, type PasswordCheck } from '@remotebpo/shared'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'

const CHECKS: PasswordCheck[] = ['length', 'lower', 'upper', 'number', 'symbol']

export function ResetForm() {
  const params = useSearchParams()
  const router = useRouter()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const checks = useMemo(() => passwordChecks(password), [password])

  if (!token) {
    return <Alert tone="error" title="This link is invalid" description="Request a new password reset email to continue." />
  }

  if (done) {
    return (
      <div className="stack">
        <Alert tone="success" title="Password changed" description="Sign in with your new password. All other sessions have been signed out." />
        <Button onClick={() => router.push('/login')} wide>
          Sign in
        </Button>
      </div>
    )
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password !== confirm) {
      setFieldErrors({ confirm: 'Passwords do not match' })
      return
    }
    setBusy(true)
    setError(null)
    try {
      await api('auth/reset-password', { method: 'POST', body: { token, password } })
      setDone(true)
    } catch (err) {
      setError(messageOf(err))
      setFieldErrors({ password: fieldError(err, 'password') ?? '', token: fieldError(err, 'token') ?? '' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Could not reset the password" description={error} iconSize={18} /> : null}
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        value={password}
        error={fieldErrors.password || undefined}
        onChange={(e) => setPassword(e.target.value)}
      />
      <ul className="password-rules" aria-label="Password requirements">
        {CHECKS.map((check) => (
          <li key={check} className={checks[check] ? 'ok' : undefined}>
            {passwordCheckLabels[check]}
          </li>
        ))}
      </ul>
      <Field
        label="Confirm new password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        value={confirm}
        error={fieldErrors.confirm || undefined}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <Button type="submit" disabled={busy || !CHECKS.every((check) => checks[check])} wide>
        {busy ? 'Saving...' : 'Set new password'}
      </Button>
    </form>
  )
}
