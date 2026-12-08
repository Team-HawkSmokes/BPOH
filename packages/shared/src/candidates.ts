import { z } from 'zod'
import { patchOf } from './patch'
import { proficiencySchema, processTypeSchema, type Proficiency } from './enums'
import { weeklyAvailabilitySchema, type WeeklyAvailability } from './availability'
import { sanitizePlainText } from './text'

/** Candidate profile, onboarding and resume contracts (BUILD_SPEC §6, §8 CANDIDATE). */

export const languageEntrySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Pick a language')
    .max(8, 'Use a short language code')
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/, 'Use a language code like en or en-US'),
  proficiency: proficiencySchema,
})
export type LanguageEntry = z.infer<typeof languageEntrySchema>

export const processExperienceSchema = z.object({
  processType: processTypeSchema,
  years: z.number().min(0).max(50),
})
export type ProcessExperience = z.infer<typeof processExperienceSchema>

export const educationEntrySchema = z.object({
  institution: z.string().trim().min(1, 'Add the school or programme').max(160),
  qualification: z.string().trim().max(160).optional().default(''),
  field: z.string().trim().max(160).optional().default(''),
  startYear: z.number().int().min(1950).max(2100).optional(),
  endYear: z.number().int().min(1950).max(2100).optional(),
})
export type EducationEntry = z.infer<typeof educationEntrySchema>

/** Remote workspace checklist (FR-025). Mbps is required; power backup is in hours. */
export const workspaceSchema = z.object({
  quietSpace: z.boolean(),
  internetMbps: z.number().min(0, 'Enter your download speed').max(10_000),
  headset: z.boolean(),
  webcam: z.boolean(),
  powerBackupHours: z.number().min(0).max(24),
})
export type Workspace = z.infer<typeof workspaceSchema>

export const emptyWorkspace: Workspace = {
  quietSpace: false,
  internetMbps: 0,
  headset: false,
  webcam: false,
  powerBackupHours: 0,
}

export const CANDIDATE_LIMITS = {
  languages: 8,
  skills: 30,
  tools: 30,
  processExperience: 12,
  education: 8,
  headline: 160,
  availabilityHoursPerWeek: 168,
} as const

const tagList = (max: number) =>
  z
    .array(z.string().trim().min(1).max(60))
    .max(max)
    .transform((items) => [...new Set(items.map((s) => sanitizePlainText(s, 60)).filter(Boolean))])

/** Everything a candidate can edit. PUT /candidate/profile replaces the editable profile. */
export const candidateProfileUpdateSchema = z.object({
  headline: z.string().trim().max(CANDIDATE_LIMITS.headline).optional().default(''),
  locationCountry: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, 'Pick a country')
    .optional(),
  locationCity: z.string().trim().max(120).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  phone: z.string().trim().max(32).optional(),
  languages: z.array(languageEntrySchema).max(CANDIDATE_LIMITS.languages).default([]),
  skills: tagList(CANDIDATE_LIMITS.skills).default([]),
  tools: tagList(CANDIDATE_LIMITS.tools).default([]),
  processExperience: z.array(processExperienceSchema).max(CANDIDATE_LIMITS.processExperience).default([]),
  education: z.array(educationEntrySchema).max(CANDIDATE_LIMITS.education).default([]),
  preferredShift: z.string().trim().max(60).optional(),
  salaryExpectationMin: z.number().int().min(0).max(1_000_000).optional(),
  openToWork: z.boolean().optional().default(true),
})
export type CandidateProfileUpdate = z.infer<typeof candidateProfileUpdateSchema>

/** Partial update used by onboarding autosave (PATCH /candidate/profile). */
export const candidateProfilePatchSchema = patchOf(candidateProfileUpdateSchema)
export type CandidateProfilePatch = z.infer<typeof candidateProfilePatchSchema>

export const availabilityUpdateSchema = z.object({ availability: weeklyAvailabilitySchema })
export type AvailabilityUpdate = z.infer<typeof availabilityUpdateSchema>

export const workspaceUpdateSchema = z.object({ workspace: workspaceSchema })
export type WorkspaceUpdate = z.infer<typeof workspaceUpdateSchema>

// Resume upload ----------------------------------------------------------------------------------

/** 5 MB, matching the storage bucket policy (BUILD_SPEC §6). */
export const RESUME_MAX_BYTES = 5 * 1024 * 1024
export const RESUME_EXTENSIONS = ['.pdf', '.doc', '.docx'] as const
export const RESUME_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const

export const resumeUploadRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(120),
  size: z.number().int().positive().max(RESUME_MAX_BYTES, 'Resumes must be 5 MB or smaller'),
})
export type ResumeUploadRequest = z.infer<typeof resumeUploadRequestSchema>

export const resumeUploadResponseSchema = z.object({
  /** Object path inside the private `resumes` bucket. */
  path: z.string(),
  /** Short-lived signed upload token/URL for the browser's direct PUT. */
  uploadUrl: z.string(),
  token: z.string(),
})
export type ResumeUploadResponse = z.infer<typeof resumeUploadResponseSchema>

export const resumeSignedUrlResponseSchema = z.object({
  signedUrl: z.string(),
  expiresIn: z.number().int(),
  fileName: z.string().optional(),
})

// Response ---------------------------------------------------------------------------------------

export type CandidateProfile = CandidateProfileUpdate & {
  id: string
  userId: string
  resumePath: string | null
  workspace: Workspace
  availability: WeeklyAvailability
  completeness: number
  bestTypingWpm: number | null
  bestTypingAccuracy: number | null
  updatedAt: string
}

export const candidateProfileResponseSchema = z.object({
  id: z.uuid(),
  userId: z.uuid(),
  fullName: z.string(),
  email: z.string(),
  headline: z.string(),
  locationCountry: z.string().nullish(),
  locationCity: z.string().nullish(),
  timezone: z.string().nullish(),
  phone: z.string().nullish(),
  languages: z.array(languageEntrySchema),
  skills: z.array(z.string()),
  tools: z.array(z.string()),
  processExperience: z.array(z.unknown()),
  education: z.array(z.unknown()),
  resumePath: z.string().nullable(),
  workspace: z.record(z.string(), z.unknown()),
  availability: z.record(z.string(), z.unknown()),
  preferredShift: z.string().nullish(),
  salaryExpectationMin: z.number().nullish(),
  openToWork: z.boolean(),
  completeness: z.number(),
  bestTypingWpm: z.number().nullable(),
  bestTypingAccuracy: z.number().nullable(),
  updatedAt: z.string(),
})

export const candidateDashboardSchema = z.object({
  profile: candidateProfileResponseSchema,
  onboarding: z.record(z.string(), z.boolean()),
  nextStep: z.string().nullable(),
  counts: z.record(z.string(), z.number()),
  nextInterview: z.unknown().nullable(),
  recommended: z.array(z.unknown()),
  bestNextAction: z.object({ key: z.string(), title: z.string(), description: z.string(), href: z.string() }),
})


/** The ten sections the database scores, each worth 10 points (compute_candidate_completeness). */
export const COMPLETENESS_SECTIONS = [
  { key: 'headline', label: 'A headline', points: 10 },
  { key: 'location', label: 'Location and timezone', points: 10 },
  { key: 'languages', label: 'Languages', points: 10 },
  { key: 'skills', label: 'Skills or tools', points: 10 },
  { key: 'experience', label: 'Process experience', points: 10 },
  { key: 'education', label: 'Education', points: 10 },
  { key: 'resume', label: 'Resume', points: 10 },
  { key: 'workspace', label: 'Remote workspace', points: 10 },
  { key: 'availability', label: 'Weekly availability', points: 10 },
  { key: 'typing', label: 'Typing score', points: 10 },
] as const

export type CompletenessSectionKey = (typeof COMPLETENESS_SECTIONS)[number]['key']

type CompletenessInput = {
  headline?: string | null
  locationCountry?: string | null
  locationCity?: string | null
  timezone?: string | null
  languages?: unknown[] | null
  skills?: string[] | null
  tools?: string[] | null
  processExperience?: unknown[] | null
  education?: unknown[] | null
  resumePath?: string | null
  workspace?: Record<string, unknown> | null
  availability?: Record<string, unknown> | null
  bestTypingWpm?: number | null
}

export type CompletenessResult = {
  score: number
  sections: Array<{ key: CompletenessSectionKey; label: string; done: boolean; points: number }>
}

function hasAvailability(value: Record<string, unknown> | null | undefined) {
  if (!value) return false
  return Object.values(value).some((v) => Array.isArray(v) && v.length > 0)
}

/** Mirrors public.compute_candidate_completeness so the UI can explain the score before saving. */
export function computeCompleteness(input: CompletenessInput): CompletenessResult {
  const done: Record<CompletenessSectionKey, boolean> = {
    headline: Boolean(input.headline?.trim()),
    location: Boolean(input.locationCountry && input.timezone),
    languages: Boolean(input.languages?.length),
    skills: Boolean((input.skills?.length ?? 0) + (input.tools?.length ?? 0)),
    experience: Boolean(input.processExperience?.length),
    education: Boolean(input.education?.length),
    resume: Boolean(input.resumePath),
    workspace: Boolean(input.workspace && Object.keys(input.workspace).length > 0),
    availability: hasAvailability(input.availability),
    typing: input.bestTypingWpm !== null && input.bestTypingWpm !== undefined,
  }
  const sections = COMPLETENESS_SECTIONS.map((s) => ({ ...s, done: done[s.key] }))
  return { score: sections.reduce((sum, s) => sum + (s.done ? s.points : 0), 0), sections }
}

// Onboarding -------------------------------------------------------------------------------------

export type OnboardingStepKey =
  | 'basics'
  | 'languages'
  | 'skills'
  | 'education'
  | 'workspace'
  | 'availability'
  | 'typing'

export const ONBOARDING_STEPS = [
  {
    key: 'basics',
    title: 'Basics & location',
    description: 'Name, headline, country and the timezone you work in.',
    href: '/candidate/onboarding?step=basics',
    required: true,
  },
  {
    key: 'languages',
    title: 'Languages',
    description: 'The languages you support customers in, with CEFR level.',
    href: '/candidate/onboarding?step=languages',
    required: true,
  },
  {
    key: 'skills',
    title: 'Skills & tools',
    description: 'Process experience, tools and the work you know.',
    href: '/candidate/onboarding?step=skills',
    required: true,
  },
  {
    key: 'education',
    title: 'Education & resume',
    description: 'Your background and an up-to-date resume.',
    href: '/candidate/onboarding?step=education',
    required: true,
  },
  {
    key: 'workspace',
    title: 'Remote workspace',
    description: 'Quiet space, internet, headset, webcam and power backup.',
    href: '/candidate/onboarding?step=workspace',
    required: true,
  },
  {
    key: 'availability',
    title: 'Weekly availability',
    description: 'The hours you can work, in your own timezone.',
    href: '/candidate/onboarding?step=availability',
    required: true,
  },
  {
    key: 'typing',
    title: 'Typing test',
    description: 'A two-minute test that unlocks compatibility scores.',
    href: '/candidate/onboarding?step=typing',
    required: false,
  },
] as const satisfies ReadonlyArray<{
  key: OnboardingStepKey
  title: string
  description: string
  href: string
  required: boolean
}>

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number]

export type OnboardingState = Record<OnboardingStepKey, boolean>

export function onboardingState(profile: {
  headline?: string | null
  locationCountry?: string | null
  timezone?: string | null
  languages?: unknown[] | null
  skills?: string[] | null
  tools?: string[] | null
  processExperience?: unknown[] | null
  education?: unknown[] | null
  resumePath?: string | null
  workspace?: Record<string, unknown> | null
  availability?: Record<string, unknown> | null
  bestTypingWpm?: number | null
}): OnboardingState {
  const result = computeCompleteness(profile)
  const done = Object.fromEntries(result.sections.map((s) => [s.key, s.done])) as Record<string, boolean>
  return {
    basics: Boolean(profile.headline?.trim() && profile.locationCountry && profile.timezone),
    languages: Boolean(done.languages),
    skills: Boolean(done.skills && done.experience),
    education: Boolean(done.education && done.resume),
    workspace: Boolean(done.workspace),
    availability: Boolean(done.availability),
    typing: Boolean(done.typing),
  }
}

export function requiredOnboardingComplete(state: OnboardingState): boolean {
  return ONBOARDING_STEPS.filter((s) => s.required).every((s) => state[s.key])
}

export function nextOnboardingStep(state: OnboardingState): OnboardingStepKey | null {
  return ONBOARDING_STEPS.find((s) => !state[s.key])?.key ?? null
}

/** Language proficiency ordering used by compatibility scoring. */
export const PROFICIENCY_RANK: Record<Proficiency, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
  native: 7,
}
