import { Suspense } from 'react'
import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { LoginForm } from './LoginForm'
import { getMe } from '@/lib/server-api'
import { safeNext } from '@/lib/session'
import { redirect } from 'next/navigation'
import { LogoutButton } from '@/components/layout/LogoutButton'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; switch?: string }> }) {
  const params = await searchParams
  const me = await getMe()
  if (me && params.switch !== '1') redirect(safeNext(params.next, me.homePath))
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to track applications, message employers and keep your profile current."
      asideTitle={<>Verified work, without the <em>guesswork.</em></>}
      asideCopy="RemoteBPO Hub checks the business behind every listing, so you can focus on finding the right role."
      points={['Profile match scores for every role', 'Applications snapshot your profile automatically']}
      footer={
        <>
          New to RemoteBPO Hub? <a href="/register">Create an account</a>
        </>
      }
    >
      {me ? <div className="stack"><p>Signed in as {me.fullName || me.email}. Sign out to change accounts.</p><LogoutButton /></div> : null}
      <Suspense fallback={<p className="small-text">Loading...</p>}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  )
}
