import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { MfaForm } from './MfaForm'

export const metadata: Metadata = { title: 'Two-step verification' }

export default function MfaPage() {
  return (
    <AuthShell
      title="Two-step verification"
      subtitle="Your account has an authenticator app enrolled. Enter the current code to finish signing in."
      asideTitle="A second lock on your account."
      asideCopy="Employers and admins use TOTP two-step verification so a stolen password alone cannot access hiring data."
    >
      <MfaForm />
    </AuthShell>
  )
}
