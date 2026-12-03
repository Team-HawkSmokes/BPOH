'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Flag, Info, X } from 'lucide-react'
import { IconButton } from './IconButton'

export type ToastTone = 'info' | 'success' | 'warn' | 'error'
export type ToastInput = { title: string; description?: string; tone?: ToastTone; durationMs?: number }
type ToastItem = Required<Pick<ToastInput, 'title' | 'tone' | 'durationMs'>> & { id: number; description?: string }

type ToastContextValue = { show: (toast: ToastInput) => number; dismiss: (id: number) => void }

const ToastContext = createContext<ToastContextValue | null>(null)
const ICONS = { info: Info, success: CheckCircle2, warn: AlertTriangle, error: Flag } as const

/** Provides `useToast()`. Renders a polite live region; toasts auto-dismiss (default 5s). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), [])
  const show = useCallback((toast: ToastInput) => {
    const id = nextId.current++
    setToasts((list) => [
      ...list,
      { id, title: toast.title, description: toast.description, tone: toast.tone ?? 'success', durationMs: toast.durationMs ?? 5000 },
    ])
    return id
  }, [])

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => (
          <ToastView key={t.id} toast={t} dismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastView({ toast, dismiss }: { toast: ToastItem; dismiss: (id: number) => void }) {
  const Icon = ICONS[toast.tone]
  const { id, durationMs } = toast
  useEffect(() => {
    if (durationMs <= 0) return
    const timer = setTimeout(() => dismiss(id), durationMs)
    return () => clearTimeout(timer)
  }, [id, durationMs, dismiss])

  return (
    // The surrounding region is aria-live="polite"; only errors interrupt with role="alert".
    <div className={`alert ${toast.tone} toast`} role={toast.tone === 'error' ? 'alert' : undefined}>
      <Icon size={18} aria-hidden="true" />
      <span>
        <b>{toast.title}</b>
        {toast.description ? <small>{toast.description}</small> : null}
      </span>
      <IconButton label="Dismiss notification" icon={<X size={16} aria-hidden="true" />} onClick={() => dismiss(id)} />
    </div>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}
