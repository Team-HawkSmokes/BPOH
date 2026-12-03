import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { KitPage } from './KitPage'

export const metadata: Metadata = { title: 'UI kit', robots: { index: false, follow: false } }

/** Dev-only visual test surface reproducing the design export's UI kit (404 in production). */
export default async function UIKitRoute({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { page } = await searchParams
  const pageNumber = Math.min(Math.max(Number.parseInt(page ?? '1', 10) || 1, 1), 12)
  return (
    <PublicLayout footer={false}>
      <KitPage page={pageNumber} />
    </PublicLayout>
  )
}
