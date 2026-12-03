'use client'

import { useId } from 'react'
import { Star } from 'lucide-react'

/** Read-only rating (export: .rating). */
export function RatingStars({ value, count, showStars = 1 }: { value: number; count?: number; showStars?: 1 | 5 }) {
  const rounded = Math.round(value * 10) / 10
  const label = `${rounded.toFixed(1)} out of 5${count !== undefined ? ` from ${count} reviews` : ''}`
  return (
    <span className="rating" role="img" aria-label={label}>
      {showStars === 5 ? (
        [1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            size={15}
            aria-hidden="true"
            className={n <= Math.round(value) ? undefined : 'star-off'}
            fill="currentColor"
          />
        ))
      ) : (
        <Star size={15} aria-hidden="true" fill="currentColor" />
      )}
      <span aria-hidden="true">
        <b>{rounded.toFixed(1)}</b>
        {count !== undefined ? ` from ${count} reviews` : null}
      </span>
    </span>
  )
}

type RatingInputProps = {
  label: string
  value: number | null
  onChange: (value: number) => void
  name?: string
  error?: string
}

/** 1-5 star input built from a native radio group (keyboard arrows work out of the box). */
export function RatingInput({ label, value, onChange, name, error }: RatingInputProps) {
  const autoName = useId()
  const groupName = name ?? autoName
  return (
    <fieldset className="rating-input" aria-describedby={error ? `${groupName}-error` : undefined}>
      <legend>{label}</legend>
      <div className="stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={value !== null && n <= value ? 'on' : undefined}>
            <input
              type="radio"
              name={groupName}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n} star${n > 1 ? 's' : ''}`}
            />
            <Star size={24} fill="currentColor" aria-hidden="true" />
          </label>
        ))}
      </div>
      {error ? (
        <small id={`${groupName}-error`} className="field-error">
          {error}
        </small>
      ) : null}
    </fieldset>
  )
}
