import { z } from 'zod'
import { checkCompanyWebsite, companySlug } from './jobs'
import { sanitizePlainText } from './text'

/** Company profile + verification contracts (BUILD_SPEC §7 FR-041, §8 EMPLOYER). */

export const COMPANY_LIMITS = { name: 120, description: 5000, industries: 12, documents: 10 } as const

export const companyInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter the company name').max(COMPANY_LIMITS.name),
  description: z.string().max(COMPANY_LIMITS.description).optional().default(''),
  website: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : undefined))
    .superRefine((value, ctx) => {
      if (!value) return
      const check = checkCompanyWebsite(value)
      if (!check.ok) ctx.addIssue({ code: 'custom', message: check.reason })
    }),
  industries: z
    .array(z.string().trim().min(1).max(60))
    .max(COMPANY_LIMITS.industries)
    .default([])
    .transform((items) => [...new Set(items.map((s) => sanitizePlainText(s, 60)))].filter(Boolean)),
  size: z.string().trim().max(40).optional(),
  hqCountry: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Pick a country')
    .optional(),
})
export type CompanyInput = z.infer<typeof companyInputSchema>

export const companyProfileResponseSchema = z.object({
  id: z.uuid(),
  ownerId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  logoPath: z.string().nullable(),
  description: z.string().nullable(),
  website: z.string().nullable(),
  industries: z.array(z.string()),
  size: z.string().nullable(),
  hqCountry: z.string().nullable(),
  verificationStatus: z.enum(['unverified', 'pending', 'verified', 'rejected']),
  verifiedAt: z.string().nullable(),
  ratingAvg: z.number(),
  ratingCount: z.number(),
  openJobs: z.number().optional(),
  createdAt: z.string(),
})
export type CompanyProfile = z.infer<typeof companyProfileResponseSchema>

export const logoUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(['image/png', 'image/jpeg', 'image/webp'], { message: 'Use a PNG, JPG or WebP image' }),
  size: z.number().int().positive().max(2 * 1024 * 1024, 'Logos must be 2 MB or smaller'),
})

export const verificationSubmitSchema = z.object({
  documentPaths: z
    .array(z.string().trim().min(1).max(300))
    .min(1, 'Upload at least one registration document')
    .max(COMPANY_LIMITS.documents),
  businessEmail: z.email('Enter your business email address').max(254),
  businessDomain: z.string().trim().min(3).max(120),
  registrationNumber: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(2000).optional(),
})
export type VerificationSubmit = z.infer<typeof verificationSubmitSchema>

export const verificationDocumentUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(['application/pdf', 'image/png', 'image/jpeg'], {
    message: 'Upload PDF, PNG or JPG documents',
  }),
  size: z.number().int().positive().max(5 * 1024 * 1024, 'Documents must be 5 MB or smaller'),
})

export type RiskSignal = {
  code:
    | 'free_email_domain'
    | 'domain_mismatch'
    | 'duplicate_company'
    | 'duplicate_domain'
    | 'prior_reports'
    | 'new_account'
    | 'missing_website'
  label: string
  severity: 'info' | 'warning' | 'high'
}

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com','googlemail.com','yahoo.com','yahoo.co.uk','hotmail.com','outlook.com','live.com','msn.com',
  'aol.com','icloud.com','me.com','mail.com','proton.me','protonmail.com','gmx.com','yandex.com','zoho.com',
  'qq.com','163.com','mail.ru','inbox.com','fastmail.com',
])

export function emailDomain(email: string): string {
  return email.trim().toLowerCase().split('@')[1] ?? ''
}

/** Signals that need only the submitted data; duplicates and prior reports are added by the API. */
export function staticRiskSignals(input: { businessEmail: string; website?: string | null; businessDomain?: string }): RiskSignal[] {
  const signals: RiskSignal[] = []
  const domain = input.businessDomain?.trim().toLowerCase() || emailDomain(input.businessEmail)
  if (FREE_EMAIL_DOMAINS.has(domain)) {
    signals.push({
      code: 'free_email_domain',
      label: 'Uses a free email provider',
      severity: 'warning',
    })
  }
  if (!input.website) {
    signals.push({ code: 'missing_website', label: 'No company website', severity: 'info' })
  } else {
    const websiteDomain = checkCompanyWebsite(input.website)
    if (websiteDomain.ok && domain && websiteDomain.hostname !== domain && !websiteDomain.hostname.endsWith(`.${domain}`) && !domain.endsWith(`.${websiteDomain.hostname}`)) {
      signals.push({
        code: 'domain_mismatch',
        label: `Business domain (${domain}) differs from the website (${websiteDomain.hostname})`,
        severity: 'high',
      })
    }
  }
  return signals
}

export const companyVerificationStatusSchema = z.object({
  status: z.enum(['unverified', 'pending', 'verified', 'rejected']),
  submittedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  decisionReason: z.string().nullable(),
  riskSignals: z.array(
    z.object({
      code: z.string(),
      label: z.string(),
      severity: z.enum(['info', 'warning', 'high']),
    }),
  ),
  documents: z.array(z.object({ path: z.string(), type: z.string().optional() })),
  canResubmit: z.boolean(),
})
export type CompanyVerificationStatus = z.infer<typeof companyVerificationStatusSchema>

export { companySlug }
