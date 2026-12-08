import type { WeeklyAvailability, WeekDay } from './availability'
import { WEEK_DAYS } from './availability'
import { PROFICIENCY_RANK } from './candidates'
import type { Proficiency } from './enums'

/**
 * Compatibility score (BUILD_SPEC §7 FR-082), one shared implementation for API and web:
 *   language 40 + skills/tools 35 + timezone/shift overlap 25.
 * The timezone part converts the job's local shift into the candidate's timezone for a winter and a
 * summer week, so DST changes and shifts that cross midnight are handled without a date library.
 */

/** A language the candidate speaks (candidate profile `languages`). */
export type MatchLanguage = { code: string; proficiency: Proficiency }
/** A language the job requires, with the minimum level (job `requiredLanguages`, see requiredLanguageSchema). */
export type MatchRequiredLanguage = { code: string; minProficiency: Proficiency }

export type MatchCandidate = {
  languages?: MatchLanguage[] | null
  skills?: string[] | null
  tools?: string[] | null
  timezone?: string | null
  availability?: Partial<WeeklyAvailability> | null
}

export type MatchJob = {
  requiredLanguages?: MatchRequiredLanguage[] | null
  tools?: string[] | null
  requirements?: string[] | null
  timezone?: string | null
  shiftStart?: string | null
  shiftEnd?: string | null
  scheduleType?: string | null
}

export type CompatibilityBreakdown = {
  total: number
  language: number
  skills: number
  timezone: number
  matchedRequirements: number
  totalRequirements: number
  label: 'Excellent match' | 'Strong match' | 'Fair match' | 'Limited match'
  details: {
    languages: Array<{ code: string; required: Proficiency; candidate: Proficiency | null; met: boolean }>
    matchedTools: string[]
    missingTools: string[]
    timezoneOverlapPercent: number
  }
}

export const COMPATIBILITY_WEIGHTS = { language: 40, skills: 35, timezone: 25 } as const

const normaliseLanguage = (code: string) => code.trim().toLowerCase().split(/[-_]/)[0] ?? ''

const STOP_WORDS = new Set([
  'and','the','for','with','you','your','our','are','will','that','this','from','have','has','can','must',
  'able','work','working','role','team','job','years','year','plus','experience','knowledge','strong',
  'good','excellent','ability','skills','required','requirements','responsibilities','remote','full',
  'time','english','using','use','new','all','any','other','within','across','into','per','day','week',
])

function tokenise(values: Array<string | null | undefined>): string[] {
  const tokens = new Set<string>()
  for (const value of values) {
    if (!value) continue
    for (const raw of value.toLowerCase().split(/[^a-z0-9+#.]+/)) {
      const token = raw.replace(/^[.]+|[.]+$/g, '')
      if (token.length >= 2 && !STOP_WORDS.has(token) && !/^\d+$/.test(token)) tokens.add(token)
    }
  }
  return [...tokens]
}

// Timezone helpers -------------------------------------------------------------------------------

/** Offset of `timeZone` from UTC in minutes (east positive) at the given instant. */
export function timezoneOffsetMinutes(timeZone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour') % 24
  const minute = get('minute')
  const second = get('second')
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  return Math.round((asUtc - date.getTime()) / 60_000)
}

function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format()
    return true
  } catch {
    return false
  }
}

function parseShiftTime(value: string | null | undefined): number | null {
  if (!value) return null
  const match = /^(\d{1,2}):(\d{2})/.exec(value)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour + minute / 60
}

/** Length of a shift in hours; end <= start means it crosses midnight. */
export function shiftDurationHours(start: string, end: string): number | null {
  const s = parseShiftTime(start)
  const e = parseShiftTime(end)
  if (s === null || e === null || s === e) return null
  const duration = e > s ? e - s : 24 - s + e
  return duration > 0 ? duration : null
}

function isHourInShift(hour: number, start: number, end: number): boolean {
  if (end > start) return hour >= start && hour < end
  // Crosses midnight, e.g. 22:00 -> 06:00.
  return hour >= start || hour < end
}

function overlapForWeek(
  jobTimezone: string,
  shiftStart: number,
  shiftEnd: number,
  candidateTimezone: string,
  availability: Partial<WeeklyAvailability>,
  referenceMondayUtc: Date,
  days: WeekDay[],
): number {
  const shiftHours = shiftEnd > shiftStart ? shiftEnd - shiftStart : 24 - shiftStart + shiftEnd
  let overlap = 0
  for (const day of days) {
    const dayIndex = WEEK_DAYS.indexOf(day)
    const hours = availability[day] ?? []
    // Noon UTC on the reference day; the candidate's local calendar date is derived from it.
    const noon = new Date(referenceMondayUtc.getTime() + dayIndex * 86_400_000 + 12 * 3_600_000)
    const candidateOffset = timezoneOffsetMinutes(candidateTimezone, noon)
    const local = new Intl.DateTimeFormat('en-US', {
      timeZone: candidateTimezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(noon)
    const part = (type: string) => Number(local.find((p) => p.type === type)?.value)
    for (const hour of hours) {
      const instant = new Date(Date.UTC(part('year'), part('month') - 1, part('day'), hour) - candidateOffset * 60_000)
      const jobOffset = timezoneOffsetMinutes(jobTimezone, instant)
      const jobLocal = new Date(instant.getTime() + jobOffset * 60_000)
      const jobHour = jobLocal.getUTCHours() + jobLocal.getUTCMinutes() / 60
      if (isHourInShift(jobHour, shiftStart, shiftEnd)) overlap += 1
    }
  }
  return Math.min(100, Math.round((overlap / (shiftHours * days.length)) * 100))
}

/** Which weekdays a schedule covers. Defaults to Monday–Friday when the job does not say. */
export function scheduleDays(scheduleType?: string | null): WeekDay[] {
  const value = (scheduleType ?? '').toLowerCase()
  if (/weekend/.test(value)) return ['sat', 'sun']
  if (/rotating|24\/7|any day|seven days|7 days|flexible/.test(value)) return [...WEEK_DAYS]
  return ['mon', 'tue', 'wed', 'thu', 'fri']
}

/** Share of the job's weekly shift covered by the candidate's availability, averaged over DST seasons. */
export function timezoneOverlapPercent(
  jobTimezone: string | null | undefined,
  shiftStart: string | null | undefined,
  shiftEnd: string | null | undefined,
  candidateTimezone: string | null | undefined,
  availability: Partial<WeeklyAvailability> | null | undefined,
  scheduleType?: string | null,
): number {
  if (!jobTimezone || !shiftStart || !shiftEnd) return 100
  if (!candidateTimezone || !availability) return 0
  if (!isValidTimeZone(jobTimezone) || !isValidTimeZone(candidateTimezone)) return 0
  const start = parseShiftTime(shiftStart)
  const end = parseShiftTime(shiftEnd)
  if (start === null || end === null || start === end) return 0
  const days = scheduleDays(scheduleType)
  const winter = overlapForWeek(jobTimezone, start, end, candidateTimezone, availability, new Date('2026-01-05T00:00:00Z'), days)
  const summer = overlapForWeek(jobTimezone, start, end, candidateTimezone, availability, new Date('2026-07-06T00:00:00Z'), days)
  return Math.round((winter + summer) / 2)
}

// Scoring ----------------------------------------------------------------------------------------

export function compatibilityScore(candidate: MatchCandidate, job: MatchJob): CompatibilityBreakdown {
  // Entries without a known level are ignored rather than turning the score into NaN.
  const required = (job.requiredLanguages ?? []).filter(
    (l) => normaliseLanguage(l.code) && PROFICIENCY_RANK[l.minProficiency] !== undefined,
  )
  const languages = required.map((req) => {
    const match = (candidate.languages ?? []).find(
      (l) => normaliseLanguage(l.code) === normaliseLanguage(req.code) && PROFICIENCY_RANK[l.proficiency] !== undefined,
    )
    return {
      code: req.code,
      required: req.minProficiency,
      candidate: match?.proficiency ?? null,
      met: Boolean(match && PROFICIENCY_RANK[match.proficiency] >= PROFICIENCY_RANK[req.minProficiency]),
    }
  })
  const languagePoints =
    languages.length === 0
      ? COMPATIBILITY_WEIGHTS.language
      : (languages.reduce((sum, l) => {
          if (l.met) return sum + 1
          if (!l.candidate) return sum
          // Partial credit for a known but lower level.
          return sum + PROFICIENCY_RANK[l.candidate] / PROFICIENCY_RANK[l.required]
        }, 0) /
          languages.length) *
        COMPATIBILITY_WEIGHTS.language

  const candidateTokens = new Set(
    tokenise([...(candidate.tools ?? []), ...(candidate.skills ?? [])]),
  )
  const toolRatio =
    job.tools?.length
      ? job.tools.filter((tool) => candidateTokens.has(tool.toLowerCase().trim())).length / job.tools.length
      : 1
  const requirementTokens = tokenise([...(job.requirements ?? [])])
  const requirementRatio =
    requirementTokens.length === 0
      ? 1
      : requirementTokens.filter((t) => candidateTokens.has(t)).length / requirementTokens.length
  // Tools carry 70% of the skills weight (exact names), requirement wording the remaining 30%.
  const skillsRatio = job.tools?.length || job.requirements?.length ? toolRatio * 0.7 + requirementRatio * 0.3 : 1
  const skillsPoints = skillsRatio * COMPATIBILITY_WEIGHTS.skills

  const overlap = timezoneOverlapPercent(
    job.timezone,
    job.shiftStart,
    job.shiftEnd,
    candidate.timezone,
    candidate.availability,
    job.scheduleType,
  )
  const timezonePoints = (overlap / 100) * COMPATIBILITY_WEIGHTS.timezone

  const total = Math.max(0, Math.min(100, Math.round(languagePoints + skillsPoints + timezonePoints)))

  const totalRequirements =
    languages.length + (job.tools?.length ?? 0) + (job.requirements?.length ?? 0) + (job.timezone && job.shiftStart ? 1 : 0)
  const languageMet = languages.filter((l) => l.met).length
  const toolsMet = (job.tools ?? []).filter((tool) =>
    candidateTokens.has(tool.toLowerCase().trim()),
  ).length
  const requirementMet = (job.requirements ?? []).filter((requirement) => {
    const tokens = tokenise([requirement])
    return tokens.length === 0 || tokens.some((t) => candidateTokens.has(t))
  }).length
  const timezoneMet = overlap >= 50 ? 1 : 0
  const matchedRequirements = languageMet + toolsMet + requirementMet + (job.timezone && job.shiftStart ? timezoneMet : 0)

  const label =
    total >= 90
      ? 'Excellent match'
      : total >= 75
        ? 'Strong match'
        : total >= 55
          ? 'Fair match'
          : 'Limited match'

  return {
    total,
    language: Math.round(languagePoints),
    skills: Math.round(skillsPoints),
    timezone: Math.round(timezonePoints),
    matchedRequirements,
    totalRequirements,
    label,
    details: {
      languages,
      matchedTools: (job.tools ?? []).filter((tool) => candidateTokens.has(tool.toLowerCase().trim())),
      missingTools: (job.tools ?? []).filter((tool) => !candidateTokens.has(tool.toLowerCase().trim())),
      timezoneOverlapPercent: overlap,
    },
  }
}
