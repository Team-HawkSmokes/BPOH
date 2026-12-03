import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { ResetForm } from './ResetForm'

export const metadata: Metadata = { title: 'Choose a new password' }

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Your reset link works once and expires after 60 minutes."
      asideTitle="Back to work, safely."
      asideCopy="Changing your password signs out every other device so nobody else keeps access."
    >
      <Suspense fallback={<p className="small-text">Loading...</p>}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  )
}
