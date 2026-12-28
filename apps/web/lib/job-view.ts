import {
  normalizeRequiredLanguages,
  requiredLanguageText,
  workModeLabels,
  processTypeLabels,
  salaryLabel,
  type JobSummary,
  type ProcessType,
  type WorkMode,
} from '@remotebpo/shared'
import type { JobCardData } from '@/components/ui/JobCard'

type JobRow = JobSummary & { responseDays?: number | null; saved?: boolean; compatibility?: number }

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  pt: 'Portuguese',
  it: 'Italian',
  nl: 'Dutch',
  pl: 'Polish',
  tr: 'Turkish',
  fil: 'Filipino',
  tl: 'Tagalog',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
}

export function languageLabel(code: string) {
  return LANGUAGE_NAMES[code.toLowerCase()] ?? code.toUpperCase()
}

/** Human label for the strongest required language: "English C1". */
export function strongestLanguage(job: Pick<JobSummary, 'requiredLanguages'>): string {
  const language = normalizeRequiredLanguages(job.requiredLanguages).sort((a, b) => rank(b.minProficiency) - rank(a.minProficiency))[0]
  if (!language) return 'Language not specified'
  return requiredLanguageText(language, languageLabel(language.code))
}

export function requiredLanguagesText(value: unknown): string {
  return normalizeRequiredLanguages(value).map((language) => requiredLanguageText(language, languageLabel(language.code))).join(', ')
}

function rank(proficiency: string | undefined) {
  return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native'].indexOf(proficiency ?? '')
}

export function shiftText(job: Pick<JobSummary, 'shiftLabel' | 'shiftStart' | 'shiftEnd' | 'timezone'>): string {
  if (job.shiftLabel) return job.shiftLabel
  if (job.shiftStart && job.shiftEnd) return `${job.shiftStart.slice(0, 5)}-${job.shiftEnd.slice(0, 5)}`
  if (job.timezone) return `Timezone ${job.timezone}`
  return 'Shift to be confirmed'
}

export function toJobCard(job: JobRow): JobCardData {
  return {
    id: job.id,
    href: `/jobs/${job.slug}`,
    title: job.title,
    company: { name: job.companyName, verified: job.companyVerified },
    processLabel: processTypeLabels[job.processType as ProcessType] ?? job.processType,
    modeLabel: workModeLabels[job.workMode as WorkMode] ?? job.workMode,
    language: strongestLanguage(job),
    shift: shiftText(job),
    salary: salaryLabel(job.salaryMin, job.salaryMax, job.currency),
    tools: job.tools.slice(0, 4),
    postedLabel: job.publishedAt ? relative(job.publishedAt) : 'recently',
    match: job.compatibility,
    responseHint: job.responseDays != null ? `Usually responds in ${job.responseDays} day${job.responseDays === 1 ? '' : 's'}` : undefined,
  }
}

function relative(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diff / 60_000)
  if (minutes < 60) return `${Math.max(minutes, 1)}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

