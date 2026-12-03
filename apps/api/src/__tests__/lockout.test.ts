import { describe, expect, it } from 'vitest'
import { combineLockout, evaluateLockout, hashEmail, LOCKOUT_WINDOW_MS, progressiveDelayMs } from '../auth/lockout'

const now = new Date('2026-12-01T12:00:00Z')
const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000)

describe('evaluateLockout', () => {
  it('stays open below 5 failures in the window', () => {
    expect(evaluateLockout([1, 2, 3, 4].map(minutesAgo), now)).toEqual({ locked: false, until: null, failures: 4 })
  })

  it('locks on the 5th failure until 15 minutes after it', () => {
    const state = evaluateLockout([1, 2, 3, 4, 5].map(minutesAgo), now)
    expect(state.locked).toBe(true)
    expect(state.until).toEqual(new Date(minutesAgo(5).getTime() + LOCKOUT_WINDOW_MS))
  })

  it('ignores failures older than 15 minutes', () => {
    expect(evaluateLockout([1, 2, 3, 4, 16].map(minutesAgo), now).locked).toBe(false)
  })

  it('reopens once the 5th most recent failure is 15 minutes old', () => {
    expect(evaluateLockout([10, 11, 12, 13, 15].map(minutesAgo), now).locked).toBe(false)
    expect(evaluateLockout([10, 11, 12, 13, 14].map(minutesAgo), now).locked).toBe(true)
  })
})

describe('combineLockout', () => {
  it('locks when either the email or the IP is locked, until the later end', () => {
    const email = evaluateLockout([1, 2].map(minutesAgo), now)
    const ip = evaluateLockout([1, 2, 3, 4, 5].map(minutesAgo), now)
    const combined = combineLockout(email, ip)
    expect(combined.locked).toBe(true)
    expect(combined.until).toEqual(ip.until)
    expect(combined.failures).toBe(5)
  })
})

describe('progressiveDelayMs', () => {
  it('doubles from 250 ms and caps at 4 s', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(progressiveDelayMs)).toEqual([0, 250, 500, 1000, 2000, 4000, 4000, 4000])
  })
})

describe('hashEmail', () => {
  it('normalizes case and whitespace and never contains the address', () => {
    const a = hashEmail('Alex.Rivera@Example.com ', 'secret-1')
    expect(a).toBe(hashEmail('alex.rivera@example.com', 'secret-1'))
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toContain('alex')
  })

  it('is keyed: another secret gives another hash', () => {
    expect(hashEmail('a@b.test', 'secret-1')).not.toBe(hashEmail('a@b.test', 'secret-2'))
  })
})
