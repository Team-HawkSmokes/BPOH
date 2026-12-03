'use client'

import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'

/**
 * Shown when the browser reports that it is offline. Fetch failures already get friendly inline
 * errors, but a persistent banner tells people why every action is failing (BUILD_SPEC Phase 11).
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  if (!offline) return null

  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <WifiOff size={17} aria-hidden="true" />
      <span>
        <b>You are offline.</b> Actions will retry when your connection returns.
      </span>
    </div>
  )
}
