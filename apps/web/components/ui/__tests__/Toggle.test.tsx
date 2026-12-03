import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Toggle } from '../Toggle'

function Harness({ onChange }: { onChange: (v: boolean) => void }) {
  const [on, setOn] = useState(true)
  return (
    <Toggle
      checked={on}
      onChange={(v) => {
        setOn(v)
        onChange(v)
      }}
      label="Email job alerts"
      description="Recommended matches once a day"
    />
  )
}

describe('Toggle', () => {
  it('is a labelled switch that flips aria-checked on click', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)

    const toggle = screen.getByRole('switch', { name: 'Email job alerts' })
    expect(toggle).toHaveAccessibleDescription('Recommended matches once a day')
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('toggles with Space and Enter from the keyboard', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    await user.tab()
    const toggle = screen.getByRole('switch')
    expect(toggle).toHaveFocus()

    await user.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('does nothing when disabled', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Toggle checked={false} onChange={onChange} label="Alerts" disabled />)
    await user.click(screen.getByRole('switch'))
    expect(onChange).not.toHaveBeenCalled()
  })
})
