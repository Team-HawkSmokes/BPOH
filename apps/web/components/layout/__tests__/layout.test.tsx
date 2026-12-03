import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { navigation } from '../../../test/setup'
import { Header } from '../Header'
import { TrustStrip } from '../TrustStrip'
import { WorkspaceLayout } from '../WorkspaceLayout'

describe('Header', () => {
  it('toggles the mobile menu with aria-expanded and a changing label', async () => {
    const user = userEvent.setup()
    render(<Header />)
    const button = screen.getByRole('button', { name: 'Open menu' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls', 'main-nav')

    await user.click(button)
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toHaveClass('open')

    await user.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('marks the active route with aria-current', () => {
    navigation.pathname = '/jobs/some-job'
    render(<Header />)
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(within(nav).getByRole('link', { name: 'Find jobs' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Companies' })).not.toHaveAttribute('aria-current')
  })
})

describe('TrustStrip', () => {
  it('only shows the 24h report claim when it is verified', () => {
    const { rerender } = render(<TrustStrip />)
    expect(screen.queryByText(/Reports reviewed within 24h/)).not.toBeInTheDocument()
    rerender(<TrustStrip reportSlaVerified />)
    expect(screen.getByText(/Reports reviewed within 24h/)).toBeInTheDocument()
  })
})

describe('WorkspaceLayout', () => {
  it('renders the candidate side nav and mobile tabs with aria-current and badges', () => {
    navigation.pathname = '/candidate/applications/123'
    render(
      <WorkspaceLayout role="candidate" user={{ name: 'Alex Morgan' }} badges={{ messages: 3 }} title="Applications">
        content
      </WorkspaceLayout>,
    )
    const side = screen.getByRole('navigation', { name: 'Workspace' })
    expect(within(side).getByRole('link', { name: 'Applications' })).toHaveAttribute('aria-current', 'page')
    expect(within(side).getByRole('link', { name: /Messages/ })).toHaveTextContent('3 unread')
    const tabs = screen.getByRole('navigation', { name: 'Workspace tabs' })
    expect(within(tabs).getAllByRole('link').map((l) => l.textContent)).toEqual([
      'Home',
      'Jobs',
      'Applications',
      'Messages (3 unread)',
      'Profile',
    ])
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/candidate/notifications')
    expect(screen.queryByRole('button', { name: 'Open navigation menu' })).not.toBeInTheDocument()
  })

  it('gives admin an ink nav, no tabs or bell, and a drawer menu that closes on Escape', async () => {
    const user = userEvent.setup()
    render(
      <WorkspaceLayout role="admin" user={{ name: 'Maya Chen', subtitle: 'Trust & Safety Admin' }} title="Company verifications">
        content
      </WorkspaceLayout>,
    )
    expect(screen.getByRole('complementary', { name: 'admin workspace' })).toHaveClass('admin-nav')
    expect(screen.queryByRole('navigation', { name: 'Workspace tabs' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Notifications' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    const drawer = screen.getByRole('dialog', { name: 'Admin navigation' })
    expect(within(drawer).getByRole('link', { name: 'Audit log' })).toHaveAttribute('href', '/admin/audit-log')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
