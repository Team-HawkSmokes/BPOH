'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePreHydrationValue } from '@/lib/use-pre-hydration-value'
import { useRouter, useSearchParams } from 'next/navigation'
import { Search, SlidersHorizontal } from 'lucide-react'
import {
  experienceLevelLabels,
  processTypeLabels,
  workModeLabels,
  type JobSummary,
  type ProcessType,
  type WorkMode,
} from '@remotebpo/shared'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { FilterPanel, MobileFilterPanel, type FilterSelection, type SalaryRange } from '@/components/ui/FilterPanel'
import { JobCard } from '@/components/ui/JobCard'
import { Pagination } from '@/components/ui/Pagination'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { api } from '@/lib/api'
import { toJobCard } from '@/lib/job-view'
import { useApi } from '@/lib/use-api'

type Facets = {
  process: Record<string, number>
  mode: Record<string, number>
  experience: Record<string, number>
  languages: Record<string, number>
  tools: Record<string, number>
}

type JobsResponse = {
  jobs: Array<JobSummary & { saved?: boolean; compatibility?: number; responseDays?: number | null }>
  total: number
  page: number
  pageSize: number
  facets: Facets
}

const GROUP_PARAM: Record<string, string> = {
  process: 'process',
  mode: 'mode',
  experience: 'experience',
  language: 'language',
  tools: 'tools',
}

export function JobsBrowser({ isCandidate }: { isCandidate: boolean }) {
  const router = useRouter()
  const params = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [mobileFilters, setMobileFilters] = useState(false)
  const [saved, setSaved] = useState<Record<string, boolean>>({})

  const query = params.toString()
  const requestPath = `jobs?${query || 'pageSize=12'}`
  const { data, loading, error, reload, setData } = useApi<JobsResponse>(requestPath)

  const selection = useMemo<FilterSelection>(() => {
    const value: FilterSelection = {}
    for (const [group, param] of Object.entries(GROUP_PARAM)) {
      const raw = params.get(param)
      if (raw) value[group] = raw.split(',').filter(Boolean)
    }
    return value
  }, [params])
  const [draft, setDraft] = useState<FilterSelection>(selection)
  const [salary, setSalary] = useState({ min: params.get('salaryMin') ?? '', max: params.get('salaryMax') ?? '' })

  useEffect(() => {
    setDraft(selection)
    setSalary({ min: params.get('salaryMin') ?? '', max: params.get('salaryMax') ?? '' })
    setSearch(params.get('q') ?? '')
  }, [selection, params])

  function push(next: URLSearchParams) {
    const cleaned = new URLSearchParams()
    next.forEach((value, key) => {
      if (value) cleaned.set(key, value)
    })
    router.replace(`/jobs${cleaned.size ? `?${cleaned.toString()}` : ''}`, { scroll: false })
  }

  function clearFilters() {
    const next = new URLSearchParams()
    if (params.get('q')) next.set('q', params.get('q') ?? '')
    setDraft({})
    setSalary({ min: '', max: '' })
    push(next)
  }

  const searchRef = usePreHydrationValue<HTMLInputElement>(search, (e) => setSearch(e.target.value), undefined)

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = new URLSearchParams(params.toString())
    next.delete('page')
    if (search.trim()) next.set('q', search.trim())
    else next.delete('q')
    push(next)
  }

  function chooseSort(sort: string) {
    const next = new URLSearchParams(params.toString())
    if (sort === 'relevance') next.delete('sort')
    else next.set('sort', sort)
    next.delete('page')
    push(next)
  }

  const groups = useMemo(() => {
    const facets = data?.facets
    return [
      {
        id: 'process',
        label: 'Process type',
        options: Object.entries(facets?.process ?? {}).map(([value, count]) => ({
          value,
          label: processTypeLabels[value as ProcessType] ?? value,
          count,
        })),
      },
      {
        id: 'mode',
        label: 'Work mode',
        options: Object.entries(facets?.mode ?? {}).map(([value, count]) => ({
          value,
          label: workModeLabels[value as WorkMode] ?? value,
          count,
        })),
      },
      {
        id: 'experience',
        label: 'Experience',
        options: Object.entries(facets?.experience ?? {}).map(([value, count]) => ({
          value,
          label: experienceLevelLabels[value as keyof typeof experienceLevelLabels] ?? value,
          count,
        })),
      },
      {
        id: 'language',
        label: 'Language',
        options: Object.entries(facets?.languages ?? {}).map(([value, count]) => ({ value, label: value.toUpperCase(), count })),
      },
      {
        id: 'tools',
        label: 'Tools',
        options: Object.entries(facets?.tools ?? {}).slice(0, 10).map(([value, count]) => ({ value, label: value, count })),
      },
    ]
  }, [data])

  async function toggleSave(jobId: string, nextSaved: boolean) {
    setSaved((current) => ({ ...current, [jobId]: nextSaved }))
    try {
      if (nextSaved) await api('saved-jobs', { method: 'POST', body: { jobId } })
      else await api(`saved-jobs/${jobId}`, { method: 'DELETE' })
      setData({
        ...(data as JobsResponse),
        jobs: (data?.jobs ?? []).map((job) => (job.id === jobId ? { ...job, saved: nextSaved } : job)),
      })
    } catch {
      setSaved((current) => ({ ...current, [jobId]: !nextSaved }))
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const page = data?.page ?? 1
  const activeFilters =
    Object.values(selection).reduce((sum, values) => sum + values.length, 0) + (salary.min ? 1 : 0) + (salary.max ? 1 : 0)

  function hrefForPage(nextPage: number) {
    const next = new URLSearchParams(params.toString())
    if (nextPage === 1) next.delete('page')
    else next.set('page', String(nextPage))
    return `/jobs${next.size ? `?${next.toString()}` : ''}`
  }

  // Build the URL for a filter selection: keep every current param except the filter
  // group params and `page`, then apply the selection.
  function paramsWithFilters(next: FilterSelection): URLSearchParams {
    const nextParams = new URLSearchParams()
    for (const [key, value] of params.entries()) {
      if (!Object.values(GROUP_PARAM).includes(key) && key !== 'page') nextParams.set(key, value)
    }
    for (const [group, param] of Object.entries(GROUP_PARAM)) {
      const values = next[group] ?? []
      if (values.length) nextParams.set(param, values.join(','))
    }
    return nextParams
  }

  // Build the URL for a salary range: keep every current param except the salary params and `page`.
  function paramsWithSalary(next: SalaryRange): URLSearchParams {
    const nextParams = new URLSearchParams()
    for (const [key, value] of params.entries()) {
      if (key !== 'salaryMin' && key !== 'salaryMax' && key !== 'page') nextParams.set(key, value)
    }
    if (next.min) nextParams.set('salaryMin', next.min)
    if (next.max) nextParams.set('salaryMax', next.max)
    return nextParams
  }

  const filterBody = {
    groups,
    value: draft,
    onChange: (next: FilterSelection) => {
      setDraft(next)
      push(paramsWithFilters(next))
    },
    salary,
    onSalaryChange: (next: SalaryRange) => {
      setSalary(next)
      push(paramsWithSalary(next))
    },
    onClear: clearFilters,
  }

  return (
    <>
      <form className="listing-search" onSubmit={submitSearch} role="search">
        <Search size={20} aria-hidden="true" />
        <label htmlFor="job-search" className="sr-only">
          Search jobs
        </label>
        <input
          ref={searchRef}
          id="job-search"
          name="q"
          type="search"
          placeholder="Search role, skill or tool (for example: Zendesk, Spanish, back office)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button type="submit" size="small">
          Search
        </Button>
      </form>

      <div className="row" style={{ marginTop: 14, justifyContent: 'space-between' }}>
        <Button variant="secondary" size="small" className="mobile-only" onClick={() => setMobileFilters(true)}>
          <SlidersHorizontal size={15} aria-hidden="true" /> Filters{activeFilters ? ` (${activeFilters})` : ''}
        </Button>
        <div className="chip-row">
          {['day', 'evening', 'night'].map((shift) => (
            <button
              key={shift}
              type="button"
              className="chip"
              aria-pressed={params.get('shift') === shift}
              onClick={() => {
                const next = new URLSearchParams(params.toString())
                if (params.get('shift') === shift) next.delete('shift')
                else next.set('shift', shift)
                next.delete('page')
                push(next)
              }}
            >
              {shift[0]!.toUpperCase() + shift.slice(1)} shift
            </button>
          ))}
          <button
            type="button"
            className="chip"
            aria-pressed={params.get('updatedWithin') === '7'}
            onClick={() => {
              const next = new URLSearchParams(params.toString())
              if (params.get('updatedWithin') === '7') next.delete('updatedWithin')
              else next.set('updatedWithin', '7')
              next.delete('page')
              push(next)
            }}
          >
            Updated this week
          </button>
        </div>
      </div>

      <div className="listing-layout">
        <FilterPanel {...filterBody} />
        <section aria-label="Job results" className="listing-results">
          <div className="list-toolbar">
            <div>
              <h1>{params.get('q') ? `Results for “${params.get('q')}”` : 'Verified remote BPO jobs'}</h1>
              <p className="muted">{data ? `${data.total.toLocaleString('en-US')} roles match your filters` : 'Loading roles...'}</p>
            </div>
            <label className="sort-select">
              Sort by{' '}
              <select value={params.get('sort') ?? 'relevance'} onChange={(e) => chooseSort(e.target.value)}>
                <option value="relevance">Relevance</option>
                <option value="newest">Newest</option>
                <option value="salary">Highest salary</option>
                <option value="timezone">Timezone</option>
              </select>
            </label>
          </div>

          {activeFilters > 0 ? (
            <div className="spread">
              <div className="chip-row">
                {Object.entries(selection).flatMap(([group, values]) =>
                  values.map((value) => (
                    <button
                      key={`${group}-${value}`}
                      type="button"
                      className="chip"
                      aria-pressed
                      onClick={() => {
                        setDraft((current) => ({ ...current, [group]: (current[group] ?? []).filter((v) => v !== value) }))
                        const next = new URLSearchParams(params.toString())
                        const remaining = (selection[group] ?? []).filter((v) => v !== value)
                        if (remaining.length) next.set(GROUP_PARAM[group] ?? group, remaining.join(','))
                        else next.delete(GROUP_PARAM[group] ?? group)
                        push(next)
                      }}
                    >
                      {value} <span aria-hidden="true">×</span>
                      <span className="sr-only">Remove filter</span>
                    </button>
                  )),
                )}
              </div>
              <button type="button" className="text-button" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          ) : null}

          {loading && !data ? (
            <div className="stack">
              <SkeletonCard label="Loading jobs" />
              <SkeletonCard label="Loading jobs" />
            </div>
          ) : error ? (
            <ErrorState
              title="We could not load jobs"
              description={error}
              action={
                <Button variant="secondary" size="small" onClick={reload}>
                  Try again
                </Button>
              }
            />
          ) : (data?.jobs.length ?? 0) === 0 ? (
            <EmptyState
              title="No jobs match these filters"
              description="Try removing a filter or searching a broader term. New verified roles are added every day."
              action={
                <Button variant="secondary" size="small" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="job-grid">
              {data!.jobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={toJobCard(job)}
                  saved={saved[job.id] ?? job.saved ?? false}
                  onToggleSave={isCandidate ? toggleSave : undefined}
                />
              ))}
            </div>
          )}

          {data ? <Pagination page={page} totalPages={totalPages} getHref={hrefForPage} /> : null}
        </section>
      </div>

      <MobileFilterPanel open={mobileFilters} onClose={() => setMobileFilters(false)} resultCount={data?.total ?? 0} {...filterBody} />
    </>
  )
}
