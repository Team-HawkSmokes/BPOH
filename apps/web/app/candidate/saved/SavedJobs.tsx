'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bell, Heart, Plus, Trash2 } from 'lucide-react'
import type { JobSummary } from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { JobCard } from '@/components/ui/JobCard'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { toJobCard } from '@/lib/job-view'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type SavedSearch = {
  id: string
  name: string
  filters: Record<string, unknown>
  alertFrequency: 'instant' | 'daily' | 'weekly' | 'off'
  lastSentAt: string | null
  createdAt: string
}

export function SavedJobs() {
  const jobs = useApi<{ jobs: Array<JobSummary & { compatibility?: number }> }>('saved-jobs')
  const searches = useApi<{ searches: SavedSearch[] }>('saved-searches')
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [frequency, setFrequency] = useState<SavedSearch['alertFrequency']>('daily')

  async function remove(jobId: string) {
    setRemoving(jobId)
    setError(null)
    try {
      await api(`saved-jobs/${jobId}`, { method: 'DELETE' })
      jobs.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setRemoving(null)
    }
  }

  async function updateSearch(search: SavedSearch, alertFrequency: SavedSearch['alertFrequency']) {
    try {
      await api(`saved-searches/${search.id}`, { method: 'PUT', body: { alertFrequency } })
      searches.reload()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function deleteSearch(id: string) {
    try {
      await api(`saved-searches/${id}`, { method: 'DELETE' })
      searches.reload()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function createSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    try {
      await api('saved-searches', {
        method: 'POST',
        body: { name: name.trim(), filters: {}, alertFrequency: frequency },
      })
      setName('')
      searches.reload()
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return (
    <div className="dash-grid">
      <div className="stack">
        {error ? <Alert tone="error" title="Something went wrong" description={error} iconSize={18} /> : null}
        {jobs.loading && !jobs.data ? (
          <>
            <SkeletonCard label="Loading saved jobs" />
            <SkeletonCard label="Loading saved jobs" />
          </>
        ) : jobs.error ? (
          <ErrorState
            title="We could not load saved jobs"
            description={jobs.error}
            action={
              <Button size="small" variant="secondary" onClick={jobs.reload}>
                Try again
              </Button>
            }
          />
        ) : (jobs.data?.jobs.length ?? 0) === 0 ? (
          <EmptyState
            icon={Heart}
            title="No saved jobs yet"
            description="Save a role from search or its detail page to keep it here while you decide."
            action={
              <Button href="/jobs" size="small">
                Browse verified jobs
              </Button>
            }
          />
        ) : (
          <div className="job-grid">
            {jobs.data!.jobs.map((job) => (
              <div key={job.id} className="stack" style={{ gap: 8 }}>
                <JobCard job={toJobCard(job)} saved onToggleSave={() => remove(job.id)} />
                <Button
                  variant="ghost"
                  size="small"
                  disabled={removing === job.id}
                  onClick={() => remove(job.id)}
                  aria-label={`Remove ${job.title} from saved jobs`}
                >
                  <Trash2 size={14} aria-hidden="true" /> {removing === job.id ? 'Removing...' : 'Remove'}
                </Button>
              </div>
            ))}
          </div>
        )}

        <section className="panel">
          <div className="panel-head">
            <h2>Saved searches</h2>
            <span className="small-text">Alerts run daily or weekly in the background.</span>
          </div>
          <div className="panel-pad stack">
            {searches.data?.searches.length ? (
              searches.data.searches.map((search) => (
                <div key={search.id} className="dash-item">
                  <div>
                    <b>{search.name}</b>
                    <small>
                      Created {formatDate(search.createdAt)}
                      {search.lastSentAt ? ` · last alert ${formatDate(search.lastSentAt)}` : ' · no alerts sent yet'}
                    </small>
                  </div>
                  <Select
                    label="Alert frequency"
                    value={search.alertFrequency}
                    options={[
                      { value: 'instant', label: 'Instant' },
                      { value: 'daily', label: 'Daily' },
                      { value: 'weekly', label: 'Weekly' },
                      { value: 'off', label: 'Off' },
                    ]}
                    onChange={(e) => updateSearch(search, e.target.value as SavedSearch['alertFrequency'])}
                  />
                  <Button variant="ghost" size="small" onClick={() => deleteSearch(search.id)} aria-label={`Delete ${search.name}`}>
                    <Trash2 size={14} aria-hidden="true" />
                  </Button>
                </div>
              ))
            ) : (
              <p className="small-text">No saved searches yet. Save one below to get alerts for new matches.</p>
            )}
            <form className="inline-form" onSubmit={createSearch}>
              <Field
                label="Search name"
                value={name}
                maxLength={80}
                placeholder="Night shift Spanish support"
                onChange={(e) => setName(e.target.value)}
              />
              <Select
                label="Frequency"
                value={frequency}
                options={[
                  { value: 'instant', label: 'Instant' },
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'off', label: 'Off' },
                ]}
                onChange={(e) => setFrequency(e.target.value as SavedSearch['alertFrequency'])}
              />
              <Button type="submit" size="small" variant="secondary">
                <Plus size={15} aria-hidden="true" /> Save search
              </Button>
            </form>
            <p className="small-text">
              <Bell size={13} aria-hidden="true" style={{ verticalAlign: -2 }} /> Manage channels in{' '}
              <Link href="/candidate/settings">notification settings</Link>.
            </p>
          </div>
        </section>
      </div>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>Keep your shortlist warm</h2>
          </div>
          <div className="panel-pad stack">
            <p className="small-text">
              Saved jobs are private. We never tell an employer that you saved their role, and saving does not start an
              application.
            </p>
            <Button href="/jobs" size="small" variant="secondary">
              Find more roles
            </Button>
          </div>
        </section>
      </aside>
    </div>
  )
}
