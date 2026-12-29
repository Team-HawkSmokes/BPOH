import { Button } from '@/components/ui/Button'
import { safeNext } from '@/lib/session'

export default async function SessionUnavailable({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next)
  return <main className="page-shell stack" style={{ paddingBlock: 48 }}>
    <h1>We could not restore your session</h1>
    <p>The service is temporarily unavailable. Your account has not been signed out.</p>
    <div className="row"><Button href={next}>Try again</Button><Button href="/" variant="secondary">Go home</Button></div>
  </main>
}
