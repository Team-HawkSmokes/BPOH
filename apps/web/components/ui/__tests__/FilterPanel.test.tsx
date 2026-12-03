import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  FilterPanel,
  MobileFilterPanel,
  type FilterGroup,
  type FilterSelection,
  type SalaryRange,
} from '../FilterPanel'

const GROUPS: FilterGroup[] = [
  {
    id: 'process',
    label: 'Process type',
    options: [
      { value: 'customer_service', label: 'Customer service', count: 86 },
      { value: 'tech_support', label: 'Technical support', count: 42 },
    ],
  },
  { id: 'mode', label: 'Work style', options: [{ value: 'voice', label: 'Voice', count: 88 }] },
]

function Harness({ mobile = false, onChangeSpy }: { mobile?: boolean; onChangeSpy?: (v: FilterSelection) => void }) {
  const [value, setValue] = useState<FilterSelection>({ process: ['customer_service'] })
  const [salary, setSalary] = useState<SalaryRange>({ min: '', max: '' })
  const [open, setOpen] = useState(false)
  const props = {
    groups: GROUPS,
    value,
    onChange: (v: FilterSelection) => {
      setValue(v)
      onChangeSpy?.(v)
    },
    salary,
    onSalaryChange: setSalary,
    onClear: () => {
      setValue({})
      setSalary({ min: '', max: '' })
    },
  }
  if (!mobile) return <FilterPanel {...props} />
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Filters
      </button>
      <MobileFilterPanel {...props} open={open} onClose={() => setOpen(false)} resultCount={146} />
    </>
  )
}

describe('FilterPanel (desktop)', () => {
  it('reports checked options through onChange', async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness onChangeSpy={spy} />)

    expect(screen.getByRole('checkbox', { name: /Customer service/ })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: /Technical support/ }))
    expect(spy).toHaveBeenLastCalledWith({ process: ['customer_service', 'tech_support'] })

    await user.click(screen.getByRole('checkbox', { name: /Customer service/ }))
    expect(spy).toHaveBeenLastCalledWith({ process: ['tech_support'] })
  })

  it('clears every filter and the salary range with "Clear all"', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const min = screen.getByRole('textbox', { name: /Minimum monthly salary/ })
    await user.type(min, '9x00')
    expect(min).toHaveValue('900') // non-digits stripped

    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByRole('checkbox', { name: /Customer service/ })).not.toBeChecked()
    expect(min).toHaveValue('')
  })

  it('collapses and expands a group with aria-expanded', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const toggle = screen.getByRole('button', { name: 'Process type' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox', { name: /Customer service/ })).not.toBeInTheDocument()
  })
})

describe('MobileFilterPanel', () => {
  it('opens as a dialog with "Show N jobs" that closes it', async () => {
    const user = userEvent.setup()
    render(<Harness mobile />)
    await user.click(screen.getByRole('button', { name: 'Filters' }))

    const dialog = screen.getByRole('dialog', { name: 'Filters' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    await user.click(within(dialog).getByRole('button', { name: 'Show 146 jobs' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes on Escape and via the labelled close button', async () => {
    const user = userEvent.setup()
    render(<Harness mobile />)
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: 'Close filters' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('"Clear" resets the selection inside the overlay', async () => {
    const user = userEvent.setup()
    render(<Harness mobile />)
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('checkbox', { name: /Customer service/ })).not.toBeChecked()
  })
})
