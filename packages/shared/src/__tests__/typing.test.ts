import { describe, expect, it } from 'vitest'
import {
  computeTypingScore,
  countCorrectCharacters,
  validateTypingSubmission,
  TYPING_DURATION_SECONDS,
} from '../typing'

const passage = 'The quick brown fox jumps over the lazy dog. '
  + 'Remote support teams answer customers with clarity and care. ' // 123 chars
const started = new Date('2026-06-01T10:00:00Z')

describe('typing score', () => {
  it('counts only characters that match at the same position', () => {
    expect(countCorrectCharacters('abcde', 'abXde')).toBe(4)
    expect(countCorrectCharacters('abc', 'abcdef')).toBe(3)
    expect(countCorrectCharacters('abc', '')).toBe(0)
  })

  it('computes WPM = (correct / 5) / minutes and accuracy = correct / typed', () => {
    const typed = passage.slice(0, 100)
    const score = computeTypingScore(passage, typed, started, new Date(started.getTime() + 60_000))
    expect(score.correctChars).toBe(100)
    expect(score.typedChars).toBe(100)
    expect(score.wpm).toBe(20) // 100/5 = 20 words in one minute
    expect(score.accuracy).toBe(100)
  })

  it('reduces accuracy for mistakes', () => {
    const typed = passage.slice(0, 100).replace('quick', 'qUICK')
    const score = computeTypingScore(passage, typed, started, new Date(started.getTime() + 60_000))
    expect(score.accuracy).toBe(96)
  })

  it('caps WPM at 200', () => {
    const score = computeTypingScore('a'.repeat(5000), 'a'.repeat(5000), started, new Date(started.getTime() + 1000))
    expect(score.wpm).toBe(200)
  })
})

describe('typing submission validation', () => {
  const base = {
    passage,
    typed: passage.slice(0, 120),
    startedAt: started,
  }

  it('accepts a normal two-minute submission', () => {
    const result = validateTypingSubmission({
      ...base,
      submittedAt: new Date(started.getTime() + TYPING_DURATION_SECONDS * 1000),
      now: new Date(started.getTime() + TYPING_DURATION_SECONDS * 1000 + 1000),
    })
    expect(result.valid).toBe(true)
  })

  it('rejects impossible speed and timing', () => {
    expect(
      validateTypingSubmission({ ...base, submittedAt: new Date(started.getTime() + 5_000) }).valid,
    ).toBe(false)
    expect(
      validateTypingSubmission({
        ...base,
        typed: 'a'.repeat(1999),
        submittedAt: new Date(started.getTime() + 20_000),
        now: new Date(started.getTime() + 21_000),
      }).valid,
    ).toBe(false)
  })

  it('rejects a submission after the test window', () => {
    expect(
      validateTypingSubmission({
        ...base,
        submittedAt: new Date(started.getTime() + 10 * 60_000),
        now: new Date(started.getTime() + 10 * 60_000),
      }).valid,
    ).toBe(false)
  })

  it('rejects a future timestamp', () => {
    const now = new Date(started.getTime() + 60_000)
    expect(
      validateTypingSubmission({ ...base, submittedAt: new Date(started.getTime() + 120_000), now }).valid,
    ).toBe(false)
  })
})
