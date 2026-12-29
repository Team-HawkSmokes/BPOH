import { z } from 'zod'

/** Database enums from BUILD_SPEC §6. Values mirror the Postgres enum labels exactly. */

export const userRoleSchema = z.enum(['candidate', 'employer', 'admin'])
export type UserRole = z.infer<typeof userRoleSchema>

export const accountStatusSchema = z.enum(['active', 'suspended', 'pending_deletion'])
export type AccountStatus = z.infer<typeof accountStatusSchema>

export const processTypeSchema = z.enum([
  'voice',
  'non_voice',
  'tech_support',
  'data_entry',
  'content_moderation',
  'healthcare_bpo',
  'finance_bpo',
  'customer_service',
  'other',
])
export type ProcessType = z.infer<typeof processTypeSchema>

export const workModeSchema = z.enum(['voice', 'non_voice', 'blended'])
export type WorkMode = z.infer<typeof workModeSchema>

export const jobStatusSchema = z.enum(['draft', 'published', 'paused', 'closed', 'archived'])
export type JobStatus = z.infer<typeof jobStatusSchema>

export const applicationStatusSchema = z.enum([
  'applied',
  'under_review',
  'assessment',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn',
])
export type ApplicationStatus = z.infer<typeof applicationStatusSchema>

export const verificationStatusSchema = z.enum(['unverified', 'pending', 'verified', 'rejected'])
export type VerificationStatus = z.infer<typeof verificationStatusSchema>

export const reportStatusSchema = z.enum(['open', 'in_review', 'resolved', 'dismissed'])
export type ReportStatus = z.infer<typeof reportStatusSchema>

/** CEFR levels plus native. */
export const proficiencySchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native'])
export type Proficiency = z.infer<typeof proficiencySchema>

export const experienceLevelSchema = z.enum(['entry', '1_2_years', '3_plus'])
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>

export const memberRoleSchema = z.enum(['owner', 'recruiter', 'viewer'])
export type MemberRole = z.infer<typeof memberRoleSchema>

export const alertFrequencySchema = z.enum(['instant', 'daily', 'weekly', 'off'])
export type AlertFrequency = z.infer<typeof alertFrequencySchema>

export const reviewStatusSchema = z.enum(['published', 'hidden', 'removed'])
export type ReviewStatus = z.infer<typeof reviewStatusSchema>

export const reportTargetTypeSchema = z.enum(['job', 'company', 'user', 'review', 'message'])
export type ReportTargetType = z.infer<typeof reportTargetTypeSchema>

export const dataRequestTypeSchema = z.enum(['export', 'delete'])
export type DataRequestType = z.infer<typeof dataRequestTypeSchema>

export const dataRequestStatusSchema = z.enum(['pending', 'processing', 'completed', 'failed', 'cancelled'])
export type DataRequestStatus = z.infer<typeof dataRequestStatusSchema>
