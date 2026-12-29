'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Building2, ExternalLink, Save, ShieldCheck, UploadCloud } from 'lucide-react'
import { COMPANY_LIMITS } from '@remotebpo/shared'
import { api, messageOf, uploadFile } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Field, Select, TextArea } from '@/components/ui/Field'
import { FileUpload } from '@/components/ui/FileUpload'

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

type Props = {
  initial: Company | null
}

const SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+']

export function CompanyEditor({ initial }: Props) {
  const [company, setCompany] = useState<Company | null>(initial)
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    website: initial?.website ?? '',
    industries: (initial?.industries ?? []).join(', '),
    size: initial?.size ?? '',
    hqCountry: initial?.hqCountry ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState<string | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const [logoName, setLogoName] = useState<string | null>(null)

  useEffect(() => {
    if (!company) return
    setForm({
      name: company.name,
      description: company.description ?? '',
      website: company.website ?? '',
      industries: company.industries.join(', '),
      size: company.size ?? '',
      hqCountry: company.hqCountry ?? '',
    })
  }, [company])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setFieldErrors({})
    setNotice(null)
    try {
      const body = {
        name: form.name.trim(),
        description: form.description,
        website: form.website.trim() || undefined,
        industries: form.industries
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        size: form.size || undefined,
        hqCountry: form.hqCountry.trim().toUpperCase() || undefined,
      }
      const result = await api<Company>('employer/company', { method: 'PUT', body })
      setCompany(result)
      setNotice(result ? 'Company profile saved.' : 'Company created.')
    } catch (err) {
      setError(messageOf(err))
      const fields = (err as { fields?: Record<string, string | string[]> }).fields ?? {}
      setFieldErrors(
        Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, Array.isArray(value) ? value[0]! : value])),
      )
    } finally {
      setSaving(false)
    }
  }

  async function uploadLogo(file: File) {
    setLogoBusy(true)
    setError(null)
    try {
      const signed = (await uploadFile(file, 'employer/company/logo/upload-url', {
        maxBytes: 2 * 1024 * 1024,
        mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
      })) as { path: string }
      const result = await api<Company>('employer/company/logo/verify', { method: 'POST', body: { path: signed.path } })
      setCompany(result)
      setLogoName(file.name)
      setNotice('Logo updated.')
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setLogoBusy(false)
    }
  }

  const status = company?.verificationStatus ?? 'unverified'

  return (
    <div className="dash-grid">
      <form className="stack" onSubmit={save}>
        {error ? <Alert tone="error" title="Could not save the company" description={error} iconSize={18} /> : null}
        {notice ? <Alert tone="success" title={notice} /> : null}

        <section className="form-card">
          <h2>Company profile</h2>
          <p>This is what candidates see on every listing and on your public company page.</p>
          <div className="form-grid">
            <Field
              label="Company name"
              value={form.name}
              required
              maxLength={COMPANY_LIMITS.name}
              error={fieldErrors.name}
              containerClassName="span-2"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Field
              label="Website"
              value={form.website}
              placeholder="https://example.com"
              error={fieldErrors.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
            <Select
              label="Company size"
              value={form.size}
              placeholder="Choose a range"
              options={SIZES.map((size) => ({ value: size, label: size }))}
              onChange={(e) => setForm({ ...form, size: e.target.value })}
            />
            <Field
              label="Headquarters country"
              value={form.hqCountry}
              maxLength={2}
              placeholder="US"
              hint="Two-letter country code"
              error={fieldErrors.hqCountry}
              onChange={(e) => setForm({ ...form, hqCountry: e.target.value.toUpperCase() })}
            />
            <Field
              label="Industries"
              value={form.industries}
              placeholder="Customer support, SaaS, Fintech"
              hint="Comma separated, up to 12."
              onChange={(e) => setForm({ ...form, industries: e.target.value })}
            />
            <TextArea
              label="About the company"
              value={form.description}
              maxLength={COMPANY_LIMITS.description}
              rows={7}
              containerClassName="span-2"
              hint="Describe what you do, where your teams work and how you support remote staff."
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="form-actions">
            <Button type="submit" disabled={saving || !form.name.trim()}>
              <Save size={15} aria-hidden="true" /> {company ? 'Save changes' : 'Create company'}
            </Button>
            {company && company.verificationStatus === 'verified' ? (
              <Button href={`/companies/${company.slug}`} variant="secondary" target="_blank">
                <ExternalLink size={15} aria-hidden="true" /> View public page
              </Button>
            ) : null}
          </div>
        </section>
      </form>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Logo</h2>
              <p>PNG, JPG or WebP up to 2 MB.</p>
            </div>
          </div>
          <div className="panel-pad stack">
            {company?.logoPath ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/backend/public/logo?path=${encodeURIComponent(company.logoPath)}`}
                alt={`${company.name} logo`}
                width={84}
                height={84}
                style={{ borderRadius: 14, objectFit: 'cover', border: '1px solid var(--color-line)' }}
              />
            ) : (
              <span className="notification-icon" aria-hidden="true">
                <Building2 size={20} />
              </span>
            )}
            {company ? (
              <FileUpload
                label="Upload logo"
                accept={['.png', '.jpg', '.jpeg', '.webp']}
                maxBytes={2 * 1024 * 1024}
                file={logoName ? { name: logoName, size: 0 } : null}
                onSelect={uploadLogo}
                hint={logoBusy ? 'Uploading and verifying...' : 'Square images work best.'}
              />
            ) : (
              <p className="small-text">Create the company first, then add a logo.</p>
            )}
            {logoBusy ? (
              <p className="small-text">
                <UploadCloud size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> Checking the image...
              </p>
            ) : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Verification</h2>
              <p>Required before publishing jobs.</p>
            </div>
          </div>
          <div className="panel-pad stack">
            <Badge tone={status === 'verified' ? 'success' : status === 'pending' ? 'warning' : status === 'rejected' ? 'danger' : 'neutral'}>
              {status === 'verified'
                ? 'Verified'
                : status === 'pending'
                  ? 'Under review'
                  : status === 'rejected'
                    ? 'Needs attention'
                    : 'Not verified'}
            </Badge>
            <p className="small-text">
              {status === 'verified'
                ? 'Your verified badge appears on every job and company page.'
                : 'Submit business registration documents and a business email. Our trust team reviews them.'}
            </p>
            <Button href="/employer/company/verification" size="small" variant="secondary">
              <ShieldCheck size={15} aria-hidden="true" /> {status === 'verified' ? 'View verification' : 'Verify company'}
            </Button>
            <Link href="/safety" className="small-text">
              Read our trust and safety rules
            </Link>
          </div>
        </section>
      </aside>
    </div>
  )
}
