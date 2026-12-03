'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf } from './api'

type State<T> = { data: T | null; loading: boolean; error: string | null }

/** Tiny client-side data hook: GET through the same-origin proxy, with reload + abort. */
export function useApi<T>(path: string | null) {
  const [state, setState] = useState<State<T>>({ data: null, loading: Boolean(path), error: null })
  const [nonce, setNonce] = useState(0)
  const reload = useCallback(() => setNonce((n) => n + 1), [])
  const pathRef = useRef(path)
  pathRef.current = path

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null })
      return
    }
    const controller = new AbortController()
    setState((previous) => ({ data: previous.data, loading: true, error: null }))
    api<T>(path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: null })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setState({ data: null, loading: false, error: messageOf(err) })
      })
    return () => controller.abort()
  }, [path, nonce])

  return { ...state, reload, setData: (data: T) => setState({ data, loading: false, error: null }) }
}

/** Format an ISO timestamp as a compact relative label ("2h ago"). */
export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'recently'
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return 'recently'
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Format a date for tables ("3 Dec 2026"). */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
}
