import type {
  AccountStatus,
  AlertFrequency,
  ApplicationStatus,
  DataRequestStatus,
  DataRequestType,
  ExperienceLevel,
  JobStatus,
  MemberRole,
  Proficiency,
  ProcessType,
  ReportStatus,
  ReportTargetType,
  ReviewStatus,
  UserRole,
  VerificationStatus,
  WorkMode,
} from './enums'

/** Human-readable labels for every enum value, shared by web and api (emails). */

export const userRoleLabels: Record<UserRole, string> = {
  candidate: 'Candidate',
  employer: 'Employer',
  admin: 'Admin',
}

export const accountStatusLabels: Record<AccountStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  pending_deletion: 'Pending deletion',
}

export const processTypeLabels: Record<ProcessType, string> = {
  voice: 'Voice Process',
  non_voice: 'Non-Voice Process',
  tech_support: 'Technical Support',
  data_entry: 'Data Entry',
  content_moderation: 'Content Moderation',
  healthcare_bpo: 'Healthcare BPO',
  finance_bpo: 'Finance BPO',
  customer_service: 'Customer Service',
  other: 'Other',
}

export const workModeLabels: Record<WorkMode, string> = {
  voice: 'Voice',
  non_voice: 'Non-Voice',
  blended: 'Blended',
}

export const jobStatusLabels: Record<JobStatus, string> = {
  draft: 'Draft',
  published: 'Published',
  paused: 'Paused',
  closed: 'Closed',
  archived: 'Archived',
}

export const applicationStatusLabels: Record<ApplicationStatus, string> = {
  applied: 'Applied',
  under_review: 'Under review',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
}

export const verificationStatusLabels: Record<VerificationStatus, string> = {
  unverified: 'Unverified',
  pending: 'Pending review',
  verified: 'Verified',
  rejected: 'Rejected',
}

export const reportStatusLabels: Record<ReportStatus, string> = {
  open: 'Open',
  in_review: 'In review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
}

export const proficiencyLabels: Record<Proficiency, string> = {
  A1: 'A1',
  A2: 'A2',
  B1: 'B1',
  B2: 'B2',
  C1: 'C1',
  C2: 'C2',
  native: 'Native',
}

export const experienceLevelLabels: Record<ExperienceLevel, string> = {
  entry: 'Entry level',
  '1_2_years': '1–2 years',
  '3_plus': '3+ years',
}

export const memberRoleLabels: Record<MemberRole, string> = {
  owner: 'Owner',
  recruiter: 'Recruiter',
  viewer: 'Viewer',
}

export const alertFrequencyLabels: Record<AlertFrequency, string> = {
  instant: 'Instantly',
  daily: 'Daily',
  weekly: 'Weekly',
  off: 'Off',
}

export const reviewStatusLabels: Record<ReviewStatus, string> = {
  published: 'Published',
  hidden: 'Hidden',
  removed: 'Removed',
}

export const reportTargetTypeLabels: Record<ReportTargetType, string> = {
  job: 'Job',
  company: 'Company',
  user: 'User',
  review: 'Review',
  message: 'Message',
}

export const dataRequestTypeLabels: Record<DataRequestType, string> = {
  export: 'Data export',
  delete: 'Account deletion',
}

export const dataRequestStatusLabels: Record<DataRequestStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
}
