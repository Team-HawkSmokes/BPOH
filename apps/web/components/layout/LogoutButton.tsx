
'use client'

import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { api, ApiError, messageOf } from '@/lib/api'

export function LogoutButton() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleLogout() {
    if (loading) return

    setLoading(true)
    setError('')

    try {
      await api('auth/logout', {
        method: 'POST',
      })

      window.location.replace('/login')
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { window.location.replace('/login'); return }
      setError(messageOf(err))
      setLoading(false)
    }
  }

  return (
    <div>
      <button
        type="button"
        className="workspace-logout"
        onClick={handleLogout}
        disabled={loading}
      >
        <LogOut size={19} aria-hidden="true" />
        {loading ? 'Signing out...' : 'Logout'}
      </button>

      {error && (
        <small role="alert">{error}</small>
      )}
    </div>
  )
}
