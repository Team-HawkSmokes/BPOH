import { Suspense } from 'react'
import type { Metadata } from 'next'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { getMe } from '@/lib/server-api'
import { JobsBrowser } from './JobsBrowser'

export const metadata: Metadata = {
  title: 'Verified remote BPO jobs',
  description: 'Search verified remote BPO roles by process, language, shift, tools and salary.',
}

export default async function JobsPage() {
  const me = await getMe()
  return (
    <PublicLayout>
      <div className="page-shell">
        <Suspense fallback={<p className="small-text">Loading jobs...</p>}>
          <JobsBrowser isCandidate={me?.role === 'candidate'} />
        </Suspense>
      </div>
    </PublicLayout>
  )
}
