'use client'

import { useState } from 'react'
import { Heart } from 'lucide-react'
import { api } from '@/lib/api'
import { Button } from '@/components/ui/Button'

export function SaveJobButton({ jobId, initialSaved }: { jobId: string; initialSaved: boolean }) {
  const [saved, setSaved] = useState(initialSaved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  async function toggle() {
    setBusy(true)
    setError(false)
    const next = !saved
    setSaved(next)
    try {
      if (next) await api('saved-jobs', { method: 'POST', body: { jobId } })
      else await api(`saved-jobs/${jobId}`, { method: 'DELETE' })
    } catch {
      setSaved(!next)
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Button variant="secondary" onClick={toggle} disabled={busy} wide aria-pressed={saved}>
        <Heart size={16} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
        {saved ? 'Saved' : 'Save job'}
      </Button>
      {error ? <p className="field-error">Could not update saved jobs. Try again.</p> : null}
    </div>
  )
}
