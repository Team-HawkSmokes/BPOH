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

export { timeAgo, formatDate } from './date-format'
