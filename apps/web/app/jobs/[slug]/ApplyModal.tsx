'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertTriangle, CheckCircle2, Send } from 'lucide-react'
import type { ScreeningQuestion } from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Checkbox, TextArea } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { Stepper } from '@/components/ui/Stepper'

type Profile = {
  completeness: number
  resumePath: string | null
  bestTypingWpm: number | null
  fullName: string
  headline: string
  languages: Array<{ code: string; proficiency: string }>
  skills: string[]
}

type Props = {
  jobId: string
  jobTitle: string
  companyName: string
  questions: ScreeningQuestion[]
  open: boolean
  onClose: () => void
}

const STEPS = ['Profile', 'Questions', 'Review']

/** Three-step apply modal: profile check, screening questions, review + confirm. */
export function ApplyModal({ jobId, jobTitle, companyName, questions, open, onClose }: Props) {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ id: string } | null>(null)

  useEffect(() => {
    if (!open) return
    setStep(1)
    setDone(null)
    setError(null)
    setProfileError(null)
    setAnswers({})
    setNote('')
    setConfirm(false)
    api<Profile>('candidate/profile')
      .then(setProfile)
      .catch((err) => setProfileError(messageOf(err)))
  }, [open])

  const missingRequired = questions.filter((q) => q.required && !(answers[q.question] ?? '').trim())

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ id: string }>(`jobs/${jobId}/apply`, {
        method: 'POST',
        body: {
          answers: questions.map((q) => ({ question: q.question, answer: answers[q.question] ?? '' })),
          note: note.trim() || undefined,
          confirm: true,
        },
      })
      setDone(result)
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  const actions = done ? (
    <>
      <Button variant="secondary" onClick={onClose}>
        Keep browsing
      </Button>
      <Button href={`/candidate/applications/${done.id}`}>Track application</Button>
    </>
  ) : step === 1 ? (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button onClick={() => setStep(2)} disabled={!profile}>
        Continue
      </Button>
    </>
  ) : step === 2 ? (
    <>
      <Button variant="secondary" onClick={() => setStep(1)}>
        Back
      </Button>
      <Button onClick={() => setStep(3)} disabled={missingRequired.length > 0}>
        Review application
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={() => setStep(2)}>
        Back
      </Button>
      <Button onClick={submit} disabled={!confirm || busy}>
        {busy ? 'Submitting...' : 'Submit application'} <Send size={15} aria-hidden="true" />
      </Button>
    </>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={done ? 'Application sent' : jobTitle}
      eyebrow={done ? undefined : `Applying to ${companyName}`}
      headerExtra={done ? undefined : <Stepper steps={STEPS} current={step} label="Application progress" />}
      actions={actions}
    >
      {!done ? (
        <div className="stack">
          {error ? <Alert tone="error" title="Could not submit the application" description={error} iconSize={18} /> : null}
          {step === 1 ? (
            profileError ? (
              <Alert
                tone="warn"
                title="Complete your profile first"
                description={
                  <>
                    Your applications include a snapshot of your profile. <Link href="/candidate/profile">Build your profile</Link> and
                    come back when it is ready.
                  </>
                }
                iconSize={18}
              />
            ) : !profile ? (
              <p className="small-text">Checking your profile...</p>
            ) : (
              <>
                <div className="match-block">
                  <div style={{ flex: 1 }}>
                    <b>{profile.fullName || 'Your profile'}</b>
                    <p>{profile.headline || 'Add a headline so employers know your focus.'}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <b>{profile.completeness}%</b>
                    <p>profile strength</p>
                  </div>
                </div>
                <ul className="risk-list" aria-label="Application snapshot checklist">
                  <li className={profile.resumePath ? 'ok' : 'warning'}>
                    {profile.resumePath ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
                    {profile.resumePath ? 'Resume attached from your profile' : 'No resume on file. You can still apply, but employers expect one.'}
                  </li>
                  <li className={profile.bestTypingWpm ? 'ok' : 'warning'}>
                    {profile.bestTypingWpm ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
                    {profile.bestTypingWpm ? `Typing score: ${profile.bestTypingWpm} WPM` : 'No typing score yet. Some roles require one.'}
                  </li>
                  <li>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    {profile.languages.length} language{profile.languages.length === 1 ? '' : 's'} and {profile.skills.length} skill
                    {profile.skills.length === 1 ? '' : 's'} included
                  </li>
                </ul>
                <p className="small-text">
                  A snapshot of your profile, resume reference and typing score is saved with this application. Later profile edits do
                  not change what the employer sees.
                </p>
              </>
            )
          ) : step === 2 ? (
            <>
              {questions.length === 0 ? (
                <p className="small-text">This employer has no screening questions. Add an optional note below.</p>
              ) : (
                questions.map((question) => (
                  <TextArea
                    key={question.question}
                    label={`${question.question}${question.required ? ' *' : ''}`}
                    value={answers[question.question] ?? ''}
                    maxLength={3000}
                    rows={3}
                    required={question.required}
                    onChange={(e) => setAnswers((current) => ({ ...current, [question.question]: e.target.value }))}
                  />
                ))
              )}
              <TextArea
                label="Note to the employer (optional)"
                value={note}
                maxLength={1000}
                rows={3}
                hint={`${note.length}/1000 characters. Keep it specific and honest.`}
                onChange={(e) => setNote(e.target.value)}
              />
              {missingRequired.length > 0 ? (
                <p className="field-error" role="status">
                  Answer the required question{missingRequired.length === 1 ? '' : 's'} to continue.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="form-card" style={{ padding: 18 }}>
                <b>{jobTitle}</b>
                <p className="small-text" style={{ marginTop: 4 }}>
                  {companyName}
                </p>
                <p className="small-text" style={{ marginTop: 12 }}>
                  {profile?.fullName} · {profile?.headline || 'Candidate'}
                </p>
              </div>
              {questions.length > 0 ? (
                <div>
                  <h3 style={{ fontSize: 14, marginBottom: 8 }}>Screening answers</h3>
                  <div className="stack">
                    {questions.map((question) => (
                      <div key={question.question}>
                        <small className="muted">{question.question}</small>
                        <p style={{ fontSize: 14 }}>{answers[question.question] || '-'}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {note ? (
                <div>
                  <h3 style={{ fontSize: 14, marginBottom: 6 }}>Your note</h3>
                  <p style={{ fontSize: 14 }}>{note}</p>
                </div>
              ) : null}
              <Checkbox
                label="I confirm the information in this application is accurate and complete."
                checked={confirm}
                onChange={(e) => setConfirm(e.currentTarget.checked)}
              />
            </>
          )}
        </div>
      ) : (
        <div className="stack">
          <Alert
            tone="success"
            title="Your application is with the employer"
            description="You can track every status change from your applications page. The employer may message you here."
          />
          <p className="small-text">
            Applications snapshot your profile at the moment you apply. Keep your profile current for future roles.
          </p>
          <Button href={`/candidate/applications/${done.id}`} variant="secondary" wide>
            Open application
          </Button>
        </div>
      )}
    </Modal>
  )
}
