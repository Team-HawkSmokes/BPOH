'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, Circle, BriefcaseBusiness, UserRound } from 'lucide-react'
import { api, fieldError, messageOf } from '@/lib/api'
import { passwordChecks, passwordCheckLabels, PASSWORD_MAX_LENGTH, type PasswordCheck, type RegisterResponse } from '@remotebpo/shared'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'

const CHECKS: PasswordCheck[] = ['length', 'lower', 'upper', 'number', 'symbol']

export function RegisterForm() {
  const [role, setRole] = useState<'candidate' | 'employer'>('candidate')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<RegisterResponse | null>(null)
  const checks = useMemo(() => passwordChecks(password), [password])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password !== confirm) {
      setFieldErrors({ confirm: 'Passwords do not match' })
      return
    }
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      const result = await api<RegisterResponse>('auth/register', {
        method: 'POST',
        body: { fullName, email, password, role, privacyConsent: true },
      })
      setDone(result)
    } catch (err) {
      setError(messageOf(err))
      setFieldErrors({
        fullName: fieldError(err, 'fullName') ?? '',
        email: fieldError(err, 'email') ?? '',
        password: fieldError(err, 'password') ?? '',
      })
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="stack">
        <Alert
          tone="success"
          title={done.verificationRequired === false ? 'Registration complete' : 'Check your inbox'}
          description={done.message}
        />
        {done.verificationRequired !== false && (
          <p className="small-text">
            The link expires in 24 hours. If it does not arrive, check spam or <Link href="/verify-email">resend it</Link>.
          </p>
        )}
        <Button href="/login" wide>
          Go to sign in
        </Button>
      </div>
    )
  }

  return (
    <form className="auth-form register-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Could not create the account" description={error} iconSize={18} /> : null}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ marginBottom: 8 }}>
          I am joining as
        </legend>
        <div className="role-picker">
          <button
            type="button"
            className="role-option"
            aria-pressed={role === 'candidate'}
            onClick={() => setRole('candidate')}
          >
            <span className="role-option-heading">
              <UserRound size={17} aria-hidden="true" />
              <b>Job seeker</b>
              {role === 'candidate' ? <Check className="role-selected-icon" size={16} aria-hidden="true" /> : null}
            </span>
            <small>Find verified remote BPO roles and track applications.</small>
          </button>
          <button
            type="button"
            className="role-option"
            aria-pressed={role === 'employer'}
            onClick={() => setRole('employer')}
          >
            <span className="role-option-heading">
              <BriefcaseBusiness size={17} aria-hidden="true" />
              <b>Employer</b>
              {role === 'employer' ? <Check className="role-selected-icon" size={16} aria-hidden="true" /> : null}
            </span>
            <small>Post verified roles and manage your hiring pipeline.</small>
          </button>
        </div>
      </fieldset>
      <Field
        label="Full name"
        name="fullName"
        autoComplete="name"
        required
        value={fullName}
        error={fieldErrors.fullName || undefined}
        onChange={(e) => setFullName(e.target.value)}
      />
      <Field
        label="Work email"
        name="email"
        type="email"
        autoComplete="email"
        required
        hint={role === 'employer' ? 'Use your company domain, not a free email provider.' : undefined}
        value={email}
        error={fieldErrors.email || undefined}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        maxLength={PASSWORD_MAX_LENGTH}
        value={password}
        error={fieldErrors.password || undefined}
        onChange={(e) => setPassword(e.target.value)}
      />
      <ul className="password-rules" aria-label="Password requirements">
        {CHECKS.map((check) => (
          <li key={check} className={checks[check] ? 'ok' : undefined}>
            {checks[check] ? <Check size={15} aria-hidden="true" /> : <Circle size={14} aria-hidden="true" />}
            <span className="sr-only">{checks[check] ? 'Met: ' : 'Not met: '}</span>
            {passwordCheckLabels[check]}
          </li>
        ))}
      </ul>
      <Field
        label="Confirm password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        value={confirm}
        error={fieldErrors.confirm || undefined}
        onChange={(e) => setConfirm(e.target.value)}
      />
      <p className="small-text">
        By creating an account you agree to our <Link href="/terms">terms</Link> and acknowledge the{' '}
        <Link href="/privacy">privacy notice</Link>.
      </p>
      <Button type="submit" disabled={busy || !CHECKS.every((check) => checks[check])} wide>
        {busy ? 'Creating account...' : 'Create account'}
      </Button>
    </form>
  )
}
