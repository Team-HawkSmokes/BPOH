import { z } from 'zod'
import { reportStatusSchema, reportTargetTypeSchema } from './enums'

/** Reports, reviews and admin console contracts (BUILD_SPEC §7 FR-162, §8 ADMIN). */

export const REPORT_REASONS = [
  'scam',
  'asks_for_payment',
  'fake_company',
  'misleading_pay',
  'harassment',
  'other',
] as const
export const reportReasonSchema = z.enum(REPORT_REASONS)
export type ReportReason = z.infer<typeof reportReasonSchema>

export const reportReasonLabels: Record<ReportReason, string> = {
  scam: 'Looks like a scam',
  asks_for_payment: 'Asks for payment or fees',
  fake_company: 'Fake or impersonated company',
  misleading_pay: 'Misleading pay or hours',
  harassment: 'Harassment or discrimination',
  other: 'Something else',
}

export const createReportSchema = z.object({
  targetType: reportTargetTypeSchema,
  targetId: z.uuid(),
  reason: reportReasonSchema,
  details: z.string().trim().max(2000).optional().default(''),
  /** Present when reporting from a job/company page. */
  targetLabel: z.string().trim().max(200).optional(),
})
export type CreateReport = z.infer<typeof createReportSchema>

export const reportSchema = z.object({
  id: z.uuid(),
  reporterId: z.uuid().nullable(),
  reporterName: z.string().nullable(),
  targetType: reportTargetTypeSchema,
  targetId: z.uuid(),
  targetLabel: z.string().nullable(),
  reason: reportReasonSchema,
  details: z.string().nullable(),
  status: reportStatusSchema,
  resolutionNote: z.string().nullable(),
  slaDueAt: z.string(),
  overdue: z.boolean(),
  createdAt: z.string(),
})
export type Report = z.infer<typeof reportSchema>

export const resolveReportSchema = z.object({
  action: z.enum(['take_down', 'suspend_user', 'dismiss']),
  note: z.string().trim().max(2000).optional(),
})

// Reviews ----------------------------------------------------------------------------------------

export const reviewInputSchema = z.object({
  applicationId: z.uuid(),
  paymentReliability: z.number().int().min(1).max(5),
  training: z.number().int().min(1).max(5),
  management: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional().default(''),
})
export type ReviewInput = z.infer<typeof reviewInputSchema>

export const reviewSchema = z.object({
  id: z.uuid(),
  companyId: z.uuid(),
  candidateId: z.uuid(),
  candidateName: z.string(),
  applicationId: z.uuid(),
  paymentReliability: z.number(),
  training: z.number(),
  management: z.number(),
  rating: z.number(),
  comment: z.string().nullable(),
  status: z.enum(['published', 'hidden', 'removed']),
  createdAt: z.string(),
})
export type Review = z.infer<typeof reviewSchema>

export const reviewsResponseSchema = z.object({
  reviews: z.array(reviewSchema),
  average: z.number().nullable(),
  count: z.number(),
  distribution: z.record(z.string(), z.number()),
})

// Admin ------------------------------------------------------------------------------------------

export const moderationActionSchema = z.object({
  action: z.enum(['take_down', 'restore', 'hide', 'remove']),
  reason: z.string().trim().min(3, 'Give a reason').max(2000),
})

export const verificationDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(2000).optional().default(''),
}).superRefine((value, ctx) => {
  if (value.decision === 'reject' && value.reason.trim().length < 3) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Explain why the company was rejected' })
  }
})

export const suspendUserSchema = z.object({
  suspend: z.boolean(),
  reason: z.string().trim().min(3, 'Give a reason').max(2000),
})

export const adminListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.string().trim().max(40).optional(),
  page: z.preprocess((v) => (v === undefined || v === '' ? 1 : Number(v)), z.number().int().min(1).max(10_000)).default(1),
  pageSize: z.preprocess((v) => (v === undefined || v === '' ? 20 : Number(v)), z.number().int().min(1).max(100)).default(20),
})

export const auditLogQuerySchema = z.object({
  actor: z.string().trim().max(200).optional(),
  action: z.string().trim().max(80).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.preprocess((v) => (v === undefined || v === '' ? 1 : Number(v)), z.number().int().min(1).max(10_000)).default(1),
  pageSize: z.preprocess((v) => (v === undefined || v === '' ? 50 : Number(v)), z.number().int().min(1).max(200)).default(50),
})
