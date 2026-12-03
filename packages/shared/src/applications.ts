import { z } from 'zod'
import { applicationStatusSchema, type ApplicationStatus } from './enums'

/**
 * Application state machine (BUILD_SPEC §7 FR-101), shared by API, web and tests.
 *
 *   applied -> under_review -> assessment -> interview -> offer -> hired
 *   rejected from any non-terminal state (employer/admin)
 *   withdrawn from any non-terminal state (candidate only)
 *   hired, rejected and withdrawn are terminal.
 */

export const EMPLOYER_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  applied: ['under_review', 'rejected'],
  under_review: ['assessment', 'rejected'],
  assessment: ['interview', 'rejected'],
  interview: ['offer', 'rejected'],
  offer: ['hired', 'rejected'],
  hired: [],
  rejected: [],
  withdrawn: [],
}

export const TERMINAL_STATUSES: readonly ApplicationStatus[] = ['hired', 'rejected', 'withdrawn']

export const APPLICATION_STATUS_ORDER: readonly ApplicationStatus[] = [
  'applied',
  'under_review',
  'assessment',
  'interview',
  'offer',
  'hired',
]

export type ApplicationActor = 'employer' | 'candidate' | 'admin'

export function isTerminal(status: ApplicationStatus): boolean {
  return TERMINAL_STATUSES.includes(status)
}

/** Valid next statuses for a hiring-team member (employer/admin). */
export function employerTransitions(from: ApplicationStatus): readonly ApplicationStatus[] {
  return EMPLOYER_TRANSITIONS[from]
}

/** Candidates may withdraw from any non-terminal state, and nothing else. */
export function candidateTransitions(from: ApplicationStatus): readonly ApplicationStatus[] {
  return isTerminal(from) ? [] : ['withdrawn']
}

export function allowedTransitions(from: ApplicationStatus, actor: ApplicationActor): readonly ApplicationStatus[] {
  if (actor === 'candidate') return candidateTransitions(from)
  return EMPLOYER_TRANSITIONS[from]
}

export function canTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ApplicationActor): boolean {
  return allowedTransitions(from, actor).includes(to)
}

export type TransitionCheck =
  | { ok: true }
  | { ok: false; code: 'invalid_transition' | 'terminal' | 'same_status'; message: string }

export function checkTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ApplicationActor): TransitionCheck {
  if (from === to) return { ok: false, code: 'same_status', message: 'The application is already in that status.' }
  if (isTerminal(from)) {
    return { ok: false, code: 'terminal', message: 'This application is closed and can no longer change status.' }
  }
  if (!canTransition(from, to, actor)) {
    return {
      ok: false,
      code: 'invalid_transition',
      message: `An application cannot move from ${from.replace(/_/g, ' ')} to ${to.replace(/_/g, ' ')}.`,
    }
  }
  return { ok: true }
}

/** Progress index used by the candidate timeline; -1 for outcomes outside the happy path. */
export function statusProgress(status: ApplicationStatus): number {
  return APPLICATION_STATUS_ORDER.indexOf(status as (typeof APPLICATION_STATUS_ORDER)[number])
}

// Requests / responses ---------------------------------------------------------------------------

export const applicationAnswerSchema = z.object({
  question: z.string().trim().min(1).max(500),
  answer: z.string().trim().max(3000).default(''),
})
export type ApplicationAnswer = z.infer<typeof applicationAnswerSchema>

export const applyRequestSchema = z.object({
  answers: z.array(applicationAnswerSchema).max(20).default([]),
  /** Optional note to the employer (kept short). */
  note: z.string().trim().max(1000).optional(),
  confirm: z.literal(true, 'Confirm the information is accurate'),
})
export type ApplyRequest = z.infer<typeof applyRequestSchema>

export const statusUpdateSchema = z.object({
  status: applicationStatusSchema,
  note: z.string().trim().max(2000).optional(),
})
export type StatusUpdate = z.infer<typeof statusUpdateSchema>

export const withdrawRequestSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
})

export const employerNoteSchema = z.object({
  body: z.string().trim().min(1, 'Write a note').max(5000, 'Use at most 5000 characters'),
})
export type EmployerNoteInput = z.infer<typeof employerNoteSchema>

export type ApplicationStatusHistoryEntry = {
  id: string
  fromStatus: ApplicationStatus | null
  toStatus: ApplicationStatus
  changedBy: string | null
  note: string | null
  createdAt: string
}
