/**
 * Every jsonb value in the seeded database must have the shape of the shared Zod contracts the
 * API validates on write and the web reads. Strict parsing fails on unknown keys, so a snake_case
 * leftover (e.g. `min_proficiency`, which rendered as "English undefined") cannot hide behind a
 * schema default.
 *
 * Needs `pnpm db:start && pnpm db:reset`. Run with `pnpm --filter @remotebpo/api test:integration`.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  applicationAnswerSchema,
  educationEntrySchema,
  languageEntrySchema,
  processExperienceSchema,
  requiredLanguageSchema,
  screeningQuestionSchema,
  workspaceRequirementsSchema,
  workspaceSchema,
} from '@remotebpo/shared'
import { pool } from './stack'

afterAll(async () => {
  await pool.end()
})

const strictArray = (schema: z.ZodObject) => z.array(schema.strict())

async function rows(sql: string) {
  const { rows } = await pool.query<{ id: string; value: unknown }>(sql)
  expect(rows.length).toBeGreaterThan(0)
  return rows
}

function expectAll(rowsToCheck: Array<{ id: string; value: unknown }>, schema: z.ZodType) {
  const failures = rowsToCheck
    .map((row) => ({ id: row.id, result: schema.safeParse(row.value) }))
    .filter((r) => !r.result.success)
    .map((r) => `${r.id}: ${JSON.stringify(r.result.error?.issues[0])}`)
  expect(failures).toEqual([])
}

describe('seeded jobs', () => {
  it('required_languages use { code, minProficiency }', async () => {
    expectAll(await rows(`select slug as id, required_languages as value from public.jobs`), strictArray(requiredLanguageSchema))
  })

  it('workspace_requirements use the camelCase contract', async () => {
    expectAll(await rows(`select slug as id, workspace_requirements as value from public.jobs`), workspaceRequirementsSchema.strict())
  })

  it('screening_questions use { question, required }', async () => {
    expectAll(await rows(`select slug as id, screening_questions as value from public.jobs`), strictArray(screeningQuestionSchema))
  })
})

describe('seeded candidate profiles', () => {
  it('languages use { code, proficiency }', async () => {
    expectAll(await rows(`select user_id::text as id, languages as value from public.candidate_profiles`), strictArray(languageEntrySchema))
  })

  it('process_experience uses { processType, years }', async () => {
    expectAll(
      await rows(`select user_id::text as id, process_experience as value from public.candidate_profiles`),
      strictArray(processExperienceSchema),
    )
  })

  it('education uses the education entry contract', async () => {
    expectAll(await rows(`select user_id::text as id, education as value from public.candidate_profiles`), strictArray(educationEntrySchema))
  })

  it('a filled-in workspace uses the workspace contract', async () => {
    expectAll(
      await rows(`select user_id::text as id, workspace as value from public.candidate_profiles where workspace <> '{}'::jsonb`),
      workspaceSchema.strict(),
    )
  })
})

describe('seeded applications', () => {
  it('answers use { question, answer } and name a question the job asks', async () => {
    const answerRows = await rows(
      `select a.id::text as id, a.answers as value, j.screening_questions as questions
       from public.applications a join public.jobs j on j.id = a.job_id`,
    )
    expectAll(answerRows, strictArray(applicationAnswerSchema))
    for (const row of answerRows as Array<{ id: string; value: Array<{ question: string }>; questions: Array<{ question: string }> }>) {
      for (const answer of row.value) expect(row.questions.map((q) => q.question)).toContain(answer.question)
    }
  })
})
