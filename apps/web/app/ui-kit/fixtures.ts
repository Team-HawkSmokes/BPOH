/**
 * Demo values for the dev-only /ui-kit page, taken from the design export so the kit can be compared side by side.
 * Never import this file from production routes; real screens get their data from the API.
 */
import type { CompanyCardData } from '@/components/ui/CompanyCard'
import type { FilterGroup } from '@/components/ui/FilterPanel'
import type { JobCardData } from '@/components/ui/JobCard'
import type { KanbanCardData } from '@/components/ui/Kanban'
import type { WorkspaceUser } from '@/components/layout/SideNav'
import {
  emptyAvailability,
  experienceLevelLabels,
  processTypeLabels,
  workModeLabels,
  type ApplicationStatus,
  type WeeklyAvailability,
} from '@remotebpo/shared'

export const KIT_SWATCHES: Array<[label: string, hex: string]> = [
  ['Lime action', '#A3E635'],
  ['Deep ink', '#122327'],
  ['Action ink', '#152925'],
  ['Muted text', '#5A6E66'],
  ['Cool sage', '#9BB0B5'],
  ['Pale sage', '#E4EEE3'],
  ['Soft surface', '#F1F5F2'],
  ['Canvas', '#F3F7F4'],
]

export const KIT_EXTRA_SWATCHES: Array<[label: string, hex: string]> = [
  ['Lime hover', '#8FD51F'],
  ['Green text', '#527B12'],
  ['Green text (large)', '#5C870F'],
  ['Secondary ink', '#344B46'],
  ['Line', '#D9E3DC'],
  ['Danger', '#B94343'],
  ['Surface', '#FFFFFF'],
  ['Funnel olive', '#7CA32E'],
]

export const KIT_JOBS: JobCardData[] = [
  {
    id: 'kit-job-1',
    href: '/jobs/customer-support-specialist-cloudstaff-pro',
    title: 'Customer Support Specialist',
    company: { name: 'Cloudstaff Pro', verified: true },
    processLabel: processTypeLabels.customer_service,
    modeLabel: workModeLabels.voice,
    language: 'English C1',
    shift: 'US hours · GMT-5',
    salary: '$900–$1,200 / month',
    tools: ['Zendesk', 'Slack'],
    match: 94,
    postedLabel: '2h ago',
    responseHint: 'Usually responds in 2 days',
  },
  {
    id: 'kit-job-2',
    href: '/jobs/healthcare-claims-associate-nexacare-solutions',
    title: 'Healthcare Claims Associate',
    company: { name: 'NexaCare Solutions', verified: true },
    processLabel: processTypeLabels.healthcare_bpo,
    modeLabel: workModeLabels.non_voice,
    language: 'English B2',
    shift: 'Day shift · GMT+8',
    salary: '$750–$980 / month',
    tools: ['Salesforce', 'Excel'],
    match: 88,
    postedLabel: 'today',
    responseHint: 'Usually responds in 2 days',
  },
  {
    id: 'kit-job-3',
    href: '/jobs/technical-support-advisor-vertex-global',
    title: 'Technical Support Advisor',
    company: { name: 'Vertex Global', verified: true },
    processLabel: processTypeLabels.tech_support,
    modeLabel: workModeLabels.voice,
    language: 'English C1',
    shift: 'Rotating · UTC',
    salary: '$1,100–$1,450 / month',
    tools: ['Jira', 'Intercom'],
    postedLabel: '1d ago',
  },
]

export const KIT_COMPANIES: CompanyCardData[] = [
  { href: '/companies/cloudstaff-pro', name: 'Cloudstaff Pro', verified: true, industry: 'Customer support', rating: 4.9, openRoles: 12 },
  { href: '/companies/nexacare-solutions', name: 'NexaCare Solutions', verified: true, industry: 'Healthcare operations', rating: 4.7, openRoles: 8 },
  { href: '/companies/vertex-global', name: 'Vertex Global', verified: true, industry: 'Technical support', openRoles: 1 },
]

export const KIT_FILTER_GROUPS: FilterGroup[] = [
  {
    id: 'process',
    label: 'Process type',
    options: [
      { value: 'customer_service', label: 'Customer service', count: 86 },
      { value: 'tech_support', label: 'Technical support', count: 42 },
      { value: 'healthcare_bpo', label: processTypeLabels.healthcare_bpo, count: 31 },
      { value: 'data_entry', label: 'Data entry', count: 57 },
    ],
  },
  {
    id: 'mode',
    label: 'Work style',
    options: [
      { value: 'voice', label: workModeLabels.voice, count: 88 },
      { value: 'non_voice', label: workModeLabels.non_voice, count: 73 },
      { value: 'blended', label: workModeLabels.blended, count: 29 },
    ],
  },
  {
    id: 'shift',
    label: 'Shift & timezone',
    options: [
      { value: 'my_tz', label: 'My timezone ±2h', count: 96 },
      { value: 'day', label: 'Day shift', count: 61 },
      { value: 'night', label: 'Night shift', count: 44 },
    ],
  },
  {
    id: 'experience',
    label: 'Experience',
    options: [
      { value: 'entry', label: experienceLevelLabels.entry, count: 92 },
      { value: '1_2_years', label: experienceLevelLabels['1_2_years'], count: 55 },
      { value: '3_plus', label: experienceLevelLabels['3_plus'], count: 24 },
    ],
  },
]

export const KIT_PIPELINE: Array<{ status: ApplicationStatus; cards: KanbanCardData[] }> = [
  {
    status: 'applied',
    cards: [
      { id: 'a1', href: '/employer/applicants/a1', name: 'Alex Morgan', subtitle: 'Customer support · 2y', match: 94, typingWpm: 48, tags: ['English C1', 'Zendesk'], appliedLabel: '2h ago' },
      { id: 'a2', href: '/employer/applicants/a2', name: 'Priya Shah', subtitle: 'Customer support · 3y', match: 91, typingWpm: 52, tags: ['English C1', 'Zendesk'], appliedLabel: '5h ago' },
    ],
  },
  {
    status: 'under_review',
    cards: [
      { id: 'a3', href: '/employer/applicants/a3', name: 'Jordan Lee', subtitle: 'Customer support · 2y', match: 89, typingWpm: 44, tags: ['English C1'], appliedLabel: '1d ago' },
    ],
  },
  {
    status: 'assessment',
    cards: [
      { id: 'a4', href: '/employer/applicants/a4', name: 'Samira Ali', subtitle: 'Tech support · 4y', match: 92, typingWpm: 56, tags: ['English C2', 'Jira'], appliedLabel: '2d ago' },
    ],
  },
  {
    status: 'interview',
    cards: [
      { id: 'a5', href: '/employer/applicants/a5', name: 'Chris Kim', subtitle: 'Customer support · 1y', match: 86, tags: ['English B2'], appliedLabel: '3d ago' },
    ],
  },
  {
    status: 'offer',
    cards: [
      { id: 'a6', href: '/employer/applicants/a6', name: 'Rina Bose', subtitle: 'Customer support · 5y', match: 96, typingWpm: 61, tags: ['English C1', 'Zendesk'], appliedLabel: '6d ago' },
    ],
  },
]

export type KitVerificationRow = {
  id: string
  company: string
  country: string
  submitted: string
  documents: string
  documentsComplete: boolean
  risk: string | null
  reviewer: string
}

export const KIT_VERIFICATIONS: KitVerificationRow[] = [
  { id: 'v1', company: 'BrightPath CX', country: 'United Kingdom', submitted: 'Today, 9:42 AM', documents: '4 of 4', documentsComplete: true, risk: null, reviewer: 'Unassigned' },
  { id: 'v2', company: 'CareAxis Global', country: 'Philippines', submitted: 'Today, 8:15 AM', documents: '4 of 4', documentsComplete: true, risk: 'Domain mismatch', reviewer: 'M. Chen' },
  { id: 'v3', company: 'NovaLink Services', country: 'United Kingdom', submitted: 'Yesterday', documents: '3 of 4', documentsComplete: false, risk: 'Missing registration', reviewer: 'Unassigned' },
]

export const KIT_USERS: Record<'candidate' | 'employer' | 'admin', WorkspaceUser> = {
  candidate: { name: 'Alex Morgan' },
  employer: { name: 'Jamie Rivera' },
  admin: { name: 'Maya Chen', subtitle: 'Trust & Safety Admin' },
}

export function kitAvailability(): WeeklyAvailability {
  const value = emptyAvailability()
  for (const day of ['mon', 'tue', 'wed', 'thu', 'fri'] as const) value[day] = [9, 10, 11, 12, 13, 14, 15, 16, 17]
  return value
}
