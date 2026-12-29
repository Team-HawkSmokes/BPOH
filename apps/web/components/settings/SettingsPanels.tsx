'use client'

import { useEffect, useState } from 'react'
import { Download, KeyRound, ShieldCheck, Trash2 } from 'lucide-react'
import {
  notificationEventDescriptions,
  notificationEventLabels,
  type NotificationEvent,
  type UserRole,
} from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Checkbox, Field } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Tabs } from '@/components/ui/Tabs'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Preference = { eventType: NotificationEvent; inApp: boolean; email: boolean }
type DataRequest = {
  id: string
  type: 'export' | 'delete'
  status: string
  requestedAt: string
  completedAt: string | null
  hasFile: boolean
}
type Me = { email: string; mfa: { enrolled: boolean; level: 'aal1' | 'aal2' } }

export function SettingsPanels({ role }: { role: Extract<UserRole, 'candidate' | 'employer'> }) {
  const [tab, setTab] = useState('notifications')
  const sections = [
    { id: 'notifications', label: 'Notifications' },
    { id: 'privacy', label: 'Privacy and data' },
    ...(role === 'employer' ? [{ id: 'security', label: 'Security' }] : []),
  ]

  return (
    <div className="stack">
      <Tabs idBase="settings" label="Settings sections" items={sections} value={tab} onChange={setTab} />
      {tab === 'notifications' ? <NotificationSettings role={role} /> : null}
      {tab === 'privacy' ? <PrivacySettings /> : null}
      {tab === 'security' && role === 'employer' ? <SecuritySettings /> : null}
    </div>
  )
}

function NotificationSettings({ role }: { role: Extract<UserRole, 'candidate' | 'employer'> }) {
  const { data, loading, error, reload } = useApi<{ preferences: Preference[] }>('notifications/preferences')
  const [preferences, setPreferences] = useState<Preference[]>([])
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    if (data) setPreferences(data.preferences.filter((preference) =>
      (role === 'candidate' ? ['status_change', 'new_message', 'job_alert', 'report_resolved', 'new_review'] : ['new_application', 'new_message', 'verification_decision', 'report_resolved', 'new_review']).includes(preference.eventType)))
  }, [data, role])

  function update(eventType: NotificationEvent, channel: 'inApp' | 'email', value: boolean) {
    setPreferences((current) => current.map((pref) => (pref.eventType === eventType ? { ...pref, [channel]: value } : pref)))
  }

  async function save() {
    setSaving(true)
    setSaveError(null)
    setMessage(null)
    try {
      await api('notifications/preferences', { method: 'PUT', body: { preferences } })
      setMessage('Notification preferences saved.')
      reload()
    } catch (err) {
      setSaveError(messageOf(err))
    } finally {
      setSaving(false)
    }
  }

  if (loading && !data) return <p className="small-text">Loading preferences...</p>
  if (error) return <Alert tone="error" title="Could not load preferences" description={error} />

  return (
    <div className="stack">
      {saveError ? <Alert tone="error" title="Could not save preferences" description={saveError} iconSize={18} /> : null}
      {message ? <Alert tone="success" title={message} /> : null}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Email and in-app notifications</h2>
            <p>Default is on for both channels. Turning email off keeps in-app alerts.</p>
          </div>
        </div>
        <div className="panel-pad stack">
          {preferences.map((preference) => (
            <div key={preference.eventType} className="preference-row">
              <div style={{ flex: 1 }}>
                <b>{notificationEventLabels[preference.eventType]}</b>
                <p className="small-text">{notificationEventDescriptions[preference.eventType]}</p>
              </div>
              <Checkbox
                label="In-app"
                checked={preference.inApp}
                onChange={(e) => update(preference.eventType, 'inApp', e.currentTarget.checked)}
              />
              <Checkbox
                label="Email"
                checked={preference.email}
                onChange={(e) => update(preference.eventType, 'email', e.currentTarget.checked)}
              />
            </div>
          ))}
        </div>
        <div className="form-actions" style={{ margin: '0 20px 20px' }}>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving...' : 'Save preferences'}
          </Button>
        </div>
      </section>
    </div>
  )
}

function PrivacySettings() {
  const requests = useApi<{ requests: DataRequest[] }>('me/requests')
  const me = useApi<Me>('auth/me')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [confirmText, setConfirmText] = useState('')

  async function exportData() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ downloadUrl: string; expiresIn: number }>('me/export', { method: 'POST' })
      window.open(result.downloadUrl, '_blank', 'noopener,noreferrer')
      setMessage(`Export ready. The download link expires in ${Math.round(result.expiresIn / 60)} minutes.`)
      requests.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function requestDelete() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ message: string }>('me/delete', {
        method: 'POST',
        body: { reason: reason.trim() || undefined, confirm: 'DELETE MY ACCOUNT' },
      })
      setDeleteOpen(false)
      setMessage(result.message)
      requests.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function cancelDelete() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ message: string }>('me/delete/cancel', { method: 'POST' })
      setMessage(result.message)
      requests.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const pendingDelete = requests.data?.requests.find((request) => request.type === 'delete' && request.status === 'pending')

  return (
    <div className="stack">
      {error ? <Alert tone="error" title="Something went wrong" description={error} iconSize={18} /> : null}
      {message ? <Alert tone="success" title={message} /> : null}

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Export your data</h2>
            <p>A machine-readable JSON copy of your profile, applications, messages and settings.</p>
          </div>
        </div>
        <div className="panel-pad">
          <Button variant="secondary" onClick={exportData} disabled={busy}>
            <Download size={16} aria-hidden="true" /> Request export
          </Button>
          <p className="small-text" style={{ marginTop: 10 }}>
            The signed download link works for 15 minutes. Exports are generated immediately and listed below.
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Request history</h2>
        </div>
        <div className="panel-pad">
          {requests.loading && !requests.data ? (
            <p className="small-text">Loading requests...</p>
          ) : (requests.data?.requests.length ?? 0) === 0 ? (
            <p className="small-text">No export or deletion requests yet.</p>
          ) : (
            <div className="dash-list">
              {requests.data!.requests.map((request) => (
                <div key={request.id} className="dash-item">
                  <div>
                    <b>{request.type === 'export' ? 'Data export' : 'Account deletion'}</b>
                    <small>
                      {request.status} · requested {formatDate(request.requestedAt)}
                      {request.completedAt ? ` · ${request.status === 'pending' ? 'scheduled' : 'completed'} ${formatDate(request.completedAt)}` : ''}
                    </small>
                  </div>
                  {request.type === 'delete' && request.status === 'pending' ? (
                    <Button size="small" variant="secondary" onClick={cancelDelete} disabled={busy}>
                      Cancel deletion
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Delete your account</h2>
        </div>
        <div className="panel-pad stack">
          <p className="small-text">
            Deletion has a 30-day grace period. You are signed out immediately and your profile is anonymised after the grace
            period unless you sign in to cancel.
          </p>
          {pendingDelete ? (
            <Alert
              tone="warn"
              title="Deletion is scheduled"
              description="Sign in before the scheduled date to cancel. You can cancel now with the button above."
            />
          ) : (
            <Button variant="destructive" onClick={() => setDeleteOpen(true)} style={{ alignSelf: 'flex-start' }}>
              <Trash2 size={16} aria-hidden="true" /> Request account deletion
            </Button>
          )}
          <p className="small-text">
            Signed in as {me.data?.email ?? 'your account'}. Some records may be retained where legally required, as described in
            the <a href="/privacy">privacy notice</a>.
          </p>
        </div>
      </section>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Schedule account deletion?"
        eyebrow="30-day grace period"
        size="narrow"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              Keep my account
            </Button>
            <Button variant="destructive" onClick={requestDelete} disabled={busy || confirmText !== 'DELETE MY ACCOUNT'}>
              {busy ? 'Scheduling...' : 'Schedule deletion'}
            </Button>
          </>
        }
      >
        <div className="stack">
          <Alert
            tone="warn"
            title="This signs you out"
            description="Your profile is hidden and all sessions end immediately. Sign in again before the grace period ends to cancel."
          />
          <Field
            label="Reason (optional)"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
          <Field
            label="Type DELETE MY ACCOUNT to confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            hint="This protects against accidental deletion."
          />
        </div>
      </Modal>

      <Alert
        tone="info"
        title="Your rights"
        description="You can request access, correction, export and deletion at any time. Contact privacy@remotebpohub.example if you need help."
        icon={ShieldCheck}
      />
    </div>
  )
}

function SecuritySettings() {
  const me = useApi<Me>('auth/me')
  const [setup, setSetup] = useState<{ factorId: string; secret: string; qrCode: string } | null>(null)
  const [code, setCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function start() {
    setBusy(true)
    setError(null)
    try {
      setSetup(await api('auth/mfa/setup', { method: 'POST' }))
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ recoveryCodes?: string[] }>('auth/mfa/verify', {
        method: 'POST',
        body: { code, factorId: setup?.factorId },
      })
      setRecoveryCodes(result.recoveryCodes ?? [])
      setSetup(null)
      me.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      {error ? <Alert tone="error" title="Two-step verification problem" description={error} iconSize={18} /> : null}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Two-step verification</h2>
            <p>Required for employers and admins. A stolen password alone cannot access hiring data.</p>
          </div>
          <span className="badge">{me.data?.mfa.enrolled ? 'Enrolled' : 'Not set up'}</span>
        </div>
        <div className="panel-pad stack">
          {recoveryCodes ? (
            <Alert
              tone="success"
              title="Two-step verification is on"
              description={
                <>
                  Save these recovery codes somewhere safe. Each code works once.
                  <ul style={{ marginTop: 10, fontFamily: 'monospace' }}>
                    {recoveryCodes.map((recovery) => (
                      <li key={recovery}>{recovery}</li>
                    ))}
                  </ul>
                </>
              }
            />
          ) : null}
          {!me.data?.mfa.enrolled && !setup ? (
            <Button onClick={start} disabled={busy} style={{ alignSelf: 'flex-start' }}>
              <KeyRound size={16} aria-hidden="true" /> {busy ? 'Preparing...' : 'Set up authenticator app'}
            </Button>
          ) : null}
          {setup ? (
            <div className="stack">
              <p className="small-text">Scan this QR code with your authenticator app, or enter the secret manually.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qrCode} alt="Authenticator QR code" width={180} height={180} />
              <code style={{ wordBreak: 'break-all' }}>{setup.secret}</code>
              <Field
                label="Enter the 6-digit code"
                value={code}
                maxLength={6}
                inputMode="numeric"
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
              <Button onClick={verify} disabled={busy || code.length !== 6} style={{ alignSelf: 'flex-start' }}>
                Verify and turn on
              </Button>
            </div>
          ) : null}
          {me.data?.mfa.enrolled && !recoveryCodes ? (
            <p className="small-text">
              Two-step verification is active at level {me.data.mfa.level.toUpperCase()}. Contact support if you lose your
              authenticator and recovery codes.
            </p>
          ) : null}
        </div>
      </section>
    </div>
  )
}
