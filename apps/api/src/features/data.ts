import type pg from 'pg'
import type {
  ApplicationStatus,
  JobSummary,
  MatchCandidate,
  NotificationEvent,
  ProcessType,
  UserRole,
  WorkMode,
  ExperienceLevel,
  VerificationStatus,
} from '@remotebpo/shared'
import { compatibilityScore, type MatchJob } from '@remotebpo/shared'
import { AppError } from '../errors'

/** Row mappers and shared queries used by the feature routers. */

export type JobRow = {
  id: string
  slug: string
  title: string
  process_type: ProcessType
  work_mode: WorkMode
  experience_level: ExperienceLevel
  required_languages: unknown
  tools: string[]
  min_typing_wpm: number | null
  shift_label: string | null
  shift_start: string | null
  shift_end: string | null
  timezone: string | null
  schedule_type: string | null
  salary_min: number | null
  salary_max: number | null
  currency: string
  description: string | null
  responsibilities: string[]
  requirements: string[]
  benefits: string[]
  screening_questions: unknown
  workspace_requirements: unknown
  status: string
  published_at: Date | null
  expires_at: Date | null
  closed_at: Date | null
  takedown_reason: string | null
  created_at: Date
  company_id: string
  company_name: string
  company_slug: string
  company_verified: boolean
  company_verification_status: VerificationStatus
  logo_path: string | null
  applicant_count?: string | number
  fee_flagged?: boolean
}

export const JOB_COLUMNS = `
  j.id, j.slug, j.title, j.process_type, j.work_mode, j.experience_level, j.required_languages,
  j.tools, j.min_typing_wpm, j.shift_label, j.shift_start::text as shift_start,
  j.shift_end::text as shift_end, j.timezone, j.schedule_type, j.salary_min, j.salary_max,
  j.currency, j.description, j.responsibilities, j.requirements, j.benefits,
  j.screening_questions, j.workspace_requirements, j.status, j.published_at, j.expires_at,
  j.closed_at, j.takedown_reason, j.created_at,
  c.id as company_id, c.name as company_name, c.slug as company_slug,
  (c.verification_status = 'verified') as company_verified, c.verification_status as company_verification_status,
  c.logo_path,
  (select count(*) from public.applications a where a.job_id = j.id) as applicant_count
`

export const iso = (value: Date | string | null | undefined) =>
  value === null || value === undefined ? null : value instanceof Date ? value.toISOString() : new Date(value).toISOString()

export function rowToJob(row: JobRow): JobSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status as JobSummary['status'],
    companyId: row.company_id,
    companyName: row.company_name,
    companySlug: row.company_slug,
    companyVerified: Boolean(row.company_verified),
    logoPath: row.logo_path,
    processType: row.process_type,
    workMode: row.work_mode,
    experienceLevel: row.experience_level,
    requiredLanguages: (row.required_languages as JobSummary['requiredLanguages']) ?? [],
    tools: row.tools ?? [],
    minTypingWpm: row.min_typing_wpm,
    shiftLabel: row.shift_label,
    shiftStart: row.shift_start,
    shiftEnd: row.shift_end,
    timezone: row.timezone,
    scheduleType: row.schedule_type,
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    currency: row.currency,
    publishedAt: iso(row.published_at),
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at)!,
    applicantCount: row.applicant_count === undefined ? undefined : Number(row.applicant_count),
    feeFlagged: Boolean(row.fee_flagged),
  }
}

export type CandidateMatchRow = {
  user_id: string
  headline: string | null
  location_country: string | null
  location_city: string | null
  timezone: string | null
  languages: MatchCandidate['languages']
  skills: string[] | null
  tools: string[] | null
  process_experience: unknown
  education: unknown
  resume_path: string | null
  workspace: Record<string, unknown> | null
  availability: Record<string, unknown> | null
  completeness: number
  best_typing_wpm: number | null
  best_typing_accuracy: string | number | null
  preferred_shift: string | null
  salary_expectation_min: number | null
  open_to_work: boolean
  full_name: string
  email: string
  phone: string | null
}

export const CANDIDATE_PROFILE_COLUMNS = `
  cp.user_id, cp.headline, cp.location_country, cp.location_city, cp.timezone, cp.languages,
  cp.skills, cp.tools, cp.process_experience, cp.education, cp.resume_path, cp.workspace,
  cp.availability, cp.completeness, cp.best_typing_wpm, cp.best_typing_accuracy, cp.preferred_shift,
  cp.salary_expectation_min, cp.open_to_work, p.full_name, u.email, cp.phone
`

export async function loadCandidateMatch(pool: pg.Pool, userId: string): Promise<CandidateMatchRow | null> {
  const { rows } = await pool.query<CandidateMatchRow>(
    `select ${CANDIDATE_PROFILE_COLUMNS}
     from public.candidate_profiles cp
     join public.profiles p on p.id = cp.user_id
     join auth.users u on u.id = cp.user_id
     where cp.user_id = $1`,
    [userId],
  )
  return rows[0] ?? null
}

export function matchFor(job: JobRow | JobSummary, candidate: CandidateMatchRow) {
  const matchJob: MatchJob = {
    requiredLanguages: (job as JobRow).required_languages as MatchJob['requiredLanguages'],
    tools: (job as JobRow).tools,
    requirements: (job as JobRow).requirements ?? [],
    timezone: (job as JobRow).timezone,
    shiftStart: (job as JobRow).shift_start,
    shiftEnd: (job as JobRow).shift_end,
    scheduleType: (job as JobRow).schedule_type,
  }
  return compatibilityScore(
    {
      languages: candidate.languages,
      skills: candidate.skills,
      tools: candidate.tools,
      timezone: candidate.timezone,
      availability: candidate.availability as MatchCandidate['availability'],
    },
    matchJob,
  )
}

export function toCandidateProfile(row: CandidateMatchRow) {
  return {
    id: row.user_id,
    userId: row.user_id,
    fullName: row.full_name,
    email: row.email,
    headline: row.headline ?? '',
    locationCountry: row.location_country ?? undefined,
    locationCity: row.location_city ?? undefined,
    timezone: row.timezone ?? undefined,
    phone: row.phone ?? undefined,
    languages: (row.languages ?? []) as Array<{ code: string; proficiency: string }>,
    skills: row.skills ?? [],
    tools: row.tools ?? [],
    processExperience: (row.process_experience ?? []) as unknown[],
    education: (row.education ?? []) as unknown[],
    resumePath: row.resume_path,
    workspace: (row.workspace ?? {}) as Record<string, unknown>,
    availability: (row.availability ?? {}) as Record<string, unknown>,
    preferredShift: row.preferred_shift ?? undefined,
    salaryExpectationMin: row.salary_expectation_min ?? undefined,
    openToWork: row.open_to_work,
    completeness: row.completeness,
    bestTypingWpm: row.best_typing_wpm,
    bestTypingAccuracy: row.best_typing_accuracy === null ? null : Number(row.best_typing_accuracy),
    updatedAt: new Date().toISOString(),
  }
}

// Company access --------------------------------------------------------------------------------

export type CompanyRow = {
  id: string
  owner_id: string
  name: string
  slug: string
  logo_path: string | null
  description: string | null
  website: string | null
  industries: string[]
  size: string | null
  hq_country: string | null
  verification_status: VerificationStatus
  verified_at: Date | null
  rating_avg: string | number
  rating_count: number
  created_at: Date
  member_role?: string
}

export const COMPANY_COLUMNS = `
  c.id, c.owner_id, c.name, c.slug, c.logo_path, c.description, c.website, c.industries, c.size,
  c.hq_country, c.verification_status, c.verified_at, c.rating_avg, c.rating_count, c.created_at
`

export function toCompany(row: CompanyRow, openJobs?: number) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    slug: row.slug,
    logoPath: row.logo_path,
    description: row.description,
    website: row.website,
    industries: row.industries ?? [],
    size: row.size,
    hqCountry: row.hq_country,
    verificationStatus: row.verification_status,
    verifiedAt: iso(row.verified_at),
    ratingAvg: Number(row.rating_avg ?? 0),
    ratingCount: row.rating_count ?? 0,
    openJobs,
    createdAt: iso(row.created_at)!,
  }
}

/** The company the signed-in employer belongs to (owner or recruiter), with their member role. */
export async function requireCompany(pool: pg.Pool, userId: string, roles: string[] = ['owner', 'recruiter']) {
  const { rows } = await pool.query<CompanyRow>(
    `select ${COMPANY_COLUMNS}, m.member_role
     from public.company_members m
     join public.companies c on c.id = m.company_id
     where m.user_id = $1 and m.member_role = any($2::public.member_role[])
     order by c.created_at asc limit 1`,
    [userId, roles],
  )
  const row = rows[0]
  if (!row) throw new AppError(404, 'not_found', 'Set up your company profile first.')
  return row
}

// Notifications ---------------------------------------------------------------------------------

export async function notify(
  pool: pg.Pool,
  userId: string,
  type: NotificationEvent,
  payload: Record<string, unknown>,
): Promise<{ inApp: boolean; email: boolean }> {
  const { rows } = await pool.query<{ in_app: boolean; email: boolean }>(
    `select in_app, email from public.notification_preferences where user_id = $1 and event_type = $2`,
    [userId, type],
  )
  const pref = rows[0] ?? { in_app: true, email: true }
  if (pref.in_app) {
    await pool.query(
      `insert into public.notifications (user_id, type, payload) values ($1, $2, $3::jsonb)`,
      [userId, type, JSON.stringify(payload)],
    )
  }
  return { inApp: pref.in_app, email: pref.email }
}

/** Writes an immutable audit row (service-role insert; UPDATE/DELETE are blocked by a trigger). */
export async function audit(
  pool: pg.Pool,
  entry: {
    actorId: string | null
    action: string
    targetType: string
    targetId: string | null
    metadata?: Record<string, unknown>
    ip?: string | null
  },
) {
  await pool.query(
    `insert into public.audit_log (actor_id, action, target_type, target_id, metadata, ip)
     values ($1, $2, $3, $4, $5::jsonb, $6::inet)`,
    [entry.actorId, entry.action, entry.targetType, entry.targetId, JSON.stringify(entry.metadata ?? {}), entry.ip ?? null],
  )
}

/** Runs `work` in a transaction with app.actor_id set, so triggers record who changed a row. */
export async function withActor<T>(
  pool: pg.Pool,
  actorId: string,
  work: (client: pg.PoolClient) => Promise<T>,
  note?: string,
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await client.query(`select set_config('app.actor_id', $1, true)`, [actorId])
    if (note) await client.query(`select set_config('app.status_note', $1, true)`, [note])
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

// Applications ----------------------------------------------------------------------------------

export type ApplicationRow = {
  id: string
  job_id: string
  candidate_id: string
  status: ApplicationStatus
  compatibility_score: number | null
  applied_at: Date
  withdrawn_at: Date | null
  profile_snapshot: Record<string, unknown>
  resume_snapshot_path: string | null
  typing_snapshot: Record<string, unknown> | null
  answers: unknown
  job_title: string
  job_slug: string
  company_id: string
  company_name: string
  candidate_name: string
  candidate_email: string
}

export const APPLICATION_COLUMNS = `
  a.id, a.job_id, a.candidate_id, a.status, a.compatibility_score, a.applied_at, a.withdrawn_at,
  a.profile_snapshot, a.resume_snapshot_path, a.typing_snapshot, a.answers,
  j.title as job_title, j.slug as job_slug, j.company_id, c.name as company_name,
  p.full_name as candidate_name, u.email as candidate_email
`

export async function loadApplication(pool: pg.Pool, applicationId: string): Promise<ApplicationRow | null> {
  const { rows } = await pool.query<ApplicationRow>(
    `select ${APPLICATION_COLUMNS}
     from public.applications a
     join public.jobs j on j.id = a.job_id
     join public.companies c on c.id = j.company_id
     join public.profiles p on p.id = a.candidate_id
     join auth.users u on u.id = a.candidate_id
     where a.id = $1`,
    [applicationId],
  )
  return rows[0] ?? null
}

export function toApplication(row: ApplicationRow) {
  return {
    id: row.id,
    jobId: row.job_id,
    jobTitle: row.job_title,
    jobSlug: row.job_slug,
    companyId: row.company_id,
    companyName: row.company_name,
    candidateId: row.candidate_id,
    candidateName: row.candidate_name,
    candidateEmail: row.candidate_email,
    status: row.status,
    compatibilityScore: row.compatibility_score,
    appliedAt: iso(row.applied_at)!,
    withdrawnAt: iso(row.withdrawn_at),
    profileSnapshot: row.profile_snapshot,
    resumeSnapshotPath: row.resume_snapshot_path,
    typingSnapshot: row.typing_snapshot,
    answers: row.answers ?? [],
  }
}

export async function assertApplicationParty(
  pool: pg.Pool,
  applicationId: string,
  auth: { userId: string; role: UserRole },
): Promise<ApplicationRow> {
  const row = await loadApplication(pool, applicationId)
  if (!row) throw new AppError(404, 'not_found', 'Application not found.')
  if (auth.role === 'admin') return row
  if (row.candidate_id === auth.userId) return row
  if (auth.role === 'employer') {
    const { rowCount } = await pool.query(
      `select 1 from public.company_members m where m.company_id = $1 and m.user_id = $2
         and m.member_role in ('owner','recruiter','viewer')`,
      [row.company_id, auth.userId],
    )
    if (rowCount) return row
  }
  throw new AppError(403, 'forbidden', 'You do not have access to this application.')
}

export async function assertApplicationEmployer(
  pool: pg.Pool,
  applicationId: string,
  userId: string,
): Promise<ApplicationRow> {
  const row = await loadApplication(pool, applicationId)
  if (!row) throw new AppError(404, 'not_found', 'Application not found.')
  const { rowCount } = await pool.query(
    `select 1 from public.company_members m where m.company_id = $1 and m.user_id = $2
       and m.member_role in ('owner','recruiter')`,
    [row.company_id, userId],
  )
  if (!rowCount) throw new AppError(403, 'forbidden', 'You do not have access to this application.')
  return row
}

// Misc ------------------------------------------------------------------------------------------

export function pageParams(page: number, pageSize: number) {
  return { limit: pageSize, offset: (page - 1) * pageSize }
}

export function mapPgError(err: unknown): never {
  const code = (err as { code?: string }).code
  const message = (err as { message?: string }).message ?? ''
  if (code === 'P0409') throw new AppError(409, 'invalid_transition', 'That status change is not allowed.')
  if (code === '23505') {
    if (message.includes('already_applied') || message.includes('applications_job_candidate_key')) {
      throw new AppError(409, 'already_applied', 'You already applied to this job. Track it in your applications.')
    }
    throw new AppError(409, 'conflict', 'That record already exists.')
  }
  if (code === '42501' || message.startsWith('company_not_verified')) {
    throw new AppError(403, 'forbidden', message.includes('company_not_verified')
      ? 'Verify your company before publishing jobs.'
      : 'You do not have permission to do that.')
  }
  throw err
}
