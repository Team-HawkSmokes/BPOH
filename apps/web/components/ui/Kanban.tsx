import Link from 'next/link'
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import type { ApplicationStatus } from '@remotebpo/shared'
import { applicationStatusLabels } from '@remotebpo/shared'
import { Avatar } from './Avatar'
import { Badge } from './Badge'

/** Funnel shade per pipeline status (ink -> lime); colour is decorative, the label carries the meaning. */
const STATUS_SHADE: Partial<Record<ApplicationStatus, 1 | 2 | 3 | 4 | 5>> = {
  applied: 1,
  under_review: 2,
  assessment: 3,
  interview: 4,
  offer: 5,
  hired: 5,
}

type KanbanColumnProps = {
  status: ApplicationStatus
  count: number
  /** Optional column menu (e.g. a menu button). Omitted when there are no column actions. */
  menu?: ReactNode
  children: ReactNode
}

/** Pipeline column (export: .kanban-column). Cards are rendered as list items. */
export function KanbanColumn({ status, count, menu, children }: KanbanColumnProps) {
  const label = applicationStatusLabels[status]
  const shade = STATUS_SHADE[status] ?? 3
  return (
    <section className="kanban-column" aria-label={`${label}, ${count} ${count === 1 ? 'applicant' : 'applicants'}`}>
      <header>
        <span className={`dot funnel-${shade}`} aria-hidden="true" />
        <h3>{label}</h3>
        <b aria-hidden="true">{count}</b>
        {menu}
      </header>
      <ul className="kanban-cards">{children}</ul>
    </section>
  )
}

export type KanbanCardData = {
  id: string
  href: string
  name: string
  avatarUrl?: string | null
  /** e.g. "Customer support · 2y" */
  subtitle: string
  /** Compatibility 0-100 */
  match: number
  /** Best typing WPM; omitted when the candidate has not taken the test. */
  typingWpm?: number
  tags: string[]
  /** e.g. "2h ago" */
  appliedLabel: string
}

/** Applicant card inside a column (export: .candidate-card). */
export function KanbanCard({ card }: { card: KanbanCardData }) {
  return (
    <li className="candidate-card">
      <div className="candidate-top">
        <Avatar name={card.name} src={card.avatarUrl} size="sm" />
        <div>
          <b>{card.name}</b>
          <span>{card.subtitle}</span>
        </div>
      </div>
      <div className="candidate-scores">
        <span>
          <b>{Math.round(card.match)}%</b> match
        </span>
        <span>
          <b>{card.typingWpm !== undefined ? `${card.typingWpm} WPM` : 'No test'}</b> typing
        </span>
      </div>
      {card.tags.length > 0 ? (
        <div className="candidate-tags">
          {card.tags.map((t) => (
            <Badge key={t}>{t}</Badge>
          ))}
        </div>
      ) : null}
      <div className="candidate-card-foot">
        <small>Applied {card.appliedLabel}</small>
        <Link className="icon-button compact" href={card.href} aria-label={`Open application from ${card.name}`}>
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>
    </li>
  )
}
