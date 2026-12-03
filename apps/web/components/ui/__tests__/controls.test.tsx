import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { emptyAvailability, type WeeklyAvailability } from '@remotebpo/shared'
import { Field, Select } from '../Field'
import { FileUpload, validateFile } from '../FileUpload'
import { JobCard, type JobCardData } from '../JobCard'
import { Pagination, pageWindow } from '../Pagination'
import { RatingInput, RatingStars } from '../RatingStars'
import { StatusChip } from '../StatusChip'
import { TabPanel, Tabs } from '../Tabs'
import { ToastProvider, useToast } from '../Toast'
import { WeeklyAvailabilityGrid } from '../WeeklyAvailabilityGrid'

const JOB: JobCardData = {
  id: 'job-1',
  href: '/jobs/customer-support-specialist',
  title: 'Customer Support Specialist',
  company: { name: 'Cloudstaff Pro', verified: true },
  processLabel: 'Customer Service',
  modeLabel: 'Voice',
  language: 'English C1',
  shift: 'US hours · GMT-5',
  salary: '$900–$1,200 / month',
  tools: ['Zendesk', 'Slack'],
  postedLabel: '2h ago',
  match: 94,
}

describe('Tabs', () => {
  function Harness() {
    const [tab, setTab] = useState('pending')
    return (
      <>
        <Tabs
          idBase="t"
          label="Verification status"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'pending', label: 'Pending', count: 18 },
            { id: 'review', label: 'Under review', count: 7 },
            { id: 'resolved', label: 'Resolved' },
          ]}
        />
        <TabPanel idBase="t" id={tab}>
          Panel {tab}
        </TabPanel>
      </>
    )
  }

  it('moves selection with arrow keys, Home and End (roving tabindex)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const [pending, review, resolved] = screen.getAllByRole('tab')
    expect(pending).toHaveAttribute('aria-selected', 'true')
    expect(review).toHaveAttribute('tabindex', '-1')

    await user.tab()
    expect(pending).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(review).toHaveFocus()
    expect(review).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel review')
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName(/Under review/)

    await user.keyboard('{End}')
    expect(resolved).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(pending).toHaveFocus() // wraps
    await user.keyboard('{ArrowLeft}')
    expect(resolved).toHaveAttribute('aria-selected', 'true')
  })
})

describe('JobCard', () => {
  it('toggles save with aria-pressed and a changing label', async () => {
    const user = userEvent.setup()
    function Harness() {
      const [saved, setSaved] = useState(false)
      return <JobCard job={JOB} saved={saved} onToggleSave={(_, next) => setSaved(next)} />
    }
    render(<Harness />)
    const save = screen.getByRole('button', { name: 'Save Customer Support Specialist' })
    expect(save).toHaveAttribute('aria-pressed', 'false')
    await user.click(save)
    const unsave = screen.getByRole('button', { name: 'Remove Customer Support Specialist from saved jobs' })
    expect(unsave).toHaveAttribute('aria-pressed', 'true')
  })

  it('links to the job and shows the match meter only when a match is given', () => {
    const { rerender } = render(<JobCard job={JOB} />)
    expect(screen.getByRole('link', { name: 'Customer Support Specialist' })).toHaveAttribute('href', JOB.href)
    expect(screen.getByRole('meter', { name: 'Profile match' })).toHaveAttribute('aria-valuenow', '94')
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument()

    rerender(<JobCard job={{ ...JOB, match: undefined }} />)
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
    expect(screen.queryByText(/Usually responds/)).not.toBeInTheDocument()
  })
})

describe('Pagination', () => {
  it('builds link hrefs, marks the current page and labels prev/next', () => {
    render(<Pagination page={3} totalPages={12} getHref={(p) => `/jobs?page=${p}`} />)
    const nav = screen.getByRole('navigation', { name: 'Pagination' })
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/jobs?page=2')
    expect(within(nav).getByRole('link', { name: 'Next page' })).toHaveAttribute('href', '/jobs?page=4')
    expect(within(nav).getByRole('link', { name: 'Page 12' })).toHaveAttribute('href', '/jobs?page=12')
  })

  it('computes a compact window with gaps and hides for one page', () => {
    expect(pageWindow(1, 12)).toEqual([1, 2, null, 12])
    expect(pageWindow(6, 12)).toEqual([1, null, 5, 6, 7, null, 12])
    const { container } = render(<Pagination page={1} totalPages={1} getHref={() => '/'} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('Toast', () => {
  function Trigger() {
    const toast = useToast()
    return (
      <button type="button" onClick={() => toast.show({ title: 'Changes saved', description: 'Profile updated.' })}>
        Save
      </button>
    )
  }

  it('announces in a polite live region and can be dismissed', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const region = screen.getByRole('region', { name: 'Notifications' })
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toHaveTextContent('Changes saved')
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(region).not.toHaveTextContent('Changes saved')
  })

  it('auto-dismisses after its duration', async () => {
    vi.useFakeTimers()
    try {
      function AutoTrigger() {
        const toast = useToast()
        return (
          <button type="button" onClick={() => toast.show({ title: 'Saved', durationMs: 1000 })}>
            Go
          </button>
        )
      }
      const { act } = await import('@testing-library/react')
      render(
        <ToastProvider>
          <AutoTrigger />
        </ToastProvider>,
      )
      act(() => screen.getByRole('button', { name: 'Go' }).click())
      expect(screen.getByText('Saved')).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(1100))
      expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('FileUpload', () => {
  const pdf = (name: string, size: number) => new File([new Uint8Array(size)], name, { type: 'application/pdf' })

  it('validates extension and size client-side', () => {
    expect(validateFile(pdf('cv.pdf', 1000), ['.pdf'], 5000)).toBeNull()
    expect(validateFile(pdf('cv.exe', 1000), ['.pdf'], 5000)).toMatch(/Unsupported file type/)
    expect(validateFile(pdf('cv.pdf', 6000), ['.pdf'], 5000)).toMatch(/too large/)
    expect(validateFile(pdf('cv.pdf', 0), ['.pdf'], 5000)).toMatch(/empty/)
  })

  it('rejects a bad file with an announced error and accepts a good one', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const onSelect = vi.fn()
    render(<FileUpload label="Resume" accept={['.pdf', '.docx']} maxBytes={5000} onSelect={onSelect} />)
    const input = screen.getByLabelText('Resume')

    await user.upload(input, new File(['x'], 'photo.png', { type: 'image/png' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Unsupported file type. Use PDF, DOCX.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(onSelect).not.toHaveBeenCalled()

    await user.upload(input, pdf('resume.pdf', 1200))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('WeeklyAvailabilityGrid', () => {
  it('toggles hours by click and keyboard with roving focus', async () => {
    const user = userEvent.setup()
    const changes: WeeklyAvailability[] = []
    function Harness() {
      const [value, setValue] = useState(emptyAvailability)
      return (
        <WeeklyAvailabilityGrid
          value={value}
          timezone="Asia/Manila"
          onChange={(v) => {
            setValue(v)
            changes.push(v)
          }}
        />
      )
    }
    render(<Harness />)
    const nine = screen.getByRole('button', { name: 'Monday 09:00 to 10:00' })
    expect(nine).toHaveAttribute('tabindex', '0')

    await user.click(nine)
    expect(nine).toHaveAttribute('aria-pressed', 'true')
    expect(changes.at(-1)?.mon).toEqual([9])

    await user.keyboard('{ArrowRight}')
    const ten = screen.getByRole('button', { name: 'Monday 10:00 to 11:00' })
    expect(ten).toHaveFocus()
    await user.keyboard(' ')
    expect(changes.at(-1)?.mon).toEqual([9, 10])

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('button', { name: 'Tuesday 10:00 to 11:00' })).toHaveFocus()
    expect(screen.getByText(/2 hours per week selected · times in Asia\/Manila/)).toBeInTheDocument()
  })
})

describe('RatingInput / RatingStars', () => {
  it('selects a rating through the radio group', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<RatingInput label="Training" value={null} onChange={onChange} />)
    expect(screen.getByRole('group', { name: 'Training' })).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: '4 stars' }))
    expect(onChange).toHaveBeenCalledWith(4)
  })

  it('describes read-only ratings for screen readers', () => {
    render(<RatingStars value={4.86} count={128} />)
    expect(screen.getByRole('img', { name: '4.9 out of 5 from 128 reviews' })).toBeInTheDocument()
  })
})

describe('Field / Select / StatusChip', () => {
  it('links errors to the input and marks it invalid', () => {
    render(<Field label="Password" error="Use at least 10 characters." hint="ignored when error" />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Use at least 10 characters.')
  })

  it('labels the select and describes it with its hint', () => {
    render(<Select label="Process type" hint="Pick one" options={[{ value: 'voice', label: 'Voice' }]} />)
    expect(screen.getByRole('combobox', { name: 'Process type' })).toHaveAccessibleDescription('Pick one')
  })

  it('pairs every status label with an icon', () => {
    const { container } = render(<StatusChip status="interview" />)
    expect(screen.getByText('Interview')).toBeInTheDocument()
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
