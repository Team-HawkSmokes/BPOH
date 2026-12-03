import { randomBytes } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import {
  TYPING_DURATION_SECONDS,
  TYPING_MIN_SUBMISSION_SECONDS,
  TYPING_SUBMISSION_GRACE_SECONDS,
  TYPING_MAX_WPM,
  validateTypingSubmission,
} from '@remotebpo/shared'
import type { AuthMiddleware } from '../auth/middleware'
import { AppError } from '../errors'
import { validated } from '../middleware/validate'
import type { OpenApiRegistry } from '../openapi'
import type { FeatureDeps } from '../features/context'

const startSchema = z.object({ language: z.string().trim().min(2).max(8).default('en') })
const submitSchema = z.object({
  attemptId: z.uuid(),
  nonce: z.string().min(16).max(200),
  typed: z.string().max(4000),
})

const FALLBACK_PASSAGE =
  'Thank you for contacting our support team. I understand how frustrating a delayed order can be, and I am happy to help. I have checked the tracking details and your parcel is with the local courier. It should arrive within two business days. Is there anything else I can help you with today?'

export function typingRouter(registry: OpenApiRegistry, auth: AuthMiddleware, deps: FeatureDeps) {
  const router = Router()
  const route = registry.for(router, '/api/v1')
  const candidate = auth.protect('candidate')

  route(
    {
      method: 'get',
      path: '/typing/start',
      summary: 'Start a typing attempt (server picks the passage and start time)',
      tags: ['Typing'],
      auth: true,
      request: { query: startSchema },
      responses: { 200: { description: 'Attempt' } },
    },
    ...candidate,
    async (req, res) => {
      const { language } = req.valid!.query as { language: string }
      const { rows } = await deps.pool.query<{ id: string; text: string; difficulty: string }>(
        `select id, text, difficulty from public.typing_texts where language = $1 order by random() limit 1`,
        [language],
      )
      let text = rows[0]
      if (!text) {
        const inserted = await deps.pool.query<{ id: string; text: string; difficulty: string }>(
          `insert into public.typing_texts (text, difficulty, language) values ($1,'easy',$2)
           returning id, text, difficulty`,
          [FALLBACK_PASSAGE, language],
        )
        text = inserted.rows[0]!
      }
      const nonce = randomBytes(24).toString('base64url')
      const { rows: attempts } = await deps.pool.query<{ id: string; started_at: Date }>(
        `insert into public.typing_attempts (user_id, text_id, nonce, started_at)
         values ($1,$2,$3, now()) returning id, started_at`,
        [req.auth!.userId, text.id, nonce],
      )
      res.setHeader('Cache-Control', 'no-store')
      res.json({
        attemptId: attempts[0]!.id,
        nonce,
        passage: text.text,
        difficulty: text.difficulty,
        startedAt: attempts[0]!.started_at.toISOString(),
        durationSeconds: TYPING_DURATION_SECONDS,
      })
    },
  )

  route(
    {
      method: 'post',
      path: '/typing/submit',
      summary: 'Submit a typing attempt; the server recomputes WPM and accuracy',
      description: 'Rejects reused nonces, submissions outside the test window and impossible speeds.',
      tags: ['Typing'],
      auth: true,
      request: { body: submitSchema },
      responses: { 200: { description: 'Typing score' } },
    },
    ...candidate,
    async (req, res) => {
      const { attemptId, nonce, typed } = validated(req, 'body', submitSchema)
      const { rows } = await deps.pool.query<{
        id: string
        user_id: string
        started_at: Date
        submitted_at: Date | null
        text: string
      }>(
        `select a.id, a.user_id, a.started_at, a.submitted_at, t.text
         from public.typing_attempts a join public.typing_texts t on t.id = a.text_id
         where a.id = $1 and a.nonce = $2`,
        [attemptId, nonce],
      )
      const attempt = rows[0]
      if (!attempt || attempt.user_id !== req.auth!.userId) {
        throw new AppError(404, 'not_found', 'Typing attempt not found. Start a new test.')
      }
      if (attempt.submitted_at) {
        throw new AppError(409, 'already_submitted', 'This attempt was already submitted. Start a new test.')
      }
      const now = new Date()
      const result = validateTypingSubmission({
        passage: attempt.text,
        typed,
        startedAt: attempt.started_at,
        submittedAt: now,
        now,
      })
      const elapsed = Math.max(0, (now.getTime() - attempt.started_at.getTime()) / 1000)
      if (!result.valid) {
        const message =
          result.reason === 'too_fast'
            ? `That was too quick to be a real test. Spend at least ${TYPING_MIN_SUBMISSION_SECONDS} seconds typing.`
            : result.reason === 'expired'
              ? 'The two-minute test window has closed. Start a new test.'
              : 'This submission could not be verified. Start a new test.'
        await deps.pool.query(
          `update public.typing_attempts set submitted_at = now(), valid = false, wpm = 0, accuracy = 0 where id = $1`,
          [attempt.id],
        )
        throw new AppError(400, 'invalid_attempt', message)
      }
      // Extra anti-cheat: a pasted passage still needs plausible typing time (chars per second cap).
      if (typed.length > 0 && typed.length / Math.max(elapsed, 1) > 22) {
        await deps.pool.query(
          `update public.typing_attempts set submitted_at = now(), valid = false, wpm = 0, accuracy = 0 where id = $1`,
          [attempt.id],
        )
        throw new AppError(400, 'invalid_attempt', 'That typing speed is not possible. Start a new test.')
      }
      const score = result.score
      await deps.pool.query(
        `update public.typing_attempts set submitted_at = now(), wpm = $2, accuracy = $3, valid = true where id = $1`,
        [attempt.id, score.wpm, score.accuracy],
      )
      await deps.pool.query(
        `update public.candidate_profiles set
           best_typing_wpm = greatest(coalesce(best_typing_wpm, 0), $2),
           best_typing_accuracy = greatest(coalesce(best_typing_accuracy, 0), $3)
         where user_id = $1`,
        [req.auth!.userId, score.wpm, score.accuracy],
      )
      res.json({
        ...score,
        durationSeconds: Math.round(elapsed),
        remainingSeconds: Math.max(0, TYPING_DURATION_SECONDS + TYPING_SUBMISSION_GRACE_SECONDS - Math.round(elapsed)),
        cappedAt: TYPING_MAX_WPM,
      })
    },
  )

  route(
    {
      method: 'get',
      path: '/typing/history',
      summary: 'The candidate’s typing attempts and personal bests',
      tags: ['Typing'],
      auth: true,
      responses: { 200: { description: 'History' } },
    },
    ...candidate,
    async (req, res) => {
      const { rows } = await deps.pool.query(
        `select a.id, a.wpm, a.accuracy, a.valid, a.created_at, left(t.text, 80) as passage_preview
         from public.typing_attempts a join public.typing_texts t on t.id = a.text_id
         where a.user_id = $1 order by a.created_at desc limit 20`,
        [req.auth!.userId],
      )
      const best = await deps.pool.query<{ best_typing_wpm: number | null; best_typing_accuracy: string | null }>(
        `select best_typing_wpm, best_typing_accuracy from public.candidate_profiles where user_id = $1`,
        [req.auth!.userId],
      )
      res.json({
        attempts: rows.map((row) => ({
          id: row.id,
          wpm: row.wpm ?? 0,
          accuracy: row.accuracy === null ? 0 : Number(row.accuracy),
          valid: row.valid,
          createdAt: row.created_at,
          passagePreview: row.passage_preview,
        })),
        bestWpm: best.rows[0]?.best_typing_wpm ?? null,
        bestAccuracy: best.rows[0]?.best_typing_accuracy === null || best.rows[0]?.best_typing_accuracy === undefined
          ? null
          : Number(best.rows[0].best_typing_accuracy),
      })
    },
  )

  return router
}
