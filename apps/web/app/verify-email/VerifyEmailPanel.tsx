'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'

export function VerifyEmailPanel() {
  const params = useSearchParams()
  const token = params.get('token')
  const [state, setState] = useState<'idle' | 'working' | 'verified' | 'error'>(token ? 'working' : 'idle')
  const [message, setMessage] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [resent, setResent] = useState<string | null>(null)
  const [resendError, setResendError] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    api<{ message: string }>('auth/verify-email', { method: 'POST', body: { token } })
      .then((result) => {
        setMessage(result.message)
        setState('verified')
      })
      .catch((err) => {
        setMessage(messageOf(err))
        setState('error')
      })
  }, [token])

  async function resend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResendError(null)
    try {
      const result = await api<{ message: string }>('auth/verify-email/resend', { method: 'POST', body: { email } })
      setResent(result.message)
    } catch (err) {
      setResendError(messageOf(err))
    }
  }

  return (
    <div className="stack">
      {state === 'working' ? <Alert tone="info" title="Confirming your email..." description="This only takes a moment." /> : null}
      {state === 'verified' ? (
        <>
          <Alert tone="success" title="Email confirmed" description={message ?? 'You can sign in now.'} />
          <Button href="/login" wide>
            Sign in
          </Button>
        </>
      ) : null}
      {state === 'error' ? (
        <>
          <Alert tone="error" title="We could not confirm that link" description={message ?? 'The link may have expired.'} />
          <p className="small-text">Enter your email below and we will send a fresh confirmation link.</p>
        </>
      ) : null}
      {state !== 'verified' ? (
        <form className="auth-form" onSubmit={resend} noValidate>
          {resent ? <Alert tone="success" title="Email sent" description={resent} /> : null}
          {resendError ? <Alert tone="error" title="Could not resend" description={resendError} iconSize={18} /> : null}
          <Field
            label="Email address"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hint="At most one email per minute per account."
          />
          <Button type="submit" variant="secondary" wide>
            Resend confirmation link
          </Button>
        </form>
      ) : null}
      <p className="small-text">
        Wrong account? <Link href="/register">Create a new one</Link> or <Link href="/login">sign in</Link>.
      </p>
    </div>
  )
}
