'use client'

import { useState } from 'react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'

export function ForgotForm() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ message: string }>('auth/forgot-password', { method: 'POST', body: { email } })
      setMessage(result.message)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  if (message) {
    return (
      <div className="stack">
        <Alert tone="success" title="Check your inbox" description={message} />
        <p className="small-text">The reset link works once and expires after 60 minutes.</p>
        <Button href="/login" wide>
          Back to sign in
        </Button>
      </div>
    )
  }

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Something went wrong" description={error} iconSize={18} /> : null}
      <p className="small-text">
        Enter the email on your account. For your privacy we show the same message whether or not an account exists.
      </p>
      <Field
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Button type="submit" disabled={busy} wide>
        {busy ? 'Sending...' : 'Send reset link'}
      </Button>
    </form>
  )
}
