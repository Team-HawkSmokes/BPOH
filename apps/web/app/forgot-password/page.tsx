import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { ForgotForm } from './ForgotForm'

export const metadata: Metadata = { title: 'Reset your password' }

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      subtitle="We will email you a single-use link to choose a new password."
      asideTitle="Account recovery that stays private."
      asideCopy="Reset requests never reveal whether an email is registered, and every existing session is ended when the password changes."
      footer={
        <>
          Remembered it? <a href="/login">Sign in</a>
        </>
      }
    >
      <ForgotForm />
    </AuthShell>
  )
}
