'use client'

import { useRef, useState, type KeyboardEvent } from 'react'
import {
  WEEK_DAYS,
  WEEK_DAY_LABELS,
  toggleAvailabilityHour,
  totalAvailableHours,
  type WeekDay,
  type WeeklyAvailability,
} from '@remotebpo/shared'

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const pad = (h: number) => String(h).padStart(2, '0')
const slotLabel = (day: WeekDay, hour: number) => `${WEEK_DAY_LABELS[day]} ${pad(hour)}:00 to ${pad((hour + 1) % 24)}:00`

type Props = {
  value: WeeklyAvailability
  onChange: (next: WeeklyAvailability) => void
  /** IANA timezone shown in the caption, e.g. "Asia/Manila". */
  timezone: string
  label?: string
}

/**
 * 7 x 24 hourly availability grid. One tab stop (roving focus): arrows move, Home/End jump within a day,
 * Space/Enter toggles the focused hour. Scrolls horizontally inside its own container on small screens.
 */
export function WeeklyAvailabilityGrid({ value, onChange, timezone, label = 'Weekly availability' }: Props) {
  const [focus, setFocus] = useState<{ d: number; h: number }>({ d: 0, h: 9 })
  const cells = useRef<Map<string, HTMLButtonElement>>(new Map())

  function move(d: number, h: number) {
    const next = { d: Math.min(Math.max(d, 0), 6), h: Math.min(Math.max(h, 0), 23) }
    setFocus(next)
    cells.current.get(`${next.d}-${next.h}`)?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, d: number, h: number) {
    const keys: Record<string, () => void> = {
      ArrowRight: () => move(d, h + 1),
      ArrowLeft: () => move(d, h - 1),
      ArrowDown: () => move(d + 1, h),
      ArrowUp: () => move(d - 1, h),
      Home: () => move(d, 0),
      End: () => move(d, 23),
    }
    const action = keys[event.key]
    if (action) {
      event.preventDefault()
      action()
    }
  }

  const total = totalAvailableHours(value)

  return (
    <div>
      <div className="availability" role="region" aria-label={`${label} grid`}>
        <table role="grid" aria-label={`${label} (${timezone})`}>
          <thead>
            <tr>
              <td aria-hidden="true" />
              {HOURS.map((h) => (
                <th key={h} scope="col">
                  {h % 3 === 0 ? (
                    <>
                      <span aria-hidden="true">{pad(h)}</span>
                      <span className="sr-only">{pad(h)}:00</span>
                    </>
                  ) : (
                    <span className="sr-only">{pad(h)}:00</span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEK_DAYS.map((day, d) => (
              <tr key={day}>
                <th scope="row">{WEEK_DAY_LABELS[day].slice(0, 3)}</th>
                {HOURS.map((h) => {
                  const on = value[day].includes(h)
                  return (
                    <td key={h} role="gridcell">
                      <button
                        type="button"
                        ref={(el) => {
                          if (el) cells.current.set(`${d}-${h}`, el)
                          else cells.current.delete(`${d}-${h}`)
                        }}
                        aria-pressed={on}
                        aria-label={slotLabel(day, h)}
                        tabIndex={focus.d === d && focus.h === h ? 0 : -1}
                        onFocus={() => setFocus({ d, h })}
                        onClick={() => onChange(toggleAvailabilityHour(value, day, h))}
                        onKeyDown={(e) => onKeyDown(e, d, h)}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="availability-summary" aria-live="polite">
        {total} {total === 1 ? 'hour' : 'hours'} per week selected · times in {timezone}
      </p>
    </div>
  )
}
