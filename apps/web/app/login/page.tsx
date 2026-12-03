import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { LoginForm } from './LoginForm'

export const metadata: Metadata = { title: 'Sign in' }

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to track applications, message employers and keep your profile current."
      asideTitle="Verified work, without the guesswork."
      asideCopy="RemoteBPO Hub checks the business behind every listing, so you can focus on finding the right role."
      points={['Profile match scores for every role', 'Applications snapshot your profile automatically']}
      footer={
        <>
          New to RemoteBPO Hub? <a href="/register">Create an account</a>
        </>
      }
    >
      <Suspense fallback={<p className="small-text">Loading...</p>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  )
}
