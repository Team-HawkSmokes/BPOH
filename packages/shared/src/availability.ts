import { z } from 'zod'

/** Days of the week in display order (Monday first). */
export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type WeekDay = (typeof WEEK_DAYS)[number]

export const WEEK_DAY_LABELS: Record<WeekDay, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

const hourList = z
  .array(z.number().int().min(0).max(23))
  .max(24)
  .refine((hours) => new Set(hours).size === hours.length, { message: 'Hours must be unique' })

/**
 * Weekly availability in the candidate's own timezone, at hourly granularity.
 * Each day lists the starting hours (0-23) of the one-hour slots the candidate can work.
 */
export const weeklyAvailabilitySchema = z.object({
  mon: hourList,
  tue: hourList,
  wed: hourList,
  thu: hourList,
  fri: hourList,
  sat: hourList,
  sun: hourList,
})
export type WeeklyAvailability = z.infer<typeof weeklyAvailabilitySchema>

export function emptyAvailability(): WeeklyAvailability {
  return { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
}

/** Returns a new availability with one hour toggled; hours stay sorted. */
export function toggleAvailabilityHour(value: WeeklyAvailability, day: WeekDay, hour: number): WeeklyAvailability {
  const current = value[day]
  const next = current.includes(hour) ? current.filter((h) => h !== hour) : [...current, hour].sort((a, b) => a - b)
  return { ...value, [day]: next }
}

export function totalAvailableHours(value: WeeklyAvailability): number {
  return WEEK_DAYS.reduce((sum, day) => sum + value[day].length, 0)
}
