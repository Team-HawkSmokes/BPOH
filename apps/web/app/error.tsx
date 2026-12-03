'use client'

import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/States'

/** Route-level error boundary. The request id in the copy helps support find the server log. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="error-page">
      <ErrorState
        icon={AlertTriangle}
        headingLevel={1}
        title="Something went wrong"
        description={
          error.digest
            ? `We could not finish loading this page. Quote reference ${error.digest} if you contact support.`
            : 'We could not finish loading this page. Try again, or come back in a moment.'
        }
        action={
          <div className="row">
            <Button onClick={reset}>Try again</Button>
            <Button href="/" variant="secondary">
              Go home
            </Button>
          </div>
        }
      />
    </main>
  )
}
