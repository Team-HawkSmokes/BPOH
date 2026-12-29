'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ClipboardCheck, RotateCcw, Timer, Type } from 'lucide-react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Attempt = {
  attemptId: string
  nonce: string
  passage: string
  difficulty: string
  startedAt: string
  durationSeconds: number
}

type Score = {
  wpm: number
  accuracy: number
  correctCharacters: number
  totalCharacters: number
  durationSeconds: number
}

type History = {
  attempts: Array<{ id: string; wpm: number; accuracy: number; valid: boolean; createdAt: string; passagePreview: string }>
  bestWpm: number | null
  bestAccuracy: number | null
}

export function TypingTest() {
  const history = useApi<History>('typing/history')
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [typed, setTyped] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(120)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [score, setScore] = useState<Score | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [pasteWarning, setPasteWarning] = useState(false)
  const submitted = useRef(false)

  const start = useCallback(async () => {
    setBusy(true)
    setError(null)
    setScore(null)
    setTyped('')
    setPasteWarning(false)
    submitted.current = false
    try {
      const result = await api<Attempt>('typing/start?language=en')
      setAttempt(result)
      setStartedAt(Date.now())
      setSecondsLeft(result.durationSeconds)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }, [])

  const submit = useCallback(
    async (value: string) => {
      if (!attempt || submitted.current) return
      submitted.current = true
      setBusy(true)
      setError(null)
      try {
        const result = await api<Score>('typing/submit', {
          method: 'POST',
          body: { attemptId: attempt.attemptId, nonce: attempt.nonce, typed: value },
        })
        setScore(result)
        setAttempt(null)
        history.reload()
      } catch (err) {
        setError(messageOf(err))
      } finally {
        setBusy(false)
      }
    },
    [attempt, history],
  )

  useEffect(() => {
    if (!startedAt || !attempt) return
    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000)
      const left = Math.max(0, attempt.durationSeconds - elapsed)
      setSecondsLeft(left)
      if (left === 0 && !submitted.current) void submit(typed)
    }, 500)
    return () => clearInterval(interval)
  }, [attempt, startedAt, submit, typed])

  const minutes = Math.floor(secondsLeft / 60)
  const seconds = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="dash-grid">
      <div className="stack">
        {error ? <Alert tone="error" title="Typing test problem" description={error} iconSize={18} /> : null}

        {!attempt && !score ? (
          <section className="form-card">
            <h2>Two-minute typing test</h2>
            <p>
              Type the passage as accurately as you can. Your best score is saved to your profile and shown on applications. The
              server checks timing and paste speed, so type naturally.
            </p>
            <ul className="risk-list">
              <li>
                <Timer size={16} aria-hidden="true" /> The test runs for 120 seconds and auto-submits at the end.
              </li>
              <li>
                <Type size={16} aria-hidden="true" /> Accuracy matters as much as speed. Corrections are allowed.
              </li>
              <li>
                <ClipboardCheck size={16} aria-hidden="true" /> Pasting is blocked and impossible speeds are rejected.
              </li>
            </ul>
            <div className="form-actions">
              <Button onClick={start} disabled={busy}>
                {busy ? 'Preparing...' : 'Start typing test'}
              </Button>
            </div>
          </section>
        ) : null}

        {score ? (
          <section className="form-card">
            <h2>Result</h2>
            <p>Saved to your profile. You can retake the test whenever you like; your best score is kept.</p>
            <div className="typing-stats">
              <div>
                <small>Words per minute</small>
                <b>{score.wpm}</b>
              </div>
              <div>
                <small>Accuracy</small>
                <b>{score.accuracy}%</b>
              </div>
              <div>
                <small>Characters</small>
                <b>
                  {score.correctCharacters}/{score.totalCharacters}
                </b>
              </div>
            </div>
            <div className="row">
              <Button onClick={start}>
                <RotateCcw size={15} aria-hidden="true" /> Take it again
              </Button>
              <Button href="/candidate/profile" variant="secondary">
                Back to profile
              </Button>
            </div>
          </section>
        ) : null}

        {attempt ? (
          <section className="form-card">
            <div className="spread">
              <h2>Type the passage</h2>
              <div className="badge-row">
                <span className="badge">
                  <Timer size={12} aria-hidden="true" /> {minutes}:{seconds} left
                </span>
                <span className="badge">{attempt.difficulty}</span>
              </div>
            </div>
            <p className="small-text">
              {typed.length} / {attempt.passage.length} characters typed
            </p>
            <div className="typing-passage" aria-label="Passage to type">
              <Passage passage={attempt.passage} typed={typed} />
            </div>
            <label htmlFor="typed" className="sr-only">
              Type the passage here
            </label>
            <textarea
              id="typed"
              className="typing-input"
              value={typed}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => setTyped(e.target.value.slice(0, attempt.passage.length + 200))}
              onPaste={(e) => {
                e.preventDefault()
                setPasteWarning(true)
              }}
            />
            {pasteWarning ? <p className="field-error">Pasting is disabled so the score reflects your typing.</p> : null}
            <div className="form-actions">
              <Button variant="secondary" onClick={() => void submit(typed)} disabled={busy || typed.length < 20}>
                Submit now
              </Button>
            </div>
            <p className="small-text">
              You must type for at least 20 seconds before submitting. The box stops at 200 characters past the passage.
            </p>
          </section>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <h2>Previous attempts</h2>
            <span className="small-text">
              Best: {history.data?.bestWpm ?? '-'} WPM · {history.data?.bestAccuracy ?? '-'}% accuracy
            </span>
          </div>
          <div className="panel-pad">
            {history.loading && !history.data ? (
              <p className="small-text">Loading attempts...</p>
            ) : history.error ? (
              <ErrorState title="Could not load history" description={history.error} />
            ) : (history.data?.attempts.length ?? 0) === 0 ? (
              <EmptyState title="No attempts yet" description="Your first completed test will appear here." />
            ) : (
              <div className="dash-list">
                {history.data!.attempts.map((entry) => (
                  <div key={entry.id} className="dash-item">
                    <div>
                      <b>
                        {entry.wpm} WPM · {entry.accuracy}% accuracy
                      </b>
                      <small>
                        {formatDate(entry.createdAt)} · {entry.valid ? 'Valid' : 'Rejected'} · {entry.passagePreview}...
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>Why we test</h2>
          </div>
          <div className="panel-pad">
            <p className="small-text">
              Typing speed is a real requirement in chat and back-office BPO work. A verified score helps employers compare
              candidates fairly and helps you avoid roles where you would struggle.
            </p>
          </div>
        </section>
      </aside>
    </div>
  )
}

function Passage({ passage, typed }: { passage: string; typed: string }) {
  const index = typed.length
  return (
    <>
      <strong>{typed.substring(0, Math.min(index, passage.length))}</strong>
      <em>{passage.substring(index, index + 1)}</em>
      {passage.substring(index + 1)}
    </>
  )
}
