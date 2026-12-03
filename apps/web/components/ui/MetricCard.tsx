import Link from 'next/link'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { ProgressRing } from './ProgressRing'

type MetricCardProps = {
  label: string
  value: string
  detail?: string
  /** Optional icon tile (employer dashboard style). */
  icon?: LucideIcon
  iconTone?: 'default' | 'danger'
}

/** Dashboard metric tile (export: .metric-card). */
export function MetricCard({ label, value, detail, icon: Icon, iconTone = 'default' }: MetricCardProps) {
  return (
    <div className="metric-card">
      {Icon ? (
        <div className={iconTone === 'danger' ? 'metric-icon danger' : 'metric-icon'} aria-hidden="true">
          <Icon />
        </div>
      ) : null}
      <small>{label}</small>
      <h2>{value}</h2>
      {detail ? <p>{detail}</p> : null}
    </div>
  )
}

type PrimaryMetricCardProps = {
  label: string
  /** 0-100, drawn in the ring and shown as the headline value. */
  percent: number
  detail?: string
  action?: { label: string; href: string }
}

/** Ink "Profile strength" tile with ring and link action (export: .primary-metric). */
export function PrimaryMetricCard({ label, percent, detail, action }: PrimaryMetricCardProps) {
  return (
    <div className="metric-card primary-metric">
      <div>
        <small>{label}</small>
        <h2>{Math.round(percent)}%</h2>
        {detail ? <p>{detail}</p> : null}
        {action ? (
          <Link href={action.href}>
            {action.label} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <ProgressRing value={percent} size="lg" label={`${label}: ${Math.round(percent)}%`} />
    </div>
  )
}
