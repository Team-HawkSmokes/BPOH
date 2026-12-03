/**
 * Typing assessment maths (BUILD_SPEC §7 FR-120). The server is the only authority: it issues the
 * passage and start time, then recomputes the score from the typed text on submit.
 *
 *   WPM      = (correct characters / 5) / minutes
 *   accuracy = correct characters / typed characters
 */

export const TYPING_DURATION_SECONDS = 120
export const TYPING_MAX_WPM = 200
/** Submissions faster than this cannot be a real two-minute test. */
export const TYPING_MIN_SUBMISSION_SECONDS = 20
/** Grace for network latency on top of the 2-minute limit. */
export const TYPING_SUBMISSION_GRACE_SECONDS = 30

export type TypingScore = {
  wpm: number
  accuracy: number
  correctChars: number
  typedChars: number
  durationSeconds: number
}

/** Number of characters that match the passage at the same position. */
export function countCorrectCharacters(passage: string, typed: string): number {
  const length = Math.min(passage.length, typed.length)
  let correct = 0
  for (let i = 0; i < length; i += 1) {
    if (passage[i] === typed[i]) correct += 1
  }
  return correct
}

export function computeTypingScore(
  passage: string,
  typed: string,
  startedAt: Date,
  submittedAt: Date,
): TypingScore {
  const correctChars = countCorrectCharacters(passage, typed)
  const typedChars = typed.length
  const durationSeconds = Math.max(0, (submittedAt.getTime() - startedAt.getTime()) / 1000)
  const minutes = durationSeconds / 60
  const wpm = minutes > 0 ? (correctChars / 5) / minutes : 0
  const accuracy = typedChars > 0 ? (correctChars / typedChars) * 100 : 0
  return {
    wpm: Math.max(0, Math.min(TYPING_MAX_WPM, Math.round(wpm))),
    accuracy: Math.round(Math.max(0, Math.min(100, accuracy)) * 100) / 100,
    correctChars,
    typedChars,
    durationSeconds,
  }
}

export type ValidationResult = { valid: true; score: TypingScore } | { valid: false; reason: string }

/**
 * Rejects impossible or tampered submissions: timing outside the test window, typed text far longer
 * than the passage, or an implied speed above the human limit.
 */
export function validateTypingSubmission(input: {
  passage: string
  typed: string
  startedAt: Date
  submittedAt: Date
  now?: Date
}): ValidationResult {
  const now = input.now ?? new Date()
  const elapsed = (input.submittedAt.getTime() - input.startedAt.getTime()) / 1000
  if (!Number.isFinite(elapsed) || elapsed < TYPING_MIN_SUBMISSION_SECONDS) {
    return { valid: false, reason: 'too_fast' }
  }
  if (elapsed > TYPING_DURATION_SECONDS + TYPING_SUBMISSION_GRACE_SECONDS) {
    return { valid: false, reason: 'expired' }
  }
  if (input.submittedAt.getTime() > now.getTime() + 5_000) {
    return { valid: false, reason: 'future_timestamp' }
  }
  if (input.typed.length > input.passage.length + 200) {
    return { valid: false, reason: 'too_much_text' }
  }
  const score = computeTypingScore(input.passage, input.typed, input.startedAt, input.submittedAt)
  if (score.wpm > TYPING_MAX_WPM) return { valid: false, reason: 'impossible_speed' }
  return { valid: true, score }
}

export type TypingAttempt = {
  id: string
  wpm: number
  accuracy: number
  valid: boolean
  createdAt: string
  passagePreview: string
}

export type TypingHistory = {
  attempts: TypingAttempt[]
  bestWpm: number | null
  bestAccuracy: number | null
}
