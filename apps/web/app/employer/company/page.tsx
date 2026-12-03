import type { Metadata } from 'next'
import { WorkspacePage } from '@/components/workspace/WorkspacePage'
import { Button } from '@/components/ui/Button'
import { serverApi } from '@/lib/server-api'
import { CompanyEditor } from './CompanyEditor'

export const metadata: Metadata = { title: 'Company profile' }

type Company = {
  id: string
  name: string
  slug: string
  logoPath: string | null
  description: string | null
  website: string | null
  industries: string[]
  size: string | null
  hqCountry: string | null
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected'
}

export default async function EmployerCompanyPage() {
  const result = await serverApi<Company>('employer/company')
  const company = result.ok ? result.data : null

  return (
    <WorkspacePage
      role="employer"
      title={company ? 'Company profile' : 'Create your company'}
      subtitle="The public face of every listing, plus the verification that unlocks publishing."
      actions={
        <Button href="/employer/company/verification" size="small" variant="secondary">
          Verification
        </Button>
      }
    >
      <CompanyEditor initial={company} />
    </WorkspacePage>
  )
}
