import type { Metadata } from 'next'
import { SearchX } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Button } from '@/components/ui/Button'
import { ErrorState } from '@/components/ui/States'

export const metadata: Metadata = { title: 'Page not found' }

/** 404 (BUILD_SPEC §9 system screens). */
export default function NotFound() {
  return (
    <PublicLayout>
      <div className="error-page">
        <ErrorState
          icon={SearchX}
          headingLevel={1}
          title="We couldn’t find that page"
          description="The link may be broken, or the page may have moved. Browse verified remote BPO jobs instead."
          action={
            <Button href="/jobs" variant="secondary" size="small">
              Browse jobs
            </Button>
          }
        />
      </div>
    </PublicLayout>
  )
}
