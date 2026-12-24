'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, ApiError, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field } from '@/components/ui/Field'

type Me = { homePath: string; mfa: { enrolled: boolean; level: 'aal1' | 'aal2' } }

export function MfaForm() {
  const router = useRouter()
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp')
  const [code, setCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [sessionReady, setSessionReady] = useState(false)
  const [retry, setRetry] = useState(0)
  const [home, setHome] = useState('/candidate/dashboard')

  useEffect(() => {
    let active = true
    setChecking(true)
    setError(null)
    api<Me>('auth/me')
      .then((me) => {
        if (!active) return
        setHome(me.homePath)
        if (!me.mfa.enrolled) router.replace(me.homePath)
        else if (me.mfa.level === 'aal2') router.replace(me.homePath)
        else { setSessionReady(true); setChecking(false) }
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 401) router.replace('/login?next=%2Fmfa')
        else { setError(messageOf(err)); setChecking(false) }
      })
    return () => { active = false }
  }, [router, retry])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const body = mode === 'totp' ? { code } : { recoveryCode }
      await api('auth/mfa/verify', { method: 'POST', body })
      router.replace(home)
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  if (checking) return <p className="small-text">Checking your session...</p>
  if (!sessionReady) return <Alert tone="error" title="Could not check your session" description={error ?? 'Please try again.'}
    action={<Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>Try again</Button>} />

  return (
    <form className="auth-form" onSubmit={submit} noValidate>
      {error ? <Alert tone="error" title="Could not verify" description={error} iconSize={18} /> : null}
      <p className="small-text">
        Open your authenticator app and enter the 6-digit code for RemoteBPO Hub. The code changes every 30 seconds.
      </p>
      {mode === 'totp' ? (
        <Field
          label="6-digit code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          hint="Codes are single-use. If it keeps failing, wait for the next code."
        />
      ) : (
        <Field
          label="Recovery code"
          name="recoveryCode"
          autoComplete="off"
          required
          value={recoveryCode}
          onChange={(e) => setRecoveryCode(e.target.value)}
          hint="Each recovery code works once."
        />
      )}
      <Button type="submit" disabled={busy || (mode === 'totp' ? code.length !== 6 : !recoveryCode)} wide>
        {busy ? 'Verifying...' : 'Verify and continue'}
      </Button>
      <button
        type="button"
        className="text-button"
        onClick={() => {
          setMode(mode === 'totp' ? 'recovery' : 'totp')
          setError(null)
        }}
      >
        {mode === 'totp' ? 'Use a recovery code instead' : 'Use my authenticator app'}
      </button>
    </form>
  )
}
