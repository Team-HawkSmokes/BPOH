import { describe, expect, it } from 'vitest'
import {
  applicationStatusLabels,
  applicationStatusSchema,
  emptyAvailability,
  errorResponseSchema,
  processTypeLabels,
  processTypeSchema,
  toggleAvailabilityHour,
  totalAvailableHours,
  weeklyAvailabilitySchema,
  workModeLabels,
  workModeSchema,
} from '../index'

describe('labels', () => {
  it('cover every enum value', () => {
    expect(Object.keys(applicationStatusLabels).sort()).toEqual([...applicationStatusSchema.options].sort())
    expect(Object.keys(processTypeLabels).sort()).toEqual([...processTypeSchema.options].sort())
    expect(Object.keys(workModeLabels).sort()).toEqual([...workModeSchema.options].sort())
  })
})

describe('weekly availability', () => {
  it('toggles hours on and off and keeps them sorted', () => {
    let value = emptyAvailability()
    value = toggleAvailabilityHour(value, 'mon', 14)
    value = toggleAvailabilityHour(value, 'mon', 9)
    expect(value.mon).toEqual([9, 14])
    value = toggleAvailabilityHour(value, 'mon', 14)
    expect(value.mon).toEqual([9])
    expect(totalAvailableHours(value)).toBe(1)
  })

  it('rejects out-of-range and duplicate hours', () => {
    expect(weeklyAvailabilitySchema.safeParse({ ...emptyAvailability(), tue: [24] }).success).toBe(false)
    expect(weeklyAvailabilitySchema.safeParse({ ...emptyAvailability(), tue: [3, 3] }).success).toBe(false)
    expect(weeklyAvailabilitySchema.safeParse({ ...emptyAvailability(), tue: [0, 23] }).success).toBe(true)
  })
})

describe('error response schema', () => {
  it('accepts the documented error shape', () => {
    const body = { error: { code: 'validation_error', message: 'Invalid input', fields: { email: ['Required'] } } }
    expect(errorResponseSchema.parse(body)).toEqual(body)
  })
})
