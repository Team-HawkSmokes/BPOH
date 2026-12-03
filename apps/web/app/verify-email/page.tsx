import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { VerifyEmailPanel } from './VerifyEmailPanel'

export const metadata: Metadata = { title: 'Confirm your email' }

export default function VerifyEmailPage() {
  return (
    <AuthShell
      title="Confirm your email"
      subtitle="Email confirmation protects your account and unlocks applications."
      asideTitle="One small step for a safer marketplace."
      asideCopy="Confirmed emails make it harder for fraudulent employers to operate and keep candidates protected."
    >
      <Suspense fallback={<p className="small-text">Loading...</p>}>
        <VerifyEmailPanel />
      </Suspense>
    </AuthShell>
  )
}
