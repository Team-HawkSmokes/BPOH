'use client'

import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export type TabItem = { id: string; label: string; count?: number }

type TabsProps = {
  /** Prefix for generated tab/panel ids; must be unique on the page. */
  idBase: string
  items: TabItem[]
  value: string
  onChange: (id: string) => void
  /** Accessible name of the tab list. */
  label: string
  className?: string
}

export const tabId = (idBase: string, id: string) => `${idBase}-tab-${id}`
export const panelId = (idBase: string, id: string) => `${idBase}-panel-${id}`

/** WAI-ARIA tabs: roving tabindex, Left/Right/Home/End move and activate (export: .tabs). */
export function Tabs({ idBase, items, value, onChange, label, className }: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null
    if (event.key === 'ArrowRight') next = (index + 1) % items.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    if (next === null) return
    event.preventDefault()
    const item = items[next]
    if (!item) return
    onChange(item.id)
    refs.current[next]?.focus()
  }

  return (
    <div className={className ? `tabs ${className}` : 'tabs'} role="tablist" aria-label={label}>
      {items.map((item, index) => {
        const selected = item.id === value
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="tab"
            id={tabId(idBase, item.id)}
            aria-selected={selected}
            aria-controls={panelId(idBase, item.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            {item.label}
            {item.count !== undefined ? <span>{item.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

/** Panel paired with a tab. Render only the active one, or pass `hidden` for inactive panels. */
export function TabPanel({ idBase, id, children, hidden }: { idBase: string; id: string; children: ReactNode; hidden?: boolean }) {
  return (
    <div role="tabpanel" id={panelId(idBase, id)} aria-labelledby={tabId(idBase, id)} hidden={hidden} tabIndex={0}>
      {children}
    </div>
  )
}
