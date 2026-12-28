import { z } from 'zod'
import {
  experienceLevelSchema,
  jobStatusSchema,
  processTypeSchema,
  proficiencySchema,
  workModeSchema,
  type ExperienceLevel,
  type ProcessType,
  type WorkMode,
} from './enums'
import { sanitizePlainText, detectFeeLanguage } from './text'

/** Job search, job form and lifecycle contracts (BUILD_SPEC §6, §7, §8 EMPLOYER/SEARCH). */

export const JOB_LIMITS = {
  title: 140,
  description: 10_000,
  listItems: 25,
  listItem: 500,
  tools: 20,
  languages: 8,
  screeningQuestions: 12,
  dailyRate: 30,
} as const

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

/** Stable, readable job URL: title + company, with a short suffix when needed for uniqueness. */
export function jobSlug(title: string, companyName: string, suffix?: string): string {
  const base = slugify(`${title} ${companyName}`) || 'remote-bpo-job'
  return suffix ? `${base.slice(0, 72)}-${slugify(suffix)}` : base
}

export function companySlug(name: string, suffix?: string): string {
  const base = slugify(name) || 'company'
  return suffix ? `${base.slice(0, 70)}-${slugify(suffix)}` : base
}

export const shiftTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time like 09:00')

export const requiredLanguageSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(8)
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, 'Use a language code like en or en-US'),
  minProficiency: proficiencySchema,
})
export type RequiredLanguage = z.infer<typeof requiredLanguageSchema>

/** Read responses can contain older records without a proficiency; writes still require one. */
const requiredLanguageSummarySchema = requiredLanguageSchema.extend({ minProficiency: proficiencySchema.optional() })
export type RequiredLanguageSummary = z.infer<typeof requiredLanguageSummarySchema>

/** Normalize legacy database JSON keys without inventing a proficiency for incomplete records. */
export function normalizeRequiredLanguages(value: unknown): RequiredLanguageSummary[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return []
    const record = item as Record<string, unknown>
    const code = requiredLanguageSchema.shape.code.safeParse(record.code)
    if (!code.success) return []
    const proficiency = proficiencySchema.safeParse(record.minProficiency ?? record.min_proficiency)
    return [{ code: code.data, ...(proficiency.success ? { minProficiency: proficiency.data } : {}) }]
  })
}

export function requiredLanguageText(language: RequiredLanguageSummary, label = language.code.toUpperCase()): string {
  const proficiency = proficiencySchema.safeParse(language.minProficiency)
  return proficiency.success ? `${label} ${proficiency.data === 'native' ? 'Native' : proficiency.data}` : label
}

export const workspaceRequirementsSchema = z.object({
  quietSpace: z.boolean().default(false),
  minMbps: z.number().min(0).max(10_000).default(0),
  headset: z.boolean().default(false),
  webcam: z.boolean().default(false),
  powerBackupHours: z.number().min(0).max(24).default(0),
})
export type WorkspaceRequirements = z.infer<typeof workspaceRequirementsSchema>

export const screeningQuestionSchema = z.object({
  question: z.string().trim().min(1, 'Write the question').max(500),
  required: z.boolean().default(false),
})
export type ScreeningQuestion = z.infer<typeof screeningQuestionSchema>

const textList = (max: number) =>
  z
    .array(z.string().trim().min(1).max(JOB_LIMITS.listItem))
    .max(max)
    .transform((items) => items.map((s) => sanitizePlainText(s, JOB_LIMITS.listItem)).filter(Boolean))

/** The full job form (multi-step wizard). All fields that can be drafted are accepted. */
const jobBaseSchema = z.object({
  title: z.string().trim().min(3, 'Give the role a title').max(JOB_LIMITS.title),
  processType: processTypeSchema,
  workMode: workModeSchema,
  requiredLanguages: z.array(requiredLanguageSchema).max(JOB_LIMITS.languages).default([]),
  tools: textList(JOB_LIMITS.tools).default([]),
  minTypingWpm: z.number().int().min(0).max(200).optional(),
  experienceLevel: experienceLevelSchema.default('entry'),
  shiftStart: shiftTimeSchema.optional(),
  shiftEnd: shiftTimeSchema.optional(),
  shiftLabel: z.string().trim().max(60).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  scheduleType: z.string().trim().max(60).optional(),
  salaryMin: z.number().int().min(0).max(1_000_000).optional(),
  salaryMax: z.number().int().min(0).max(1_000_000).optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code')
    .default('USD'),
  workspaceRequirements: workspaceRequirementsSchema.default({
    quietSpace: false,
    minMbps: 0,
    headset: false,
    webcam: false,
    powerBackupHours: 0,
  }),
  description: z.string().max(JOB_LIMITS.description).optional().default(''),
  responsibilities: textList(JOB_LIMITS.listItems).default([]),
  requirements: textList(JOB_LIMITS.listItems).default([]),
  benefits: textList(JOB_LIMITS.listItems).default([]),
  screeningQuestions: z.array(screeningQuestionSchema).max(JOB_LIMITS.screeningQuestions).default([]),
  /** Optional deadline; publishing defaults it to 30 days. */
  expiresAt: z.iso.datetime({ offset: true }).optional(),
})

export const jobInputSchema = jobBaseSchema.superRefine((job, ctx) => {
  if (job.salaryMin !== undefined && job.salaryMax !== undefined && job.salaryMin > job.salaryMax) {
    ctx.addIssue({ code: 'custom', path: ['salaryMax'], message: 'Maximum pay must be at least the minimum' })
  }
  if ((job.shiftStart && !job.shiftEnd) || (!job.shiftStart && job.shiftEnd)) {
    ctx.addIssue({ code: 'custom', path: ['shiftEnd'], message: 'Add both the shift start and end' })
  }
  if (job.expiresAt && new Date(job.expiresAt).getTime() < Date.now()) {
    ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: 'The deadline must be in the future' })
  }
})
export type JobInput = z.infer<typeof jobInputSchema>

export const jobPatchSchema = jobBaseSchema.partial()
export type JobPatch = z.infer<typeof jobPatchSchema>

export const jobPublishRequestSchema = z.object({
  expiresAt: z.iso.datetime({ offset: true }).optional(),
})

export const jobLifecycleActionSchema = z.enum(['publish', 'pause', 'close', 'reopen'])

export const jobListSortSchema = z.enum(['relevance', 'newest', 'salary', 'timezone']).default('relevance')

const csv = (schema: z.ZodType<string>) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return undefined
    if (Array.isArray(value)) return value
    return String(value).split(',').map((s) => s.trim()).filter(Boolean)
  }, z.array(schema))

const optionalInt = (min: number, max: number) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return undefined
    const n = Number(value)
    return Number.isFinite(n) ? n : undefined
  }, z.number().int().min(min).max(max).optional())

/** URL-searchable job filters; the web app mirrors these in query params (shareable links). */
export const jobListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  process: csv(processTypeSchema).optional(),
  mode: csv(workModeSchema).optional(),
  language: csv(z.string().trim().min(2).max(8)).optional(),
  experience: csv(experienceLevelSchema).optional(),
  tools: csv(z.string().trim().min(1).max(60)).optional(),
  timezone: z.string().trim().max(64).optional(),
  shift: z.enum(['day', 'evening', 'night']).optional(),
  salaryMin: optionalInt(0, 1_000_000),
  salaryMax: optionalInt(0, 1_000_000),
  updatedWithin: optionalInt(1, 365),
  sort: jobListSortSchema,
  page: z.preprocess((v) => (v === undefined || v === '' ? 1 : Number(v)), z.number().int().min(1).max(10_000)).default(1),
  pageSize: z.preprocess((v) => (v === undefined || v === '' ? 12 : Number(v)), z.number().int().min(1).max(50)).default(12),
})
export type JobListQuery = z.infer<typeof jobListQuerySchema>

export const jobSummarySchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  status: jobStatusSchema.optional(),
  companyId: z.uuid().optional(),
  companyName: z.string(),
  companySlug: z.string(),
  companyVerified: z.boolean(),
  logoPath: z.string().nullable(),
  processType: processTypeSchema,
  workMode: workModeSchema,
  experienceLevel: experienceLevelSchema,
  requiredLanguages: z.array(requiredLanguageSummarySchema),
  tools: z.array(z.string()),
  minTypingWpm: z.number().nullable(),
  shiftLabel: z.string().nullable(),
  shiftStart: z.string().nullable(),
  shiftEnd: z.string().nullable(),
  timezone: z.string().nullable(),
  scheduleType: z.string().nullable(),
  salaryMin: z.number().nullable(),
  salaryMax: z.number().nullable(),
  currency: z.string(),
  publishedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  applicantCount: z.number().optional(),
  saved: z.boolean().optional(),
  compatibility: z.number().optional(),
  responseDays: z.number().nullable().optional(),
  feeFlagged: z.boolean().optional(),
})
export type JobSummary = z.infer<typeof jobSummarySchema>

export const jobListResponseSchema = z.object({
  jobs: z.array(jobSummarySchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
  facets: z.object({
    process: z.record(z.string(), z.number()),
    mode: z.record(z.string(), z.number()),
    experience: z.record(z.string(), z.number()),
    languages: z.record(z.string(), z.number()),
    tools: z.record(z.string(), z.number()),
  }),
})
export type JobListResponse = z.infer<typeof jobListResponseSchema>

export const publicStatsSchema = z.object({
  liveJobs: z.number(),
  verifiedCompanies: z.number(),
  candidateTrustScore: z.number().nullable(),
  updatedAt: z.string(),
})
export type PublicStats = z.infer<typeof publicStatsSchema>

/** Fields required before a job can be published, with labels for the review step. */
export function publishMissingFields(job: Partial<JobInput>): string[] {
  const missing: string[] = []
  if (!job.title || job.title.trim().length < 3) missing.push('Job title')
  if (!job.processType) missing.push('Process type')
  if (!job.workMode) missing.push('Work mode')
  if (!job.requiredLanguages?.length) missing.push('At least one language requirement')
  if (!job.experienceLevel) missing.push('Experience level')
  if (!job.timezone) missing.push('Shift timezone')
  if (!job.shiftStart || !job.shiftEnd) missing.push('Shift start and end')
  if (!job.scheduleType?.trim()) missing.push('Schedule type')
  if (job.salaryMin === undefined || job.salaryMax === undefined) missing.push('Monthly salary range')
  if (!job.description || job.description.trim().length < 40) missing.push('A role description (at least 40 characters)')
  if (!job.responsibilities?.length) missing.push('At least one responsibility')
  if (!job.requirements?.length) missing.push('At least one requirement')
  return missing
}

/** Keywords that flag a job for admin moderation (fees/payment requests). */
export function jobModerationSignals(job: Partial<JobInput>): string[] {
  return detectFeeLanguage(
    job.title,
    job.description,
    ...(job.responsibilities ?? []),
    ...(job.requirements ?? []),
    ...(job.benefits ?? []),
    ...(job.screeningQuestions ?? []).map((q) => q.question),
  )
}

export function salaryLabel(
  min: number | null | undefined,
  max: number | null | undefined,
  currency = 'USD',
): string {
  const format = (value: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
  if (min != null && max != null) return `${format(min)}–${format(max)}/mo`
  if (min != null) return `From ${format(min)}/mo`
  if (max != null) return `Up to ${format(max)}/mo`
  return 'Salary not disclosed'
}

// SSRF-safe company website -----------------------------------------------------

const BLOCKED_HOSTNAMES = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal', 'instance-data'])

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b] = parts as [number, number, number, number]
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  )
}

export type WebsiteCheck = { ok: true; url: string; hostname: string } | { ok: false; reason: string }

/**
 * Rejects anything that could make the server fetch an internal address: non-HTTP schemes,
 * credentials, unusual ports, localhost/internal names and private IP literals. The API additionally
 * resolves DNS and checks the resolved address before fetching.
 */
export function checkCompanyWebsite(raw: string): WebsiteCheck {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, reason: 'Enter a full website address, like https://example.com' }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'Only http and https websites are allowed' }
  }
  if (url.username || url.password) return { ok: false, reason: 'Remove the username or password from the link' }
  const host = url.hostname.toLowerCase()
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Enter your public company website' }
  }
  if (host.startsWith('[') || host.includes(':')) return { ok: false, reason: 'Enter your public company website' }
  if (isPrivateIpv4(host)) return { ok: false, reason: 'Enter your public company website' }
  if (!host.includes('.')) return { ok: false, reason: 'Enter a domain like example.com' }
  if (url.port && url.port !== '80' && url.port !== '443') return { ok: false, reason: 'Use the standard web port' }
  url.hash = ''
  return { ok: true, url: url.toString().replace(/\/$/, ''), hostname: host.replace(/^www\./, '') }
}

export function jobFacts(job: {
  salaryMin?: number | null
  salaryMax?: number | null
  currency?: string
  shiftLabel?: string | null
  shiftStart?: string | null
  shiftEnd?: string | null
  timezone?: string | null
  experienceLevel?: ExperienceLevel
  requiredLanguages?: RequiredLanguageSummary[]
  minTypingWpm?: number | null
  expiresAt?: string | null
}) {
  return {
    salary: salaryLabel(job.salaryMin, job.salaryMax, job.currency ?? 'USD'),
    shift: job.shiftLabel || (job.shiftStart && job.shiftEnd ? `${job.shiftStart}–${job.shiftEnd} ${job.timezone ?? ''}`.trim() : 'Flexible'),
    experience: job.experienceLevel?.replace(/_/g, ' ') ?? 'Entry level',
    language: normalizeRequiredLanguages(job.requiredLanguages).map((language) => requiredLanguageText(language)).join(', ') || 'Not specified',
    typing: job.minTypingWpm ? `${job.minTypingWpm} WPM` : 'Not required',
    deadline: job.expiresAt
      ? new Date(job.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      : 'Open until filled',
  }
}

export type JobProcessType = ProcessType
export type JobWorkMode = WorkMode
export type JobExperienceLevel = ExperienceLevel
