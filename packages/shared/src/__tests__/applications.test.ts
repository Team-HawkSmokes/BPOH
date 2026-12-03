import { describe, expect, it } from 'vitest'
import { applicationStatusSchema, type ApplicationStatus } from '../enums'
import {
  allowedTransitions,
  canTransition,
  checkTransition,
  EMPLOYER_TRANSITIONS,
  isTerminal,
} from '../applications'

const ALL = applicationStatusSchema.options

describe('application state machine matrix', () => {
  it('matches the documented employer matrix for every from/to pair', () => {
    const expected: Record<ApplicationStatus, ApplicationStatus[]> = {
      applied: ['under_review', 'rejected'],
      under_review: ['assessment', 'rejected'],
      assessment: ['interview', 'rejected'],
      interview: ['offer', 'rejected'],
      offer: ['hired', 'rejected'],
      hired: [],
      rejected: [],
      withdrawn: [],
    }
    for (const from of ALL) {
      for (const to of ALL) {
        const shouldAllow = expected[from].includes(to)
        expect(canTransition(from, to, 'employer'), `${from} -> ${to}`).toBe(shouldAllow)
        expect(canTransition(from, to, 'admin'), `${from} -> ${to}`).toBe(shouldAllow)
      }
    }
  })

  it('allows a candidate to withdraw only from non-terminal states', () => {
    for (const from of ALL) {
      for (const to of ALL) {
        const expected = to === 'withdrawn' && !isTerminal(from)
        expect(canTransition(from, to, 'candidate'), `${from} -> ${to}`).toBe(expected)
      }
    }
  })

  it('allows exactly one forward path applied -> hired', () => {
    let status: ApplicationStatus = 'applied'
    const path: ApplicationStatus[] = ['under_review', 'assessment', 'interview', 'offer', 'hired']
    for (const next of path) {
      expect(checkTransition(status, next, 'employer')).toEqual({ ok: true })
      status = next
    }
    expect(status).toBe('hired')
  })

  it('rejects skipping stages and changing terminal applications', () => {
    expect(checkTransition('applied', 'interview', 'employer')).toMatchObject({ ok: false, code: 'invalid_transition' })
    expect(checkTransition('hired', 'rejected', 'employer')).toMatchObject({ ok: false, code: 'terminal' })
    expect(checkTransition('withdrawn', 'under_review', 'employer')).toMatchObject({ ok: false, code: 'terminal' })
    expect(checkTransition('applied', 'applied', 'employer')).toMatchObject({ ok: false, code: 'same_status' })
  })

  it('counts the full matrix explicitly (8 x 8 = 64 pairs)', () => {
    let employerAllowed = 0
    let candidateAllowed = 0
    for (const from of ALL) {
      for (const to of ALL) {
        if (canTransition(from, to, 'employer')) employerAllowed += 1
        if (canTransition(from, to, 'candidate')) candidateAllowed += 1
      }
    }
    // 5 forward edges + 5 rejection edges (every non-terminal can be rejected).
    expect(employerAllowed).toBe(10)
    // 5 non-terminal states can be withdrawn.
    expect(candidateAllowed).toBe(5)
    expect(EMPLOYER_TRANSITIONS.applied).toEqual(['under_review', 'rejected'])
    expect(allowedTransitions('offer', 'candidate')).toEqual(['withdrawn'])
  })
})
