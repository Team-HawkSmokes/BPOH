import { describe, expect, it } from 'vitest'
import {
  compatibilityScore,
  shiftDurationHours,
  timezoneOffsetMinutes,
  timezoneOverlapPercent,
} from '../compatibility'

describe('timezone overlap', () => {
  const availability = {
    mon: [9, 10, 11, 12, 13, 14, 15, 16, 17],
    tue: [9, 10, 11, 12, 13, 14, 15, 16, 17],
    wed: [9, 10, 11, 12, 13, 14, 15, 16, 17],
    thu: [9, 10, 11, 12, 13, 14, 15, 16, 17],
    fri: [9, 10, 11, 12, 13, 14, 15, 16, 17],
    sat: [],
    sun: [],
  }

  it('gives full overlap when the candidate availability covers the shift', () => {
    expect(timezoneOverlapPercent('UTC', '09:00', '18:00', 'UTC', availability)).toBe(100)
  })

  it('handles shifts that cross midnight', () => {
    // 22:00-06:00 UTC = 8 hours; availability 09:00-18:00 does not overlap.
    expect(timezoneOverlapPercent('UTC', '22:00', '06:00', 'UTC', availability)).toBe(0)
    const night = {
      mon: [22, 23, 0, 1, 2, 3, 4, 5], tue: [22, 23, 0, 1, 2, 3, 4, 5],
      wed: [22, 23, 0, 1, 2, 3, 4, 5], thu: [22, 23, 0, 1, 2, 3, 4, 5],
      fri: [22, 23, 0, 1, 2, 3, 4, 5], sat: [], sun: [],
    }
    expect(timezoneOverlapPercent('UTC', '22:00', '06:00', 'UTC', night)).toBe(100)
  })

  it('accounts for DST differences between seasons', () => {
    // London observes DST, Phoenix does not: the offset difference is 7h in winter, 8h in summer.
    const winter = timezoneOffsetMinutes('Europe/London', new Date('2026-01-15T12:00:00Z'))
    const summer = timezoneOffsetMinutes('Europe/London', new Date('2026-07-15T12:00:00Z'))
    expect(winter).toBe(0)
    expect(summer).toBe(60)

    // A 09:00-17:00 Phoenix shift arrives at 16:00-00:00 in London in winter and 17:00-01:00 in
    // summer, so evening availability overlaps differently across the year.
    const evening = {
      mon: [16, 17, 18], tue: [16, 17, 18], wed: [16, 17, 18],
      thu: [16, 17, 18], fri: [16, 17, 18], sat: [16, 17, 18], sun: [16, 17, 18],
    }
    const overlap = timezoneOverlapPercent('America/Phoenix', '09:00', '17:00', 'Europe/London', evening)
    expect(overlap).toBeGreaterThan(0)
    expect(overlap).toBeLessThanOrEqual(100)
  })

  it('computes shift length for normal and midnight-crossing shifts', () => {
    expect(shiftDurationHours('09:00', '18:00')).toBe(9)
    expect(shiftDurationHours('22:00', '06:00')).toBe(8)
    expect(shiftDurationHours('09:00', '09:00')).toBeNull()
  })
})

describe('compatibility score', () => {
  const job = {
    requiredLanguages: [
      { code: 'en', minProficiency: 'C1' as const },
      { code: 'es', minProficiency: 'B2' as const },
    ],
    tools: ['Zendesk', 'Slack'],
    requirements: ['Resolve customer questions', 'Document interactions in Zendesk'],
    timezone: 'UTC',
    shiftStart: '09:00',
    shiftEnd: '18:00',
  }

  it('scores a strong candidate highly and returns a breakdown', () => {
    const result = compatibilityScore(
      {
        languages: [
          { code: 'en-US', proficiency: 'C2' },
          { code: 'es', proficiency: 'B2' },
        ],
        tools: ['Zendesk', 'Slack'],
        skills: ['customer support'],
        timezone: 'UTC',
        availability: {
          mon: [9, 10, 11, 12, 13, 14, 15, 16, 17],
          tue: [9, 10, 11, 12, 13, 14, 15, 16, 17],
          wed: [9, 10, 11, 12, 13, 14, 15, 16, 17],
          thu: [9, 10, 11, 12, 13, 14, 15, 16, 17],
          fri: [9, 10, 11, 12, 13, 14, 15, 16, 17],
          sat: [],
          sun: [],
        },
      },
      job,
    )
    expect(result.total).toBeGreaterThanOrEqual(90)
    expect(result.label).toBe('Excellent match')
    expect(result.details.matchedTools).toEqual(['Zendesk', 'Slack'])
    expect(result.matchedRequirements).toBeLessThanOrEqual(result.totalRequirements)
  })

  it('gives partial language credit for a lower CEFR level', () => {
    const result = compatibilityScore(
      { languages: [{ code: 'en', proficiency: 'B2' }, { code: 'es', proficiency: 'A2' }], timezone: 'UTC' },
      job,
    )
    expect(result.language).toBeGreaterThan(0)
    expect(result.language).toBeLessThan(40)
    expect(result.details.languages[0]).toMatchObject({ met: false, candidate: 'B2' })
  })

  it('scores a minimally matching candidate low', () => {
    const result = compatibilityScore({ languages: [], tools: [], timezone: 'Pacific/Auckland' }, job)
    expect(result.total).toBeLessThan(40)
    expect(result.details.matchedTools).toEqual([])
  })

  it('reads the job minimum level from minProficiency (the stored job shape)', () => {
    const result = compatibilityScore(
      { languages: [{ code: 'en', proficiency: 'C1' }, { code: 'es', proficiency: 'B2' }], timezone: 'UTC' },
      job,
    )
    expect(result.language).toBe(40)
    expect(result.details.languages).toEqual([
      { code: 'en', required: 'C1', candidate: 'C1', met: true },
      { code: 'es', required: 'B2', candidate: 'B2', met: true },
    ])
  })

  it('never returns NaN for malformed language entries', () => {
    const result = compatibilityScore(
      { languages: [{ code: 'en', proficiency: 'C1' }], timezone: 'UTC' },
      // A legacy row such as { code, min_proficiency } has no usable level.
      { ...job, requiredLanguages: [{ code: 'en' } as never, { code: 'es', minProficiency: 'B2' }] },
    )
    expect(Number.isFinite(result.total)).toBe(true)
    expect(Number.isInteger(result.total)).toBe(true)
  })

  it('caps every part at its weight', () => {
    const result = compatibilityScore(
      {
        languages: [{ code: 'en', proficiency: 'native' }, { code: 'es', proficiency: 'native' }],
        tools: ['Zendesk', 'Slack'],
        timezone: 'UTC',
      },
      job,
    )
    expect(result.language).toBeLessThanOrEqual(40)
    expect(result.skills).toBeLessThanOrEqual(35)
    expect(result.timezone).toBeLessThanOrEqual(25)
    expect(result.total).toBeLessThanOrEqual(100)
  })
})
