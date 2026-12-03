'use client'

import Link from 'next/link'
import { BriefcaseBusiness, Clock3, Heart, Languages, Zap } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Badge, RemoteBadge, VerifiedBadge } from './Badge'
import { CompanyLogo } from './CompanyLogo'
import { IconButton } from './IconButton'

/** View model for a job card; the API/server component maps database rows into this shape. */
export type JobCardData = {
  id: string
  href: string
  title: string
  company: { name: string; logoUrl?: string | null; verified: boolean }
  processLabel: string
  modeLabel: string
  /** e.g. "English C1" */
  language: string
  /** e.g. "US hours · GMT-5" */
  shift: string
  /** e.g. "$900–$1,200 / month" */
  salary: string
  tools: string[]
  /** e.g. "2h ago" */
  postedLabel: string
  /** Compatibility 0-100; only passed for logged-in candidates. */
  match?: number
  /** e.g. "Usually responds in 2 days"; omitted when there are too few samples. */
  responseHint?: string
}

type JobCardProps = {
  job: JobCardData
  /** Saved state; the save button is shown only when `onToggleSave` is provided. */
  saved?: boolean
  onToggleSave?: (jobId: string, nextSaved: boolean) => void
  /** `grid` = home/recommended cards; `stacked` = listing results with a 3-column facts row. */
  variant?: 'grid' | 'stacked'
  /** Heading level for the job title inside the page outline. */
  headingLevel?: 2 | 3
}

/** Job card (export: JobCard). */
export function JobCard({ job, saved = false, onToggleSave, variant = 'grid', headingLevel = 3 }: JobCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <article className={cn('job-card', variant === 'stacked' && 'stacked')}>
      <div className="job-card-top">
        <CompanyLogo name={job.company.name} src={job.company.logoUrl} />
        <div className="job-head">
          <div className="company-line">
            {job.company.name} {job.company.verified ? <VerifiedBadge /> : null}
          </div>
          <Heading>
            <Link className="job-title" href={job.href}>
              {job.title}
            </Link>
          </Heading>
        </div>
        {onToggleSave ? (
          <IconButton
            className="save"
            label={saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
            aria-pressed={saved}
            icon={<Heart size={20} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />}
            onClick={() => onToggleSave(job.id, !saved)}
          />
        ) : null}
      </div>
      <div className="badge-row">
        <Badge tone="process">{job.processLabel}</Badge>
        <Badge tone="mode">{job.modeLabel}</Badge>
        <RemoteBadge />
      </div>
      <div className="job-facts">
        <span>
          <Languages size={16} aria-hidden="true" />
          <span className="sr-only">Language: </span>
          {job.language}
        </span>
        <span>
          <Clock3 size={16} aria-hidden="true" />
          <span className="sr-only">Shift: </span>
          {job.shift}
        </span>
        <span>
          <BriefcaseBusiness size={16} aria-hidden="true" />
          <span className="sr-only">Salary: </span>
          {job.salary}
        </span>
      </div>
      {job.tools.length > 0 ? (
        <div className="tools" aria-label="Tools">
          {job.tools.map((tool) => (
            <span key={tool}>{tool}</span>
          ))}
        </div>
      ) : null}
      {job.match !== undefined ? (
        <div className="match-meter">
          <div>
            <span>Profile match</span>
            <b>{Math.round(job.match)}%</b>
          </div>
          <i
            role="meter"
            aria-label="Profile match"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(job.match)}
          >
            <span style={{ width: `${Math.min(Math.max(job.match, 0), 100)}%` }} />
          </i>
        </div>
      ) : null}
      <div className="job-footer">
        <span className="muted">Posted {job.postedLabel}</span>
        {job.responseHint ? (
          <div className="response-time">
            <Zap size={12} aria-hidden="true" /> {job.responseHint}
          </div>
        ) : null}
        <Link className="btn secondary small" href={job.href} aria-label={`View job: ${job.title}`}>
          View job
        </Link>
      </div>
    </article>
  )
}
