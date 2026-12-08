/**
 * Every documented API operation, exercised against the seeded local database.
 *
 * The product routes were written before a database existed; this suite is the schema audit that
 * proves each query runs against the real migrations. It loads the OpenAPI document and fails when
 * an operation has no case below, so a new route cannot skip it. Cases run in order because the
 * mutations build on each other (create a job -> publish -> apply -> move the application ...).
 * Each case asserts the exact status the route is specified to return.
 *
 * Needs `pnpm db:start && pnpm db:reset` (it changes seeded rows; reset again before `pnpm e2e`).
 * Run with `pnpm --filter @remotebpo/api test:integration`.
 */
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Express } from 'express'
import { dataRequestStatusSchema } from '@remotebpo/shared'
import type { Config } from '../../config'
import { signUnsubscribeToken } from '../../routes/candidate'
import {
  buildIntegrationApp,
  createConfirmedUser,
  deleteTestUsers,
  pool,
  randomIp,
  SEED_ACCOUNTS,
  signInSeeded,
  stack,
} from './stack'

type Role = keyof typeof SEED_ACCOUNTS | 'brightline' | 'fresh'
type Ctx = Record<string, string>
type Case = {
  /** OpenAPI operation, e.g. `GET /api/v1/jobs/{slug}`. */
  op: string
  as: Role | null
  path: string | ((ctx: Ctx) => string)
  body?: object | ((ctx: Ctx) => object)
  status: number
  before?: (ctx: Ctx) => Promise<void>
  // Response bodies differ per route; assertions read them as plain JSON.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  after?: (body: any, ctx: Ctx) => void | Promise<void>
}

/** Auth operations whose full behaviour is covered by auth-endpoints.integration.test.ts. */
const COVERED_BY_AUTH_SUITE = new Set([
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/verify-email',
  'POST /api/v1/auth/verify-email/resend',
  'POST /api/v1/auth/forgot-password',
  'POST /api/v1/auth/reset-password',
  'POST /api/v1/auth/mfa/setup',
  'POST /api/v1/auth/mfa/verify',
  'POST /api/v1/auth/logout-all',
])

const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const CLOUDSTAFF_OWNER = '00000000-0000-4000-a000-000000000011'
const CANDIDATE_01 = '00000000-0000-4000-a000-000000000021'

let app: Express
let config: Config
const tokens: Partial<Record<Role | 'spare', string>> = {}
const ctx: Ctx = {}
const results: string[] = []

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await pool.query(sql, params)
  if (!rows[0]) throw new Error(`fixture query returned no row: ${sql}`)
  return rows[0] as T
}

async function upload(uploadUrl: string, body: Buffer, contentType: string) {
  const url = uploadUrl.startsWith('http') ? uploadUrl : `${stack.apiUrl}/storage/v1${uploadUrl}`
  const res = await fetch(url, { method: 'PUT', headers: { 'content-type': contentType }, body })
  if (!res.ok) throw new Error(`signed upload failed with ${res.status}`)
}

const JOB_BODY = {
  title: 'Route Audit Chat Agent',
  processType: 'customer_service',
  workMode: 'non_voice',
  requiredLanguages: [{ code: 'en', minProficiency: 'B2' }],
  tools: ['Zendesk'],
  minTypingWpm: 35,
  experienceLevel: 'entry',
  shiftStart: '09:00',
  shiftEnd: '17:00',
  shiftLabel: 'Day shift',
  timezone: 'Asia/Manila',
  scheduleType: 'Full-time · Mon–Fri',
  salaryMin: 500,
  salaryMax: 700,
  currency: 'USD',
  workspaceRequirements: { quietSpace: true, minMbps: 10, headset: false, webcam: false, powerBackupHours: 1 },
  description: 'Answer customer chats for a growing e-commerce brand with a supportive remote team.',
  responsibilities: ['Resolve chats within SLA'],
  requirements: ['Written English at B2 or above'],
  benefits: ['Paid training'],
  screeningQuestions: [{ question: 'When could you start?', required: true }],
}

const CASES: Case[] = [
  // System and session ----------------------------------------------------------------------
  { op: 'GET /health', as: null, path: '/health', status: 200 },
  { op: 'GET /ready', as: null, path: '/ready', status: 200 },
  { op: 'GET /api/v1/csrf', as: null, path: '/api/v1/csrf', status: 200 },
  {
    op: 'POST /api/v1/auth/login',
    as: null,
    path: '/api/v1/auth/login',
    body: { email: SEED_ACCOUNTS.candidate, password: 'RemoteBpo!2026' },
    status: 200,
    after: (b, c) => {
      c.spareAccess = b.session.accessToken
      c.spareRefresh = b.session.refreshToken
    },
  },
  {
    op: 'POST /api/v1/auth/refresh',
    as: null,
    path: '/api/v1/auth/refresh',
    body: (c) => ({ refreshToken: c.spareRefresh }),
    status: 200,
    after: (b, c) => void (c.spareAccess = b.session.accessToken),
  },
  { op: 'GET /api/v1/auth/me', as: 'candidate', path: '/api/v1/auth/me', status: 200 },

  // Public ----------------------------------------------------------------------------------
  { op: 'GET /api/v1/public/stats', as: null, path: '/api/v1/public/stats', status: 200 },
  { op: 'GET /api/v1/public/sitemap', as: null, path: '/api/v1/public/sitemap', status: 200 },
  { op: 'GET /api/v1/jobs', as: null, path: '/api/v1/jobs?q=support&sort=salary&shift=day&language=en', status: 200 },
  {
    op: 'GET /api/v1/jobs',
    as: 'candidate',
    path: '/api/v1/jobs?process=customer_service,tech_support&mode=voice,non_voice&experience=entry&tools=Zendesk&salaryMin=100&updatedWithin=30',
    status: 200,
    after: (b) => {
      for (const job of b.jobs) expect(typeof job.compatibility).toBe('number')
    },
  },
  { op: 'GET /api/v1/jobs/{slug}', as: null, path: '/api/v1/jobs/live-chat-support-agent-cloudstaff-pro', status: 200 },
  {
    op: 'GET /api/v1/jobs/{slug}',
    as: 'candidate',
    path: '/api/v1/jobs/live-chat-support-agent-cloudstaff-pro',
    status: 200,
    after: (b) => expect(b.compatibility).toBeGreaterThan(0),
  },
  { op: 'GET /api/v1/jobs/{slug}', as: null, path: '/api/v1/jobs/no-such-job', status: 404 },
  { op: 'GET /api/v1/companies', as: null, path: '/api/v1/companies?q=cloud', status: 200 },
  {
    op: 'GET /api/v1/companies/{slug}',
    as: null,
    path: '/api/v1/companies/cloudstaff-pro',
    status: 200,
    after: (b) => {
      expect(b.reviews.count).toBeGreaterThan(0)
      const buckets = Object.values(b.reviews.distribution as Record<string, number>).reduce((a, n) => a + n, 0)
      expect(buckets).toBe(b.reviews.count)
    },
  },
  { op: 'GET /api/v1/companies/{slug}', as: 'candidate', path: '/api/v1/companies/cloudstaff-pro', status: 200 },
  { op: 'GET /api/v1/companies/{slug}/reviews', as: null, path: '/api/v1/companies/cloudstaff-pro/reviews', status: 200 },
  {
    op: 'GET /api/v1/public/logo',
    as: null,
    path: '/api/v1/public/logo?path=../secrets',
    status: 400,
  },

  // Candidate profile -----------------------------------------------------------------------
  { op: 'GET /api/v1/candidate/profile', as: 'candidate', path: '/api/v1/candidate/profile', status: 200 },
  { op: 'GET /api/v1/candidate/onboarding', as: 'candidate', path: '/api/v1/candidate/onboarding', status: 200 },
  { op: 'GET /api/v1/candidate/dashboard', as: 'candidate', path: '/api/v1/candidate/dashboard', status: 200 },
  { op: 'GET /api/v1/candidate/recommended-jobs', as: 'candidate', path: '/api/v1/candidate/recommended-jobs', status: 200 },
  { op: 'GET /api/v1/candidate/applications/summary', as: 'candidate', path: '/api/v1/candidate/applications/summary', status: 200 },
  {
    op: 'PATCH /api/v1/candidate/profile',
    as: 'candidate',
    path: '/api/v1/candidate/profile',
    body: { headline: 'Customer support specialist · 2 years in SaaS support', skills: ['De-escalation'] },
    status: 200,
  },
  {
    op: 'PUT /api/v1/candidate/profile',
    as: 'candidate',
    path: '/api/v1/candidate/profile',
    body: {
      headline: "Customer support specialist · O'Brien's team",
      locationCountry: 'PH',
      locationCity: 'Manila',
      timezone: 'Asia/Manila',
      languages: [
        { code: 'en', proficiency: 'C1' },
        { code: 'tl', proficiency: 'native' },
      ],
      skills: ['Customer empathy', 'De-escalation'],
      tools: ['Zendesk', 'Slack'],
      processExperience: [{ processType: 'customer_service', years: 2 }],
      education: [{ institution: 'University of Santo Tomas', qualification: 'BS Communication', startYear: 2017, endYear: 2021 }],
      openToWork: true,
    },
    status: 200,
  },
  {
    op: 'PUT /api/v1/candidate/workspace',
    as: 'candidate',
    path: '/api/v1/candidate/workspace',
    body: { workspace: { quietSpace: true, internetMbps: 50, headset: true, webcam: true, powerBackupHours: 4 } },
    status: 200,
  },
  {
    op: 'PUT /api/v1/candidate/availability',
    as: 'candidate',
    path: '/api/v1/candidate/availability',
    body: {
      availability: { mon: [9, 10, 11, 12, 13, 14, 15, 16], tue: [9, 10, 11], wed: [], thu: [], fri: [9, 10], sat: [], sun: [] },
    },
    status: 200,
  },
  {
    op: 'POST /api/v1/candidate/resume/upload-url',
    as: 'candidate',
    path: '/api/v1/candidate/resume/upload-url',
    body: { fileName: 'resume.pdf', contentType: 'application/pdf', size: PDF.length },
    status: 200,
    after: async (b, c) => {
      c.resumePath = b.path
      await upload(b.uploadUrl, PDF, 'application/pdf')
    },
  },
  {
    op: 'POST /api/v1/candidate/resume/verify',
    as: 'candidate',
    path: '/api/v1/candidate/resume/verify',
    body: (c) => ({ path: c.resumePath }),
    status: 200,
  },
  { op: 'GET /api/v1/candidate/resume/url', as: 'candidate', path: '/api/v1/candidate/resume/url', status: 200 },

  // Typing test -----------------------------------------------------------------------------
  {
    op: 'GET /api/v1/typing/start',
    as: 'candidate',
    path: '/api/v1/typing/start',
    status: 200,
    after: async (b, c) => {
      c.attemptId = b.attemptId
      c.nonce = b.nonce
      c.passage = b.passage
      // Simulate a real minute of typing instead of waiting for it.
      await pool.query(`update public.typing_attempts set started_at = now() - interval '60 seconds' where id = $1`, [b.attemptId])
    },
  },
  {
    op: 'POST /api/v1/typing/submit',
    as: 'candidate',
    path: '/api/v1/typing/submit',
    body: (c) => ({ attemptId: c.attemptId, nonce: c.nonce, typed: c.passage!.slice(0, 200) }),
    status: 200,
  },
  { op: 'GET /api/v1/typing/history', as: 'candidate', path: '/api/v1/typing/history', status: 200 },

  // Saved jobs and searches -----------------------------------------------------------------
  {
    op: 'POST /api/v1/saved-jobs',
    as: 'candidate',
    path: '/api/v1/saved-jobs',
    before: async (c) => {
      c.liveChatJob = (await one<{ id: string }>(`select id from public.jobs where slug = 'live-chat-support-agent-cloudstaff-pro'`)).id
    },
    body: (c) => ({ jobId: c.liveChatJob }),
    status: 200,
  },
  { op: 'GET /api/v1/saved-jobs', as: 'candidate', path: '/api/v1/saved-jobs', status: 200 },
  { op: 'DELETE /api/v1/saved-jobs/{jobId}', as: 'candidate', path: (c) => `/api/v1/saved-jobs/${c.liveChatJob}`, status: 204 },
  {
    op: 'POST /api/v1/saved-searches',
    as: 'candidate',
    path: '/api/v1/saved-searches',
    body: { name: "Chat jobs (O'Brien test)", filters: { q: 'chat', mode: ['non_voice'] }, alertFrequency: 'daily' },
    status: 201,
    after: (b, c) => void (c.savedSearch = b.id),
  },
  { op: 'GET /api/v1/saved-searches', as: 'candidate', path: '/api/v1/saved-searches', status: 200 },
  {
    op: 'PUT /api/v1/saved-searches/{id}',
    as: 'candidate',
    path: (c) => `/api/v1/saved-searches/${c.savedSearch}`,
    body: { alertFrequency: 'weekly' },
    status: 200,
  },
  {
    op: 'GET /api/v1/saved-searches/{id}/unsubscribe',
    as: null,
    path: (c) => `/api/v1/saved-searches/${c.savedSearch}/unsubscribe?token=${signUnsubscribeToken(c.savedSearch!, config.cookieSecret)}`,
    status: 200,
  },
  {
    op: 'GET /api/v1/saved-searches/{id}/unsubscribe',
    as: null,
    path: (c) => `/api/v1/saved-searches/${c.savedSearch}/unsubscribe?token=not-a-valid-token`,
    status: 400,
  },
  { op: 'DELETE /api/v1/saved-searches/{id}', as: 'candidate', path: (c) => `/api/v1/saved-searches/${c.savedSearch}`, status: 204 },

  // Employer company ------------------------------------------------------------------------
  { op: 'GET /api/v1/employer/company', as: 'employer', path: '/api/v1/employer/company', status: 200 },
  {
    op: 'PUT /api/v1/employer/company',
    as: 'employer',
    path: '/api/v1/employer/company',
    body: {
      name: 'Cloudstaff Pro',
      description: 'Remote customer experience teams for SaaS and e-commerce brands.',
      website: 'https://cloudstaff.example',
      industries: ['Customer support'],
      size: '51-200',
      hqCountry: 'PH',
    },
    status: 200,
  },
  {
    op: 'POST /api/v1/employer/company/logo/upload-url',
    as: 'employer',
    path: '/api/v1/employer/company/logo/upload-url',
    body: { fileName: 'logo.png', contentType: 'image/png', size: PNG.length },
    status: 200,
    after: async (b, c) => {
      c.logoPath = b.path
      await upload(b.uploadUrl, PNG, 'image/png')
    },
  },
  {
    op: 'POST /api/v1/employer/company/logo/verify',
    as: 'employer',
    path: '/api/v1/employer/company/logo/verify',
    body: (c) => ({ path: c.logoPath }),
    status: 200,
  },
  {
    op: 'GET /api/v1/public/logo',
    as: null,
    path: (c) => `/api/v1/public/logo?path=${encodeURIComponent(c.logoPath!)}`,
    status: 200,
  },
  { op: 'GET /api/v1/employer/company/verification', as: 'employer', path: '/api/v1/employer/company/verification', status: 200 },
  { op: 'GET /api/v1/employer/dashboard', as: 'employer', path: '/api/v1/employer/dashboard', status: 200 },

  // Employer jobs ---------------------------------------------------------------------------
  {
    op: 'POST /api/v1/employer/jobs',
    as: 'employer',
    path: '/api/v1/employer/jobs',
    body: JOB_BODY,
    status: 201,
    after: (b, c) => void (c.newJob = b.id),
  },
  { op: 'GET /api/v1/employer/jobs', as: 'employer', path: '/api/v1/employer/jobs?status=draft&q=audit', status: 200 },
  { op: 'GET /api/v1/employer/jobs/{id}', as: 'employer', path: (c) => `/api/v1/employer/jobs/${c.newJob}`, status: 200 },
  {
    op: 'PATCH /api/v1/employer/jobs/{id}',
    as: 'employer',
    path: (c) => `/api/v1/employer/jobs/${c.newJob}`,
    body: { salaryMax: 750, requiredLanguages: [{ code: 'en', minProficiency: 'B2' }] },
    status: 200,
  },
  {
    op: 'POST /api/v1/employer/jobs/{id}/lifecycle',
    as: 'employer',
    path: (c) => `/api/v1/employer/jobs/${c.newJob}/lifecycle`,
    body: { action: 'publish' },
    status: 200,
    after: async (_b, c) => {
      c.newJobSlug = (await one<{ slug: string }>(`select slug from public.jobs where id = $1`, [c.newJob])).slug
    },
  },
  {
    op: 'PATCH /api/v1/employer/jobs/{id}',
    as: 'employer',
    path: (c) => `/api/v1/employer/jobs/${c.newJob}`,
    body: { salaryMax: 800 },
    status: 409,
  },
  {
    op: 'POST /api/v1/employer/jobs/{id}/duplicate',
    as: 'employer',
    path: (c) => `/api/v1/employer/jobs/${c.newJob}/duplicate`,
    status: 201,
  },

  // Applications ----------------------------------------------------------------------------
  {
    op: 'POST /api/v1/jobs/{jobId}/apply',
    as: 'candidate',
    path: (c) => `/api/v1/jobs/${c.newJob}/apply`,
    body: { confirm: true, answers: [] },
    status: 400,
  },
  {
    op: 'POST /api/v1/jobs/{jobId}/apply',
    as: 'candidate',
    path: (c) => `/api/v1/jobs/${c.newJob}/apply`,
    body: { confirm: true, answers: [{ question: 'When could you start?', answer: "Next Monday; I'll give notice today." }] },
    status: 201,
    after: (b, c) => void (c.newApp = b.id),
  },
  {
    op: 'POST /api/v1/jobs/{jobId}/apply',
    as: 'candidate',
    path: (c) => `/api/v1/jobs/${c.newJob}/apply`,
    body: { confirm: true, answers: [{ question: 'When could you start?', answer: 'Now' }] },
    status: 409,
  },
  { op: 'POST /api/v1/jobs/{jobId}/apply', as: 'employer', path: (c) => `/api/v1/jobs/${c.newJob}/apply`, body: { confirm: true }, status: 403 },
  { op: 'GET /api/v1/applications', as: 'candidate', path: '/api/v1/applications?status=active', status: 200 },
  { op: 'GET /api/v1/applications/{id}', as: 'candidate', path: (c) => `/api/v1/applications/${c.newApp}`, status: 200 },
  { op: 'GET /api/v1/applications/{id}', as: 'employer', path: (c) => `/api/v1/applications/${c.newApp}`, status: 200 },
  { op: 'GET /api/v1/employer/applicants', as: 'employer', path: '/api/v1/employer/applicants?q=Alex', status: 200 },
  { op: 'GET /api/v1/employer/applicants/{id}', as: 'employer', path: (c) => `/api/v1/employer/applicants/${c.newApp}`, status: 200 },
  {
    op: 'GET /api/v1/employer/applicants/{id}/resume',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/resume`,
    status: 200,
  },
  {
    op: 'PATCH /api/v1/employer/applicants/{id}/status',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/status`,
    body: { status: 'under_review', note: 'Strong chat samples' },
    status: 200,
  },
  {
    op: 'PATCH /api/v1/employer/applicants/{id}/status',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/status`,
    body: { status: 'hired' },
    status: 409,
  },
  {
    op: 'POST /api/v1/employer/applicants/{id}/notes',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/notes`,
    body: { body: 'Follow up on Friday; candidate said "next Monday".' },
    status: 201,
  },
  {
    op: 'PATCH /api/v1/employer/applicants/{id}/status',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/status`,
    body: { status: 'assessment' },
    status: 200,
  },
  {
    op: 'PATCH /api/v1/employer/applicants/{id}/status',
    as: 'employer',
    path: (c) => `/api/v1/employer/applicants/${c.newApp}/status`,
    body: { status: 'interview' },
    status: 200,
  },

  // Messaging and notifications -------------------------------------------------------------
  {
    op: 'GET /api/v1/conversations',
    as: 'candidate',
    path: '/api/v1/conversations',
    status: 200,
    before: async (c) => {
      c.conversation = (
        await one<{ id: string }>(
          `select c.id from public.conversations c join public.company_members m on m.company_id = c.company_id
           where c.candidate_id = $1 and m.user_id = $2 limit 1`,
          [CANDIDATE_01, CLOUDSTAFF_OWNER],
        )
      ).id
    },
  },
  { op: 'GET /api/v1/conversations', as: 'employer', path: '/api/v1/conversations', status: 200 },
  {
    op: 'GET /api/v1/conversations/{id}/messages',
    as: 'candidate',
    path: (c) => `/api/v1/conversations/${c.conversation}/messages`,
    status: 200,
  },
  {
    op: 'POST /api/v1/conversations/{id}/messages',
    as: 'employer',
    path: (c) => `/api/v1/conversations/${c.conversation}/messages`,
    body: { body: "Hi Alex, are you free Thursday? (O'Brien will join)" },
    status: 201,
  },
  { op: 'POST /api/v1/conversations/{id}/read', as: 'candidate', path: (c) => `/api/v1/conversations/${c.conversation}/read`, body: {}, status: 204 },
  { op: 'GET /api/v1/notifications', as: 'candidate', path: '/api/v1/notifications', status: 200 },
  { op: 'GET /api/v1/notifications', as: 'employer', path: '/api/v1/notifications', status: 200 },
  { op: 'POST /api/v1/notifications/read', as: 'candidate', path: '/api/v1/notifications/read', body: {}, status: 204 },
  { op: 'GET /api/v1/notifications/preferences', as: 'candidate', path: '/api/v1/notifications/preferences', status: 200 },
  {
    op: 'PUT /api/v1/notifications/preferences',
    as: 'candidate',
    path: '/api/v1/notifications/preferences',
    body: { preferences: [{ eventType: 'job_alert', inApp: true, email: false }] },
    status: 200,
  },

  // Trust: reviews and reports --------------------------------------------------------------
  {
    op: 'POST /api/v1/companies/{id}/reviews',
    as: 'candidate',
    // The application created above reached `interview`, which makes it eligible for a review.
    path: (c) => `/api/v1/companies/${c.reviewCompany}/reviews`,
    before: async (c) => {
      c.reviewApp = c.newApp!
      c.reviewCompany = (await one<{ company_id: string }>(`select company_id from public.jobs where id = $1`, [c.newJob])).company_id
    },
    body: (c) => ({ applicationId: c.reviewApp, paymentReliability: 5, training: 4, management: 4, comment: "Clear training; pay's on time." }),
    status: 201,
  },
  { op: 'GET /api/v1/reviews/mine', as: 'candidate', path: '/api/v1/reviews/mine', status: 200 },
  {
    op: 'POST /api/v1/reports',
    as: 'candidate',
    path: '/api/v1/reports',
    body: (c) => ({ targetType: 'job', targetId: c.liveChatJob, reason: 'misleading_pay', details: 'Salary differs from the interview "offer".' }),
    status: 201,
  },
  { op: 'GET /api/v1/reports/mine', as: 'candidate', path: '/api/v1/reports/mine', status: 200 },

  // Admin -----------------------------------------------------------------------------------
  { op: 'GET /api/v1/admin/kpis', as: 'admin', path: '/api/v1/admin/kpis', status: 200 },
  { op: 'GET /api/v1/admin/kpis', as: 'candidate', path: '/api/v1/admin/kpis', status: 403 },
  { op: 'GET /api/v1/admin/verifications', as: 'admin', path: '/api/v1/admin/verifications?status=pending', status: 200 },
  {
    op: 'GET /api/v1/admin/verifications/{id}',
    as: 'admin',
    path: (c) => `/api/v1/admin/verifications/${c.verification}`,
    before: async (c) => {
      c.verification = (
        await one<{ id: string }>(
          `select v.id from public.company_verifications v join public.companies c on c.id = v.company_id
           where c.slug = 'brightline-outsourcing' and v.status = 'pending'`,
        )
      ).id
    },
    status: 200,
  },
  {
    op: 'POST /api/v1/admin/verifications/{id}/decide',
    as: 'admin',
    path: (c) => `/api/v1/admin/verifications/${c.verification}/decide`,
    body: { decision: 'reject', reason: 'The registration document is unreadable; please upload a clearer copy.' },
    status: 200,
  },
  {
    op: 'POST /api/v1/employer/company/verification/documents/upload-url',
    as: 'brightline',
    path: '/api/v1/employer/company/verification/documents/upload-url',
    body: { fileName: 'registration.pdf', contentType: 'application/pdf', size: PDF.length },
    status: 200,
    after: async (b, c) => {
      c.verificationDoc = b.path
      await upload(b.uploadUrl, PDF, 'application/pdf')
    },
  },
  {
    op: 'POST /api/v1/employer/company/verification',
    as: 'brightline',
    path: '/api/v1/employer/company/verification',
    body: (c) => ({
      documentPaths: [c.verificationDoc],
      businessEmail: 'hr@brightline.example',
      businessDomain: 'brightline.example',
      registrationNumber: 'BL-2026-0042',
    }),
    status: 201,
  },
  { op: 'GET /api/v1/admin/jobs', as: 'admin', path: '/api/v1/admin/jobs?status=published&q=audit', status: 200 },
  {
    op: 'POST /api/v1/admin/jobs/{id}/moderate',
    as: 'admin',
    path: (c) => `/api/v1/admin/jobs/${c.newJob}/moderate`,
    body: { action: 'take_down', reason: 'Route audit take-down' },
    status: 200,
  },
  {
    op: 'POST /api/v1/admin/jobs/{id}/moderate',
    as: 'admin',
    path: (c) => `/api/v1/admin/jobs/${c.newJob}/moderate`,
    body: { action: 'restore', reason: 'Route audit restore' },
    status: 200,
  },
  { op: 'GET /api/v1/admin/reviews', as: 'admin', path: '/api/v1/admin/reviews?status=published', status: 200 },
  {
    op: 'POST /api/v1/admin/reviews/{id}/moderate',
    as: 'admin',
    path: (c) => `/api/v1/admin/reviews/${c.review}/moderate`,
    before: async (c) => {
      c.review = (await one<{ id: string }>(`select id from public.reviews where application_id = $1`, [c.reviewApp])).id
    },
    body: { action: 'hide', reason: 'Route audit' },
    status: 200,
  },
  {
    op: 'POST /api/v1/admin/reviews/{id}/moderate',
    as: 'admin',
    path: (c) => `/api/v1/admin/reviews/${c.review}/moderate`,
    body: { action: 'restore', reason: 'Route audit' },
    status: 200,
  },
  { op: 'GET /api/v1/admin/reports', as: 'admin', path: '/api/v1/admin/reports?status=open', status: 200 },
  {
    op: 'POST /api/v1/admin/reports/{id}/resolve',
    as: 'admin',
    path: (c) => `/api/v1/admin/reports/${c.report}/resolve`,
    before: async (c) => {
      c.report = (await one<{ id: string }>(`select id from public.reports where status = 'open' order by created_at limit 1`)).id
    },
    body: { action: 'dismiss', note: 'No evidence of a policy breach.' },
    status: 200,
  },
  { op: 'GET /api/v1/admin/users', as: 'admin', path: '/api/v1/admin/users?status=active&q=remotebpo', status: 200 },
  {
    op: 'POST /api/v1/admin/users/{id}/suspend',
    as: 'admin',
    path: (c) => `/api/v1/admin/users/${c.freshId}/suspend`,
    body: { suspend: true, reason: 'Route audit suspension' },
    status: 200,
  },
  {
    op: 'POST /api/v1/admin/users/{id}/suspend',
    as: 'admin',
    path: (c) => `/api/v1/admin/users/${c.freshId}/suspend`,
    body: { suspend: false, reason: 'Route audit reinstatement' },
    status: 200,
    after: async () => {
      // Suspension ended every session of that user; sign in again for the privacy cases.
      tokens.fresh = await signIn(ctx.freshEmail!, ctx.freshPassword!)
    },
  },
  { op: 'GET /api/v1/admin/audit-log', as: 'admin', path: '/api/v1/admin/audit-log?action=job.&from=2026-01-01', status: 200 },

  // Privacy (a throwaway candidate) ---------------------------------------------------------
  { op: 'POST /api/v1/me/consent', as: 'fresh', path: '/api/v1/me/consent', body: {}, status: 200 },
  { op: 'POST /api/v1/me/export', as: 'fresh', path: '/api/v1/me/export', body: {}, status: 202 },
  { op: 'GET /api/v1/me/requests', as: 'fresh', path: '/api/v1/me/requests', status: 200 },
  { op: 'POST /api/v1/me/delete', as: 'fresh', path: '/api/v1/me/delete', body: { confirm: 'DELETE MY ACCOUNT' }, status: 202 },
  {
    op: 'GET /api/v1/auth/me',
    as: 'fresh',
    path: '/api/v1/auth/me',
    // Requesting deletion ends every session; the owner can sign in again during the grace period.
    before: async (c) => void (tokens.fresh = await signIn(c.freshEmail!, c.freshPassword!)),
    status: 200,
    after: (b) => {
      expect(b.status).toBe('pending_deletion')
      expect(b.homePath).toBe('/candidate/settings')
    },
  },
  { op: 'GET /api/v1/notifications', as: 'fresh', path: '/api/v1/notifications', status: 403 },
  {
    op: 'GET /api/v1/me/requests',
    as: 'fresh',
    path: '/api/v1/me/requests',
    status: 200,
    after: (b) => expect(b.requests.some((r: { type: string; status: string }) => r.type === 'delete' && r.status === 'pending')).toBe(true),
  },
  { op: 'POST /api/v1/me/delete/cancel', as: 'fresh', path: '/api/v1/me/delete/cancel', body: {}, status: 200 },
  {
    op: 'GET /api/v1/me/requests',
    as: 'fresh',
    path: '/api/v1/me/requests',
    status: 200,
    after: (b) => {
      expect(b.requests.some((r: { type: string; status: string }) => r.type === 'delete' && r.status === 'cancelled')).toBe(true)
      // Every status the API returns is one the shared contract (and the web labels) know.
      for (const r of b.requests as Array<{ status: string }>) expect(dataRequestStatusSchema.safeParse(r.status).success).toBe(true)
    },
  },
  { op: 'GET /api/v1/notifications', as: 'fresh', path: '/api/v1/notifications', status: 200 },

  // Withdraw and sign out last --------------------------------------------------------------
  {
    op: 'POST /api/v1/applications/{id}/withdraw',
    as: 'candidate',
    path: (c) => `/api/v1/applications/${c.newApp}/withdraw`,
    body: { reason: 'Accepted another offer' },
    status: 200,
  },
  {
    op: 'POST /api/v1/employer/jobs/{id}/lifecycle',
    as: 'employer',
    path: (c) => `/api/v1/employer/jobs/${c.newJob}/lifecycle`,
    body: { action: 'close' },
    status: 200,
  },
  { op: 'POST /api/v1/auth/logout', as: null, path: '/api/v1/auth/logout', body: {}, status: 204, before: async () => void (tokens.spare = ctx.spareAccess) },
]

async function signIn(email: string, password: string) {
  const res = await request(app).post('/api/v1/auth/login').set('X-Forwarded-For', randomIp()).send({ email, password })
  if (res.status !== 200) throw new Error(`sign-in failed with ${res.status}`)
  return res.body.session.accessToken as string
}

beforeAll(async () => {
  ;({ app, config } = buildIntegrationApp({ features: true, authRateLimit: 10_000 }))
  tokens.admin = await signInSeeded(app, SEED_ACCOUNTS.admin)
  tokens.employer = await signInSeeded(app, SEED_ACCOUNTS.employer)
  tokens.candidate = await signInSeeded(app, SEED_ACCOUNTS.candidate)
  tokens.brightline = await signInSeeded(app, 'employer.brightline@remotebpo.test')
  const fresh = await createConfirmedUser('candidate')
  ctx.freshId = fresh.id
  ctx.freshEmail = fresh.email
  ctx.freshPassword = fresh.password
  tokens.fresh = await signIn(fresh.email, fresh.password)
})

afterAll(async () => {
  await deleteTestUsers(['candidate'])
  await pool.end()
  // The list of operations checked, for the audit record.
  process.stdout.write(`\nRoutes checked:\n${results.join('\n')}\n`)
})

describe('every documented operation has a case', () => {
  it('covers the OpenAPI document', async () => {
    const res = await request(app).get('/api/v1/openapi.json')
    expect(res.status).toBe(200)
    const documented: string[] = []
    for (const [path, ops] of Object.entries(res.body.paths as Record<string, Record<string, unknown>>)) {
      for (const method of Object.keys(ops)) documented.push(`${method.toUpperCase()} ${path}`)
    }
    const covered = new Set([...CASES.map((c) => c.op), ...COVERED_BY_AUTH_SUITE])
    expect(documented.filter((op) => !covered.has(op))).toEqual([])
    expect([...covered].filter((op) => !documented.includes(op))).toEqual([])
  })
})

describe('routes against the seeded database', () => {
  for (const [index, c] of CASES.entries()) {
    it(`${String(index + 1).padStart(3, '0')} ${c.op} as ${c.as ?? 'guest'} -> ${c.status}`, async () => {
      await c.before?.(ctx)
      const [method, opPath] = c.op.split(' ') as [string, string]
      const path = typeof c.path === 'function' ? c.path(ctx) : c.path
      const body = typeof c.body === 'function' ? c.body(ctx) : c.body
      const agent = request(app) as unknown as Record<string, (p: string) => request.Test>
      let req = agent[method.toLowerCase()]!(path).set('X-Forwarded-For', randomIp())
      const token = c.op === 'POST /api/v1/auth/logout' ? tokens.spare : c.as ? tokens[c.as] : undefined
      if (token) req = req.set('Authorization', `Bearer ${token}`)
      const res = body === undefined ? await req : await req.send(body)
      results.push(`${res.status} ${method} ${opPath} (${c.as ?? 'guest'})`)
      expect(res.status, `${c.op}: ${JSON.stringify(res.body).slice(0, 400)}`).toBe(c.status)
      await c.after?.(res.body, ctx)
    })
  }
})
