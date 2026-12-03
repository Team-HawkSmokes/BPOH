'use client'

import { useId } from 'react'

type ToggleProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

/** On/off switch (UI kit "Email job alerts"). Uses role="switch" with aria-checked. */
export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  const id = useId()
  return (
    <div className="toggle-row">
      <button
        type="button"
        role="switch"
        className="toggle"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={description ? `${id}-desc` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
      <span>
        <b id={`${id}-label`}>{label}</b>
        {description ? <small id={`${id}-desc`}>{description}</small> : null}
      </span>
    </div>
  )
}
