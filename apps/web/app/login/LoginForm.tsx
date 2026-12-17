'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { api, fieldError, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'
import { safeNext } from '@/lib/session'

type LoginResponse = { status: 'ok' | 'mfa_required'; user: { homePath: string } }

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const next = params.get('next')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      const result = await api<LoginResponse>('auth/login', { method: 'POST', body: { email, password } })
      if (result.status === 'mfa_required') {
        router.replace('/mfa')
      } else {
        router.replace(safeNext(next, result.user.homePath))
      }
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
      setFieldErrors({ email: fieldError(err, 'email') ?? '', password: fieldError(err, 'password') ?? '' })
      setBusy(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Could not sign in" description={error} iconSize={18} /> : null}
      <Field
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        error={fieldErrors.email || undefined}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        error={fieldErrors.password || undefined}
        onChange={(e) => setPassword(e.target.value)}
      />
      <div className="auth-links">
        <Link href="/forgot-password">Forgot your password?</Link>
        <Link href="/verify-email">Resend verification</Link>
      </div>
      <Button type="submit" disabled={busy} wide>
        {busy ? 'Signing in...' : 'Sign in'}
      </Button>
    </form>
  )
}
