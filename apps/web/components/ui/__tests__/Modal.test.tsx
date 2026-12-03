import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Button } from '../Button'
import { Modal } from '../Modal'

function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Customer Support Specialist"
        eyebrow="Applying to"
        actions={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button>Continue</Button>
          </>
        }
      >
        <label>
          Note <input />
        </label>
      </Modal>
    </>
  )
}

describe('Modal', () => {
  it('is an aria-modal dialog labelled by its title and focuses inside on open', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))

    const dialog = screen.getByRole('dialog', { name: 'Customer Support Specialist' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('traps Tab and Shift+Tab inside the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))

    const close = screen.getByRole('button', { name: 'Close dialog' })
    const textbox = screen.getByRole('textbox', { name: 'Note' })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    const cont = screen.getByRole('button', { name: 'Continue' })

    expect(close).toHaveFocus()
    await user.tab()
    expect(textbox).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    await user.tab()
    expect(cont).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus() // wrapped forward
    await user.tab({ shift: true })
    expect(cont).toHaveFocus() // wrapped backward
  })

  it('closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Open dialog' })
    await user.click(trigger)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
  })

  it('closes from the close button and on backdrop click', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    await user.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open dialog' }))
    const backdrop = screen.getByRole('dialog').parentElement!
    await user.pointer({ keys: '[MouseLeft]', target: backdrop })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
