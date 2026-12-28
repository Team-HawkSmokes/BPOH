import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/AuthShell'
import { RegisterForm } from './RegisterForm'
import { getMe } from '@/lib/server-api'
import { redirect } from 'next/navigation'

export const metadata: Metadata = { title: 'Create an account' }

export default async function RegisterPage() {
  const me = await getMe()
  if (me) redirect(me.homePath)
  return (
    <AuthShell
      title="Create your account"
      subtitle="One account for applying to verified roles or hiring verified talent."
      asideTitle={<>Trust is the <em>feature.</em></>}
      asideCopy="Every company is checked by a human before a role goes live. Every candidate sees who is hiring and how they respond."
      points={['Free for candidates, always', 'Report a listing in one click']}
      footer={
        <>
          Already have an account? <a href="/login">Sign in</a>
        </>
      }
    >
      <RegisterForm />
    </AuthShell>
  )
}
