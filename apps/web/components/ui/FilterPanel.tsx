'use client'

import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from './Button'
import { Checkbox } from './Field'
import { IconButton } from './IconButton'
import { Drawer } from './Modal'

export type FilterOption = { value: string; label: string; count?: number }
export type FilterGroup = { id: string; label: string; options: FilterOption[] }
/** Selected option values per group id. */
export type FilterSelection = Record<string, string[]>
export type SalaryRange = { min: string; max: string }

type FilterPanelBodyProps = {
  groups: FilterGroup[]
  value: FilterSelection
  onChange: (next: FilterSelection) => void
  salary: SalaryRange
  onSalaryChange: (next: SalaryRange) => void
  onClear: () => void
}

function toggle(value: FilterSelection, groupId: string, option: string, checked: boolean): FilterSelection {
  const current = value[groupId] ?? []
  const nextGroup = checked ? [...new Set([...current, option])] : current.filter((v) => v !== option)
  return { ...value, [groupId]: nextGroup }
}

function FilterGroupSection({
  group,
  selected,
  onToggle,
}: {
  group: FilterGroup
  selected: string[]
  onToggle: (option: string, checked: boolean) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const id = useId()
  return (
    <div className="filter-group">
      <h3>
        <button
          type="button"
          className="filter-group-toggle"
          aria-expanded={expanded}
          aria-controls={`${id}-options`}
          onClick={() => setExpanded(!expanded)}
        >
          <span id={`${id}-label`}>{group.label}</span>
          {expanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
        </button>
      </h3>
      <div id={`${id}-options`} role="group" aria-labelledby={`${id}-label`} hidden={!expanded}>
        {group.options.map((o) => (
          <Checkbox
            key={o.value}
            label={o.label}
            count={o.count}
            checked={selected.includes(o.value)}
            onChange={(e) => onToggle(o.value, e.currentTarget.checked)}
          />
        ))}
      </div>
    </div>
  )
}

function FilterPanelBody({ groups, value, onChange, salary, onSalaryChange }: FilterPanelBodyProps) {
  const id = useId()
  return (
    <>
      {groups.map((group) => (
        <FilterGroupSection
          key={group.id}
          group={group}
          selected={value[group.id] ?? []}
          onToggle={(option, checked) => onChange(toggle(value, group.id, option, checked))}
        />
      ))}
      <div className="filter-group" role="group" aria-labelledby={`${id}-salary`}>
        <h3 id={`${id}-salary`}>Monthly salary</h3>
        <div className="salary-inputs">
          <label>
            <span className="sr-only">Minimum monthly salary (USD)</span>
            <input
              inputMode="numeric"
              placeholder="$ Min"
              value={salary.min}
              onChange={(e) => onSalaryChange({ ...salary, min: e.currentTarget.value.replace(/[^\d]/g, '') })}
            />
          </label>
          <label>
            <span className="sr-only">Maximum monthly salary (USD)</span>
            <input
              inputMode="numeric"
              placeholder="$ Max"
              value={salary.max}
              onChange={(e) => onSalaryChange({ ...salary, max: e.currentTarget.value.replace(/[^\d]/g, '') })}
            />
          </label>
        </div>
      </div>
    </>
  )
}

export type FilterPanelProps = FilterPanelBodyProps

/** Desktop filter sidebar (export: .filter-panel). Controlled: the page owns state and syncs it to the URL. */
export function FilterPanel(props: FilterPanelProps) {
  const titleId = useId()
  return (
    <aside className="filter-panel" aria-labelledby={titleId}>
      <div className="filter-title">
        <h2 id={titleId}>Filters</h2>
        <button type="button" className="text-button" onClick={props.onClear}>
          Clear all
        </button>
      </div>
      <FilterPanelBody {...props} />
    </aside>
  )
}

type MobileFilterPanelProps = FilterPanelBodyProps & {
  open: boolean
  onClose: () => void
  /** Number of jobs matching the current filters, shown on the apply button. */
  resultCount: number
}

/** Mobile filter overlay with "Show N jobs" (export: .mobile-filter + .filter-actions). */
export function MobileFilterPanel({ open, onClose, resultCount, ...body }: MobileFilterPanelProps) {
  const titleId = useId()
  return (
    <Drawer open={open} onClose={onClose} label="Filters">
      <div className="filter-panel mobile-filter" aria-labelledby={titleId}>
        <div className="filter-title">
          <h2 id={titleId}>Filters</h2>
          <IconButton label="Close filters" icon={<X aria-hidden="true" />} onClick={onClose} />
        </div>
        <FilterPanelBody {...body} />
        <div className="filter-actions">
          <Button variant="secondary" onClick={body.onClear}>
            Clear
          </Button>
          <Button variant="primary" onClick={onClose}>
            Show {resultCount.toLocaleString('en-US')} {resultCount === 1 ? 'job' : 'jobs'}
          </Button>
        </div>
      </div>
    </Drawer>
  )
}
