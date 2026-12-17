import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { MfaForm } from '../../app/mfa/MfaForm'

const mocks = vi.hoisted(() => ({ api: vi.fn(), router: { replace: vi.fn(), refresh: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }))
vi.mock('../api', async (original) => ({ ...await original<typeof import('../api')>(), api: mocks.api }))
beforeEach(() => { mocks.api.mockReset(); mocks.router.replace.mockReset() })

describe('MFA session check', () => {
  it('shows a retry for temporary errors without redirecting to login or submitting MFA', async () => {
    mocks.api.mockRejectedValueOnce(new ApiError(503, 'service_unavailable', 'Please try again.'))
      .mockResolvedValueOnce({ homePath: '/employer/dashboard', mfa: { enrolled: true, level: 'aal1' } })
    render(<MfaForm />)
    await screen.findByText('Could not check your session')
    expect(mocks.router.replace).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('button', { name: 'Verify and continue' })
    expect(mocks.api.mock.calls.every(([path]) => path === 'auth/me')).toBe(true)
  })
  it('redirects invalid credentials to login while preserving the MFA destination', async () => {
    mocks.api.mockRejectedValue(new ApiError(401, 'invalid_token', 'Please sign in.'))
    render(<MfaForm />)
    await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith('/login?next=%2Fmfa'))
  })
})
