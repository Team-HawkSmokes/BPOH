import { describe, expect, it } from 'vitest'
import {
  DatabaseConstants,
  accountStatusLabels,
  accountStatusSchema,
  alertFrequencyLabels,
  alertFrequencySchema,
  applicationStatusLabels,
  applicationStatusSchema,
  dataRequestStatusLabels,
  dataRequestStatusSchema,
  dataRequestTypeLabels,
  dataRequestTypeSchema,
  experienceLevelLabels,
  experienceLevelSchema,
  jobStatusLabels,
  jobStatusSchema,
  memberRoleLabels,
  memberRoleSchema,
  proficiencyLabels,
  proficiencySchema,
  processTypeLabels,
  processTypeSchema,
  reportStatusLabels,
  reportStatusSchema,
  reportTargetTypeLabels,
  reportTargetTypeSchema,
  reviewStatusLabels,
  reviewStatusSchema,
  userRoleLabels,
  userRoleSchema,
  verificationStatusLabels,
  verificationStatusSchema,
  workModeLabels,
  workModeSchema,
} from '../index'

// Postgres enum name -> [shared Zod schema, display labels]
const enums = {
  account_status: [accountStatusSchema, accountStatusLabels],
  alert_frequency: [alertFrequencySchema, alertFrequencyLabels],
  application_status: [applicationStatusSchema, applicationStatusLabels],
  data_request_status: [dataRequestStatusSchema, dataRequestStatusLabels],
  data_request_type: [dataRequestTypeSchema, dataRequestTypeLabels],
  experience_level: [experienceLevelSchema, experienceLevelLabels],
  job_status: [jobStatusSchema, jobStatusLabels],
  member_role: [memberRoleSchema, memberRoleLabels],
  process_type: [processTypeSchema, processTypeLabels],
  proficiency: [proficiencySchema, proficiencyLabels],
  report_status: [reportStatusSchema, reportStatusLabels],
  report_target_type: [reportTargetTypeSchema, reportTargetTypeLabels],
  review_status: [reviewStatusSchema, reviewStatusLabels],
  user_role: [userRoleSchema, userRoleLabels],
  verification_status: [verificationStatusSchema, verificationStatusLabels],
  work_mode: [workModeSchema, workModeLabels],
} as const

describe('shared enums match the database (supabase/migrations)', () => {
  it('covers every Postgres enum', () => {
    expect(Object.keys(enums).sort()).toEqual(Object.keys(DatabaseConstants.public.Enums).sort())
  })

  it.each(Object.entries(enums))('%s has the same values, in order, and a label for each', (name, [schema, labels]) => {
    const dbValues = DatabaseConstants.public.Enums[name as keyof typeof DatabaseConstants.public.Enums]
    expect([...schema.options]).toEqual([...dbValues])
    expect(Object.keys(labels).sort()).toEqual([...dbValues].sort())
  })
})
