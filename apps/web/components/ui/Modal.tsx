'use client'

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useFocusTrap } from '@/lib/useFocusTrap'
import { IconButton } from './IconButton'

type ModalProps = {
  open: boolean
  onClose: () => void
  title: string
  /** Small uppercase line above the title (export: "APPLYING TO"). */
  eyebrow?: string
  /** Rendered under the header (e.g. a Stepper). */
  headerExtra?: ReactNode
  /** Footer actions row (export: .modal-actions). */
  actions?: ReactNode
  children: ReactNode
  size?: 'default' | 'narrow'
  /** Element to focus when the modal opens; defaults to the first focusable element. */
  initialFocus?: RefObject<HTMLElement | null>
  /** Whether clicking the dimmed backdrop closes the modal. Default true. */
  closeOnBackdrop?: boolean
}

function usePortalTarget() {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  useEffect(() => setTarget(document.body), [])
  return target
}

/**
 * Accessible modal dialog: role="dialog", aria-modal, labelled by its title, focus trapped,
 * Escape and backdrop close, focus restored to the trigger on close. Bottom sheet below 600px.
 */
export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  headerExtra,
  actions,
  children,
  size = 'default',
  initialFocus,
  closeOnBackdrop = true,
}: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const target = usePortalTarget()
  useFocusTrap(dialogRef, open && target !== null, onClose, initialFocus)

  if (!open || !target) return null

  return createPortal(
    <div
      className="overlay modal-overlay"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={cn('modal', size === 'narrow' && 'narrow')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-head">
          <div>
            {eyebrow ? <small>{eyebrow}</small> : null}
            <h2 id={titleId}>{title}</h2>
          </div>
          <IconButton label="Close dialog" icon={<X aria-hidden="true" />} onClick={onClose} />
        </div>
        {headerExtra}
        <div className="modal-body">{children}</div>
        {actions ? <div className="modal-actions">{actions}</div> : null}
      </div>
    </div>,
    target,
  )
}

type DrawerProps = {
  open: boolean
  onClose: () => void
  /** Accessible name of the drawer. */
  label: string
  side?: 'left' | 'right'
  children: ReactNode
  className?: string
}

/** Full-height side sheet (mobile filters, admin mobile navigation). Same a11y contract as Modal. */
export function Drawer({ open, onClose, label, side = 'right', children, className }: DrawerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const target = usePortalTarget()
  useFocusTrap(ref, open && target !== null, onClose)

  if (!open || !target) return null

  return createPortal(
    <div
      className={cn('overlay drawer-overlay', side === 'left' && 'left')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={ref} className={cn('drawer', className)} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {children}
      </div>
    </div>,
    target,
  )
}
