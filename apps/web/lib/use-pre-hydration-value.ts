'use client'

import { useCallback, useEffect, useRef, type ChangeEvent, type ChangeEventHandler, type Ref, type RefCallback } from 'react'

type TextControl = HTMLInputElement | HTMLTextAreaElement

/**
 * Keeps a controlled text control in step with text entered before React hydrated the page.
 *
 * Server-rendered inputs accept typing (and password-manager autofill) as soon as the HTML arrives,
 * but the change events fire before React is listening, so component state stays empty while the
 * box shows the text. The next render then writes the empty state back and the text is lost, or a
 * form submits an empty field. On mount this reports any such text through the control's own
 * onChange, exactly as if it had been typed after hydration.
 *
 * Returns a ref callback that also forwards to `forwardedRef`.
 */
export function usePreHydrationValue<T extends TextControl>(
  value: unknown,
  onChange: ChangeEventHandler<T> | undefined,
  forwardedRef: Ref<T> | undefined,
): RefCallback<T> {
  const element = useRef<T | null>(null)
  const latest = useRef({ value, onChange })
  latest.current = { value, onChange }

  useEffect(() => {
    const node = element.current
    const { value: stateValue, onChange: handler } = latest.current
    // Only controlled controls whose state does not already match what the visitor sees.
    if (!node || !handler || stateValue === undefined || node.value === String(stateValue ?? '')) return
    handler({ target: node, currentTarget: node, type: 'change' } as unknown as ChangeEvent<T>)
  }, [])

  return useCallback(
    (node: T | null) => {
      element.current = node
      if (typeof forwardedRef === 'function') forwardedRef(node)
      else if (forwardedRef) forwardedRef.current = node
    },
    [forwardedRef],
  )
}
