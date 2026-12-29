import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ProfileEditor } from '../../app/candidate/profile/ProfileEditor'

const mocks = vi.hoisted(() => ({ api: vi.fn() }))
vi.mock('../api', () => ({ api: mocks.api, messageOf: (error: Error) => error.message, uploadFile: vi.fn() }))
vi.mock('../use-api', () => ({ useApi: () => ({ data: profile, loading: false, error: null, reload: vi.fn() }) }))
const profile = {
  fullName: 'Synthetic Candidate', email: 'candidate@example.test', headline: 'Support specialist',
  languages: [], skills: [], tools: [], processExperience: [], education: [],
  workspace: {}, availability: {}, openToWork: true,
}
beforeEach(() => mocks.api.mockReset().mockResolvedValue({}))

describe('candidate profile saving', () => {
  it('serializes edits and keeps the latest value when an earlier save is slow', async () => {
    let complete!: () => void
    mocks.api.mockImplementationOnce(() => new Promise<void>((resolve) => { complete = resolve }))
    render(<ProfileEditor />)
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'First edit' } })
    fireEvent.click(screen.getByRole('button', { name: '2 Languages' }))
    await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: '1 Basics' }))
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Latest edit' } })
    fireEvent.click(screen.getByRole('button', { name: '2 Languages' }))
    expect(mocks.api).toHaveBeenCalledTimes(1)
    await act(async () => complete())
    await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(2))
    expect(mocks.api.mock.calls[1]).toEqual(['candidate/profile', { method: 'PATCH', body: { headline: 'Latest edit' } }])
    await screen.findByText('All changes saved')
  })
  it('sends workspace edits to PUT workspace and exposes only one section selector', async () => {
    render(<ProfileEditor />)
    expect(screen.queryByRole('progressbar', { name: 'Profile progress' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '6 Workspace' }))
    fireEvent.change(screen.getByLabelText('Download speed (Mbps)'), { target: { value: '80' } })
    fireEvent.click(screen.getByRole('button', { name: '7 Availability' }))
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith('candidate/workspace', {
      method: 'PUT', body: { workspace: expect.objectContaining({ internetMbps: 80 }) },
    }))
    expect(mocks.api).not.toHaveBeenCalledWith('candidate/profile', expect.anything())
    await screen.findByText('All changes saved')
  })
  it('retains failed edits for an explicit retry', async () => {
    mocks.api.mockRejectedValueOnce(new Error('Connection interrupted'))
    render(<ProfileEditor />)
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Retained edit' } })
    fireEvent.click(screen.getByRole('button', { name: '2 Languages' }))
    await screen.findByText('Connection interrupted')
    fireEvent.click(screen.getByRole('button', { name: 'Retry save' }))
    await screen.findByText('All changes saved')
    expect(mocks.api).toHaveBeenLastCalledWith('candidate/profile', { method: 'PATCH', body: { headline: 'Retained edit' } })
  })
})
