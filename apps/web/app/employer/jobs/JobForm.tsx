'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Save,
  Send,
  Trash2,
} from 'lucide-react'
import {
  JOB_LIMITS,
  experienceLevelLabels,
  processTypeLabels,
  workModeLabels,
  type ProcessType,
  type ScreeningQuestion,
  type WorkMode,
  type WorkspaceRequirements,
} from '@remotebpo/shared'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Checkbox, Field, Select, TextArea } from '@/components/ui/Field'
import { Stepper } from '@/components/ui/Stepper'
import { Toggle } from '@/components/ui/Toggle'

type Language = { code: string; minProficiency: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'native' }

type Job = {
  id?: string
  status?: string
  title: string
  processType: ProcessType
  workMode: WorkMode
  experienceLevel: string
  requiredLanguages: Language[]
  tools: string[]
  minTypingWpm: number | null
  shiftLabel: string
  shiftStart: string
  shiftEnd: string
  timezone: string
  scheduleType: string
  salaryMin: number | null
  salaryMax: number | null
  currency: string
  workspaceRequirements: WorkspaceRequirements
  description: string
  responsibilities: string[]
  requirements: string[]
  benefits: string[]
  screeningQuestions: ScreeningQuestion[]
  moderationSignals?: Array<{ code: string; label: string; severity: 'info' | 'warning' | 'high' }>
  missingForPublish?: string[]
}

const EMPTY: Job = {
  title: '',
  processType: 'customer_service',
  workMode: 'voice',
  experienceLevel: 'entry',
  requiredLanguages: [{ code: 'en', minProficiency: 'B2' }],
  tools: [],
  minTypingWpm: null,
  shiftLabel: '',
  shiftStart: '',
  shiftEnd: '',
  timezone: '',
  scheduleType: '',
  salaryMin: null,
  salaryMax: null,
  currency: 'USD',
  workspaceRequirements: { quietSpace: true, minMbps: 5, headset: true, webcam: false, powerBackupHours: 0 },
  description: '',
  responsibilities: [],
  requirements: [],
  benefits: [],
  screeningQuestions: [],
}

const STEPS = ['Role', 'Requirements', 'Schedule and pay', 'Workspace', 'Screening']

const PROFICIENCIES: Language['minProficiency'][] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native']

const LANGUAGE_CODES = [
  ['en', 'English'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['fil', 'Filipino'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
] as const

export function JobForm({ jobId }: { jobId?: string }) {
  const router = useRouter()
  const [job, setJob] = useState<Job>(EMPTY)
  const [id, setId] = useState<string | undefined>(jobId)
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(Boolean(jobId))
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const pending = useRef<Record<string, unknown>>({})
  const jobRef = useRef<Job>(EMPTY)
  jobRef.current = job

  useEffect(() => {
    if (!jobId) return
    api<Job>(`employer/jobs/${jobId}`)
      .then((data) => {
        setJob({
          ...EMPTY,
          ...data,
          requiredLanguages: data.requiredLanguages ?? [],
          tools: data.tools ?? [],
          responsibilities: data.responsibilities ?? [],
          requirements: data.requirements ?? [],
          benefits: data.benefits ?? [],
          screeningQuestions: data.screeningQuestions ?? [],
          workspaceRequirements: { ...EMPTY.workspaceRequirements, ...(data.workspaceRequirements ?? {}) },
          shiftStart: data.shiftStart?.slice(0, 5) ?? '',
          shiftEnd: data.shiftEnd?.slice(0, 5) ?? '',
          shiftLabel: data.shiftLabel ?? '',
          timezone: data.timezone ?? '',
          scheduleType: data.scheduleType ?? '',
          minTypingWpm: data.minTypingWpm ?? null,
        })
        setId(data.id)
      })
      .catch((err) => setError(messageOf(err)))
      .finally(() => setLoading(false))
  }, [jobId])

  const flush = useCallback(async () => {
    const patch = pending.current
    pending.current = {}
    if (Object.keys(patch).length === 0 || !id) return
    setSaveState('saving')
    try {
      await api(`employer/jobs/${id}`, { method: 'PATCH', body: sanitizePatch(patch) })
      setSaveState('saved')
    } catch (err) {
      setSaveState('error')
      setError(messageOf(err))
    }
  }, [id])

  function update<K extends keyof Job>(key: K, value: Job[K], delay = 700) {
    setJob((current) => ({ ...current, [key]: value }))
    if (!id) return
    pending.current[key as string] = value
    setSaveState('saving')
    const existing = timers.current.get(key as string)
    if (existing) clearTimeout(existing)
    timers.current.set(
      key as string,
      setTimeout(() => {
        timers.current.delete(key as string)
        void flush()
      }, delay),
    )
  }

  async function saveDraft() {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (!id) {
        const created = await api<Job>('employer/jobs', { method: 'POST', body: normalize(job) })
        setId(created.id)
        setNotice('Draft created. Changes now autosave.')
        router.replace(`/employer/jobs/${created.id}`)
      } else {
        await flush()
        await api(`employer/jobs/${id}`, { method: 'PATCH', body: normalize(job) })
        setNotice('Draft saved.')
        setSaveState('saved')
      }
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function lifecycle(action: 'publish' | 'pause' | 'close' | 'reopen') {
    if (!id) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const result = await api<Job>(`employer/jobs/${id}/lifecycle`, { method: 'POST', body: { action } })
      setJob((current) => ({ ...current, status: result.status }))
      setNotice(
        action === 'publish'
          ? 'Your job is live. Candidates can now find and apply to it.'
          : action === 'pause'
            ? 'The job is paused and hidden from search.'
            : action === 'close'
              ? 'The job is closed to new applications.'
              : 'The job is back in draft. Edit it and publish again when ready.',
      )
      router.refresh()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function duplicate() {
    if (!id) return
    setBusy(true)
    try {
      const created = await api<Job>(`employer/jobs/${id}/duplicate`, { method: 'POST' })
      router.push(`/employer/jobs/${created.id}`)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="small-text">Loading job...</p>
  const editable = !job.status || job.status === 'draft'
  const formatted = { ...job, id, status: job.status ?? 'draft' }

  return (
    <div className="dash-grid">
      <div className="stack">
        {error ? <Alert tone="error" title="Something went wrong" description={error} iconSize={18} /> : null}
        {notice ? <Alert tone="success" title={notice} /> : null}
        {!editable ? (
          <Alert
            tone="warn"
            title={`This job is ${formatted.status}`}
            description="Reopen it to edit the details. Published jobs keep their candidate-facing snapshot."
          />
        ) : null}
        {job.moderationSignals && job.moderationSignals.length > 0 ? (
          <Alert
            tone="warn"
            icon={AlertTriangle}
            title="This listing needs a moderation review"
            description={
              <ul style={{ marginTop: 6 }}>
                {job.moderationSignals.map((signal) => (
                  <li key={signal.code}>
                    {signal.label} ({signal.severity})
                  </li>
                ))}
              </ul>
            }
          />
        ) : null}

        <div className="spread">
          <Stepper steps={STEPS} current={step} label="Job form progress" />
          <span className="small-text" role="status" aria-live="polite">
            {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : ''}
          </span>
        </div>

        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
          {step === 1 ? (
            <section className="form-card">
              <h2>Role</h2>
              <p>What the job is called and how it is delivered. Be concrete about the process.</p>
              <div className="form-grid">
                <Field
                  label="Job title"
                  value={job.title}
                  maxLength={JOB_LIMITS.title}
                  required
                  containerClassName="span-2"
                  placeholder="Spanish-speaking customer support specialist"
                  onChange={(e) => update('title', e.target.value)}
                />
                <Select
                  label="Process type"
                  value={job.processType}
                  options={Object.entries(processTypeLabels).map(([value, label]) => ({ value, label }))}
                  onChange={(e) => update('processType', e.target.value as ProcessType)}
                />
                <Select
                  label="Work mode"
                  value={job.workMode}
                  options={Object.entries(workModeLabels).map(([value, label]) => ({ value, label }))}
                  onChange={(e) => update('workMode', e.target.value as WorkMode)}
                />
                <Select
                  label="Experience level"
                  value={job.experienceLevel}
                  options={Object.entries(experienceLevelLabels).map(([value, label]) => ({ value, label }))}
                  onChange={(e) => update('experienceLevel', e.target.value)}
                />
                <Field
                  label="Shift label (optional)"
                  value={job.shiftLabel}
                  placeholder="Mon-Fri, 9am-6pm PHT"
                  hint="Shown on the job card when set."
                  onChange={(e) => update('shiftLabel', e.target.value)}
                />
                <TextArea
                  label="Role description"
                  value={job.description}
                  maxLength={JOB_LIMITS.description}
                  rows={6}
                  required
                  containerClassName="span-2"
                  hint="Describe the product, the customers and what a normal day looks like."
                  onChange={(e) => update('description', e.target.value)}
                />
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="form-card">
              <h2>Requirements</h2>
              <p>Language, tools, typing and the concrete requirements candidates are screened against.</p>
              <h3 style={{ fontSize: 15, margin: '10px 0 8px' }}>Languages</h3>
              <div className="stack">
                {job.requiredLanguages.map((language, index) => (
                  <div key={`${language.code}-${index}`} className="row" style={{ alignItems: 'flex-end' }}>
                    <Select
                      label="Language"
                      value={language.code}
                      options={LANGUAGE_CODES.map(([value, label]) => ({ value, label }))}
                      onChange={(e) => {
                        const next = [...job.requiredLanguages]
                        next[index] = { ...language, code: e.target.value }
                        update('requiredLanguages', next)
                      }}
                    />
                    <Select
                      label="Minimum level"
                      value={language.minProficiency}
                      options={PROFICIENCIES.map((level) => ({ value: level, label: level === 'native' ? 'Native' : level }))}
                      onChange={(e) => {
                        const next = [...job.requiredLanguages]
                        next[index] = { ...language, minProficiency: e.target.value as Language['minProficiency'] }
                        update('requiredLanguages', next)
                      }}
                    />
                    <Button
                      variant="ghost"
                      size="small"
                      aria-label={`Remove ${language.code}`}
                      onClick={() => update('requiredLanguages', job.requiredLanguages.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={job.requiredLanguages.length >= JOB_LIMITS.languages}
                  onClick={() =>
                    update('requiredLanguages', [...job.requiredLanguages, { code: 'en', minProficiency: 'B2' }])
                  }
                >
                  <Plus size={15} aria-hidden="true" /> Add language
                </Button>
              </div>

              <div className="form-grid" style={{ marginTop: 20 }}>
                <Field
                  label="Minimum typing speed (WPM)"
                  type="number"
                  min={0}
                  max={200}
                  value={job.minTypingWpm ?? ''}
                  onChange={(e) => update('minTypingWpm', e.target.value ? Number(e.target.value) : null)}
                />
                <Field
                  label="Tools (comma separated)"
                  value={job.tools.join(', ')}
                  placeholder="Zendesk, Shopify, Slack"
                  onChange={(e) =>
                    update(
                      'tools',
                      e.target.value
                        .split(',')
                        .map((tool) => tool.trim())
                        .filter(Boolean)
                        .slice(0, JOB_LIMITS.tools),
                    )
                  }
                />
              </div>

              <div className="stack section-gap">
                <ListEditor
                  label="Responsibilities"
                  values={job.responsibilities}
                  max={JOB_LIMITS.listItems}
                  placeholder="Handle inbound chat and email for Spanish-speaking customers"
                  onChange={(values) => update('responsibilities', values)}
                />
                <ListEditor
                  label="Requirements"
                  values={job.requirements}
                  max={JOB_LIMITS.listItems}
                  placeholder="Spanish C1 or above, 1 year of chat support"
                  onChange={(values) => update('requirements', values)}
                />
                <ListEditor
                  label="Benefits"
                  values={job.benefits}
                  max={JOB_LIMITS.listItems}
                  placeholder="Paid training, equipment stipend, 20 days PTO"
                  onChange={(values) => update('benefits', values)}
                />
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section className="form-card">
              <h2>Schedule and pay</h2>
              <p>Exact shift and timezone. Candidates compare this with their availability.</p>
              <div className="form-grid">
                <Field
                  label="Shift start"
                  type="time"
                  value={job.shiftStart}
                  onChange={(e) => update('shiftStart', e.target.value)}
                />
                <Field label="Shift end" type="time" value={job.shiftEnd} onChange={(e) => update('shiftEnd', e.target.value)} />
                <Field
                  label="Timezone"
                  value={job.timezone}
                  placeholder="Asia/Manila"
                  required
                  onChange={(e) => update('timezone', e.target.value)}
                />
                <Field
                  label="Schedule type"
                  value={job.scheduleType}
                  placeholder="Full time, rotating weekends"
                  onChange={(e) => update('scheduleType', e.target.value)}
                />
                <Field
                  label="Monthly pay minimum"
                  type="number"
                  min={0}
                  value={job.salaryMin ?? ''}
                  onChange={(e) => update('salaryMin', e.target.value ? Number(e.target.value) : null)}
                />
                <Field
                  label="Monthly pay maximum"
                  type="number"
                  min={0}
                  value={job.salaryMax ?? ''}
                  onChange={(e) => update('salaryMax', e.target.value ? Number(e.target.value) : null)}
                />
                <Select
                  label="Currency"
                  value={job.currency}
                  options={['USD', 'EUR', 'GBP', 'PHP', 'INR', 'BRL', 'MXN', 'COP'].map((code) => ({ value: code, label: code }))}
                  onChange={(e) => update('currency', e.target.value)}
                />
              </div>
              <p className="small-text section-gap">
                Pay ranges are shown on the listing. Listings without a range are allowed but attract fewer qualified applicants.
              </p>
            </section>
          ) : null}

          {step === 4 ? (
            <section className="form-card">
              <h2>Remote workspace</h2>
              <p>Only list requirements you actually enforce. Candidates self-certify; you confirm during onboarding.</p>
              <div className="form-grid">
                <Field
                  label="Minimum download speed (Mbps)"
                  type="number"
                  min={0}
                  value={job.workspaceRequirements.minMbps}
                  onChange={(e) => update('workspaceRequirements', { ...job.workspaceRequirements, minMbps: Number(e.target.value) })}
                />
                <Field
                  label="Power backup (hours)"
                  type="number"
                  min={0}
                  max={24}
                  value={job.workspaceRequirements.powerBackupHours}
                  onChange={(e) =>
                    update('workspaceRequirements', { ...job.workspaceRequirements, powerBackupHours: Number(e.target.value) })
                  }
                />
              </div>
              <div className="stack section-gap">
                <Toggle
                  checked={job.workspaceRequirements.quietSpace}
                  onChange={(checked) => update('workspaceRequirements', { ...job.workspaceRequirements, quietSpace: checked })}
                  label="Quiet, private space"
                />
                <Toggle
                  checked={job.workspaceRequirements.headset}
                  onChange={(checked) => update('workspaceRequirements', { ...job.workspaceRequirements, headset: checked })}
                  label="Noise-cancelling headset"
                />
                <Toggle
                  checked={job.workspaceRequirements.webcam}
                  onChange={(checked) => update('workspaceRequirements', { ...job.workspaceRequirements, webcam: checked })}
                  label="Working webcam"
                />
              </div>
            </section>
          ) : null}

          {step === 5 ? (
            <section className="form-card">
              <h2>Screening questions</h2>
              <p>Up to {JOB_LIMITS.screeningQuestions} questions. Required questions must be answered before applying.</p>
              <div className="stack">
                {job.screeningQuestions.map((question, index) => (
                  <div key={index} className="panel-pad" style={{ border: '1px solid var(--color-line)', borderRadius: 10 }}>
                    <Field
                      label={`Question ${index + 1}`}
                      value={question.question}
                      maxLength={500}
                      onChange={(e) => {
                        const next = [...job.screeningQuestions]
                        next[index] = { ...question, question: e.target.value }
                        update('screeningQuestions', next)
                      }}
                    />
                    <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
                      <Checkbox
                        label="Required"
                        checked={question.required}
                        onChange={(e) => {
                          const next = [...job.screeningQuestions]
                          next[index] = { ...question, required: e.currentTarget.checked }
                          update('screeningQuestions', next)
                        }}
                      />
                      <Button
                        variant="ghost"
                        size="small"
                        onClick={() => update('screeningQuestions', job.screeningQuestions.filter((_, i) => i !== index))}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Remove
                      </Button>
                    </div>
                  </div>
                ))}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={job.screeningQuestions.length >= JOB_LIMITS.screeningQuestions}
                  onClick={() => update('screeningQuestions', [...job.screeningQuestions, { question: '', required: false }])}
                >
                  <Plus size={15} aria-hidden="true" /> Add question
                </Button>
              </div>
            </section>
          ) : null}
        </fieldset>

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Button variant="secondary" size="small" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
            <ChevronLeft size={15} aria-hidden="true" /> Back
          </Button>
          <div className="row">
            <Button variant="secondary" size="small" onClick={saveDraft} disabled={busy || !job.title.trim()}>
              <Save size={15} aria-hidden="true" /> {id ? 'Save draft' : 'Create draft'}
            </Button>
            <Button size="small" disabled={step === STEPS.length} onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}>
              Next <ChevronRight size={15} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>Publish checklist</h2>
          </div>
          <div className="panel-pad stack">
            {formatted.missingForPublish && formatted.missingForPublish.length > 0 ? (
              <ul className="risk-list">
                {formatted.missingForPublish.map((item) => (
                  <li key={item}>
                    <AlertTriangle size={15} aria-hidden="true" /> {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small-text">
                <CheckCircle2 size={15} aria-hidden="true" style={{ verticalAlign: -2, color: 'var(--color-green-text)' }} /> The
                required fields look complete. Save the draft, then publish.
              </p>
            )}
            <Button onClick={() => lifecycle('publish')} disabled={!id || busy || !editable}>
              <Send size={15} aria-hidden="true" /> Publish job
            </Button>
            {formatted.status === 'published' ? (
              <Button variant="secondary" onClick={() => lifecycle('pause')} disabled={busy}>
                Pause job
              </Button>
            ) : null}
            {formatted.status === 'paused' ? (
              <Button variant="secondary" onClick={() => lifecycle('publish')} disabled={busy}>
                Resume job
              </Button>
            ) : null}
            {formatted.status === 'published' || formatted.status === 'paused' ? (
              <Button variant="secondary" onClick={() => lifecycle('close')} disabled={busy}>
                Close job
              </Button>
            ) : null}
            {formatted.status === 'closed' ? (
              <Button variant="secondary" onClick={() => lifecycle('reopen')} disabled={busy}>
                Reopen as draft
              </Button>
            ) : null}
            {id ? (
              <Button variant="ghost" onClick={duplicate} disabled={busy}>
                <Copy size={15} aria-hidden="true" /> Duplicate as new draft
              </Button>
            ) : null}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Trust rules</h2>
          </div>
          <div className="panel-pad">
            <p className="small-text">
              Never ask candidates for fees, deposits or bank details. Listings that mention application or training fees are
              flagged for moderation and may be removed.
            </p>
          </div>
        </section>
      </aside>
    </div>
  )
}

/**
 * Autosave patches are built from live form state, so they can contain rows the user has not
 * finished yet (a screening question with no text, an empty list item). The API validates those
 * and would reject the whole patch, so drop incomplete rows before sending.
 */
function sanitizePatch(patch: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...patch }
  if (Array.isArray(next.screeningQuestions)) {
    next.screeningQuestions = (next.screeningQuestions as Array<{ question: string }>).filter((q) => q.question.trim())
  }
  for (const key of ['tools', 'responsibilities', 'requirements', 'benefits']) {
    const value = next[key]
    if (Array.isArray(value)) next[key] = (value as unknown[]).filter((item) => typeof item === 'string' && item.trim() !== '')
  }
  return next
}

function normalize(job: Job) {
  const strip = (value: string) => (value.trim() ? value.trim() : undefined)
  return {
    title: job.title.trim(),
    processType: job.processType,
    workMode: job.workMode,
    experienceLevel: job.experienceLevel,
    requiredLanguages: job.requiredLanguages,
    tools: job.tools,
    minTypingWpm: job.minTypingWpm ?? undefined,
    shiftLabel: strip(job.shiftLabel),
    shiftStart: strip(job.shiftStart),
    shiftEnd: strip(job.shiftEnd),
    timezone: strip(job.timezone),
    scheduleType: strip(job.scheduleType),
    salaryMin: job.salaryMin ?? undefined,
    salaryMax: job.salaryMax ?? undefined,
    currency: job.currency,
    workspaceRequirements: job.workspaceRequirements,
    description: job.description,
    responsibilities: job.responsibilities.filter(Boolean),
    requirements: job.requirements.filter(Boolean),
    benefits: job.benefits.filter(Boolean),
    screeningQuestions: job.screeningQuestions.filter((question) => question.question.trim()),
  }
}

function ListEditor({
  label,
  values,
  max,
  placeholder,
  onChange,
}: {
  label: string
  values: string[]
  max: number
  placeholder: string
  onChange: (values: string[]) => void
}) {
  const [draft, setDraft] = useState('')
  function add() {
    const value = draft.trim()
    if (!value || values.length >= max) return
    onChange([...values, value])
    setDraft('')
  }
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {values.length > 0 ? (
        <ul className="risk-list" style={{ marginBottom: 8 }}>
          {values.map((value, index) => (
            <li key={`${value}-${index}`} style={{ justifyContent: 'space-between' }}>
              <span>{value}</span>
              <button
                type="button"
                className="text-button"
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="inline-form">
        <label htmlFor={`${label}-new`} className="sr-only">
          Add to {label}
        </label>
        <input
          id={`${label}-new`}
          className="input"
          value={draft}
          placeholder={placeholder}
          maxLength={JOB_LIMITS.listItem}
          disabled={values.length >= max}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
        />
        <Button type="button" variant="secondary" size="small" onClick={add} disabled={values.length >= max || !draft.trim()}>
          Add
        </Button>
      </div>
      <small>{values.length}/{max}</small>
    </div>
  )
}
