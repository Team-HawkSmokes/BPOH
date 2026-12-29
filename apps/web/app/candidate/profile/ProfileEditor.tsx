'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, Eye, Plus, Save, Trash2, UploadCloud } from 'lucide-react'
import {
  CANDIDATE_LIMITS,
  COMPLETENESS_SECTIONS,
  processTypeLabels,
  type ProcessExperience,
  type ProcessType,
  type WeeklyAvailability,
  type Workspace,
} from '@remotebpo/shared'
import { api, messageOf, uploadFile } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/Field'
import { FileUpload } from '@/components/ui/FileUpload'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Toggle } from '@/components/ui/Toggle'
import { WeeklyAvailabilityGrid } from '@/components/ui/WeeklyAvailabilityGrid'
import { useApi } from '@/lib/use-api'

type Language = { code: string; proficiency: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'native' }
type Education = { institution: string; qualification?: string; field?: string; startYear?: number; endYear?: number }

type Profile = {
  fullName: string
  email: string
  headline: string
  locationCountry: string | null
  locationCity: string | null
  timezone: string | null
  phone: string | null
  languages: Language[]
  skills: string[]
  tools: string[]
  processExperience: ProcessExperience[]
  education: Education[]
  resumePath: string | null
  workspace: Partial<Workspace>
  availability: Partial<WeeklyAvailability>
  preferredShift: string | null
  salaryExpectationMin: number | null
  openToWork: boolean
  completeness: number
  bestTypingWpm: number | null
  bestTypingAccuracy: number | null
}

type Form = Omit<Profile, 'fullName' | 'email' | 'completeness' | 'bestTypingWpm' | 'bestTypingAccuracy' | 'workspace' | 'availability'> & {
  workspace: Workspace
  availability: WeeklyAvailability
}

const STEPS = ['Basics', 'Languages', 'Skills', 'Experience', 'Resume', 'Workspace', 'Availability']

const PROFICIENCIES: Array<Language['proficiency']> = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native']
const COMMON_LANGUAGES = [
  ['en', 'English'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['it', 'Italian'],
  ['nl', 'Dutch'],
  ['pl', 'Polish'],
  ['tr', 'Turkish'],
  ['fil', 'Filipino'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['zh', 'Chinese'],
] as const

const EMPTY_WORKSPACE: Workspace = { quietSpace: false, internetMbps: 0, headset: false, webcam: false, powerBackupHours: 0 }
const EMPTY_AVAILABILITY: WeeklyAvailability = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }

function toForm(profile: Profile): Form {
  return {
    headline: profile.headline ?? '',
    locationCountry: profile.locationCountry,
    locationCity: profile.locationCity,
    timezone: profile.timezone,
    phone: profile.phone,
    languages: profile.languages ?? [],
    skills: profile.skills ?? [],
    tools: profile.tools ?? [],
    processExperience: profile.processExperience ?? [],
    education: (profile.education ?? []) as Education[],
    resumePath: profile.resumePath,
    workspace: { ...EMPTY_WORKSPACE, ...(profile.workspace ?? {}) } as Workspace,
    availability: { ...EMPTY_AVAILABILITY, ...(profile.availability ?? {}) } as WeeklyAvailability,
    preferredShift: profile.preferredShift,
    salaryExpectationMin: profile.salaryExpectationMin,
    openToWork: profile.openToWork,
  }
}

export function ProfileEditor() {
  const { data, loading, error, reload } = useApi<Profile>('candidate/profile')
  const [form, setForm] = useState<Form | null>(null)
  const [step, setStep] = useState(1)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const pending = useRef<Record<string, unknown>>({})
  const saveChain = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    if (data) setForm(toForm(data))
  }, [data])

  const flush = useCallback(() => {
    // Serialize saves so an older, slower request cannot overwrite newer edits.
    saveChain.current = saveChain.current.then(async () => {
      const patch = pending.current
      pending.current = {}
      if (Object.keys(patch).length === 0) return
      setSaveState('saving')
      try {
        const { workspace, ...fields } = patch
        if (Array.isArray(fields.education)) {
          // Rows added with "Add education" but not yet completed are invalid (institution is required).
          fields.education = fields.education.filter((entry) => typeof entry.institution === 'string' && entry.institution.trim() !== '')
        }
        if (Object.keys(fields).length) await api('candidate/profile', { method: 'PATCH', body: fields })
        if (workspace !== undefined) await api('candidate/workspace', { method: 'PUT', body: { workspace } })
        setSaveState(Object.keys(pending.current).length ? 'saving' : 'saved')
        setSaveError(null)
      } catch (err) {
        pending.current = { ...patch, ...pending.current }
        setSaveState('error')
        setSaveError(messageOf(err))
      }
    })
    return saveChain.current
  }, [])

  useEffect(() => {
    const scheduled = timers.current
    return () => {
      scheduled.forEach(clearTimeout)
      scheduled.clear()
      void flush()
    }
  }, [flush])

  function queue(key: string, value: unknown, delay = 700) {
    pending.current[key] = value
    setSaveState('saving')
    const existing = timers.current.get(key)
    if (existing) clearTimeout(existing)
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key)
        void flush()
      }, delay),
    )
  }

  function update<K extends keyof Form>(key: K, value: Form[K], save = true) {
    setForm((current) => (current ? { ...current, [key]: value } : current))
    if (save) queue(key as string, value)
  }

  if (loading && !data) return <p className="small-text">Loading your profile...</p>
  if (error || !data || !form) {
    return (
      <Alert
        tone="error"
        title="We could not load your profile"
        description={error ?? 'Refresh the page and try again.'}
        action={
          <Button size="small" variant="secondary" onClick={reload}>
            Try again
          </Button>
        }
      />
    )
  }

  const sections = COMPLETENESS_SECTIONS
  const preview = {
    headline: form.headline,
    locationCountry: form.locationCountry,
    timezone: form.timezone,
    languages: form.languages,
    skills: form.skills,
    tools: form.tools,
    processExperience: form.processExperience,
    education: form.education,
    resumePath: form.resumePath,
    workspace: form.workspace,
    availability: form.availability,
    bestTypingWpm: data.bestTypingWpm,
  }
  const doneCount = sections.filter((section) => isSectionDone(section.key, preview)).length
  const completeness = Math.round((doneCount / sections.length) * 100)

  return (
    <div className="dash-grid">
      <div className="stack">
        <div className="spread">
          <ol className="progress-steps" aria-label="Profile sections">
            {STEPS.map((label, index) => (
              <li
                key={label}
                className={index + 1 === step ? 'current' : index + 1 < step ? 'done' : undefined}
              >
                <button type="button" className="profile-step" aria-current={index + 1 === step ? 'step' : undefined} onClick={() => { void flush(); setStep(index + 1) }}>
                  <span>{index + 1}</span>{' '}
                  {label}
                </button>
              </li>
            ))}
          </ol>
          <span className="small-text" role="status" aria-live="polite">
            {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'All changes saved' : saveState === 'error' ? 'Save failed' : ''}
          </span>
        </div>

        {saveState === 'error' && saveError ? (
          <Alert tone="error" title="Autosave failed" description={saveError} iconSize={18}
            action={<Button size="small" variant="secondary" onClick={() => void flush()}>Retry save</Button>} />
        ) : null}

        <p className="small-text" aria-live="polite">Step {step} of {STEPS.length}: {STEPS[step - 1]}</p>

        {step === 1 ? (
          <section className="form-card">
            <h2>Basics</h2>
            <p>Recruiters see this first. Be specific about the work you want.</p>
            <div className="form-grid">
              <Field
                label="Headline"
                value={form.headline}
                maxLength={CANDIDATE_LIMITS.headline}
                onChange={(e) => update('headline', e.target.value)}
                hint="For example: Spanish-speaking customer support specialist, 3 years."
                containerClassName="span-2"
              />
              <Field
                label="Phone (optional)"
                type="tel"
                value={form.phone ?? ''}
                onChange={(e) => update('phone', e.target.value)}
                hint="Only shared with employers you apply to."
              />
              <Field
                label="Timezone"
                value={form.timezone ?? ''}
                onChange={(e) => update('timezone', e.target.value)}
                placeholder="Asia/Manila"
                hint="Your availability grid is interpreted in this timezone."
              />
              <Field
                label="Country code"
                value={form.locationCountry ?? ''}
                maxLength={2}
                onChange={(e) => update('locationCountry', e.target.value.toUpperCase())}
                placeholder="PH"
              />
              <Field
                label="City"
                value={form.locationCity ?? ''}
                onChange={(e) => update('locationCity', e.target.value)}
                placeholder="Manila"
              />
              <Select
                label="Preferred shift"
                value={form.preferredShift ?? ''}
                placeholder="No preference"
                options={['Day', 'Evening', 'Night', 'Flexible'].map((shift) => ({ value: shift, label: shift }))}
                onChange={(e) => update('preferredShift', e.target.value || null)}
              />
              <Field
                label="Salary expectation (monthly, USD)"
                type="number"
                min={0}
                value={form.salaryExpectationMin ?? ''}
                onChange={(e) => update('salaryExpectationMin', e.target.value ? Number(e.target.value) : null)}
              />
              <div className="span-2">
                <Toggle
                  checked={form.openToWork}
                  onChange={(checked) => update('openToWork', checked)}
                  label="Open to work"
                  description="Employers can see that you are actively looking. Turn this off to pause recommendations."
                />
              </div>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="form-card">
            <h2>Languages</h2>
            <p>Every role lists the exact language and level required. Add each language you can work in.</p>
            <div className="stack">
              {form.languages.length === 0 ? <p className="small-text">No languages yet. Add at least one.</p> : null}
              {form.languages.map((language, index) => (
                <div key={`${language.code}-${index}`} className="row" style={{ alignItems: 'flex-end' }}>
                  <Select
                    label="Language"
                    value={language.code}
                    options={COMMON_LANGUAGES.map(([value, label]) => ({ value, label }))}
                    onChange={(e) => {
                      const next = [...form.languages]
                      next[index] = { ...language, code: e.target.value }
                      update('languages', next)
                    }}
                  />
                  <Select
                    label="Level"
                    value={language.proficiency}
                    options={PROFICIENCIES.map((level) => ({
                      value: level,
                      label: level === 'native' ? 'Native' : level,
                    }))}
                    onChange={(e) => {
                      const next = [...form.languages]
                      next[index] = { ...language, proficiency: e.target.value as Language['proficiency'] }
                      update('languages', next)
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="small"
                    onClick={() => update('languages', form.languages.filter((_, i) => i !== index))}
                    aria-label={`Remove ${language.code}`}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </Button>
                </div>
              ))}
              <Button
                variant="secondary"
                size="small"
                disabled={form.languages.length >= CANDIDATE_LIMITS.languages}
                onClick={() => update('languages', [...form.languages, { code: 'en', proficiency: 'B2' }])}
              >
                <Plus size={15} aria-hidden="true" /> Add language
              </Button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="form-card">
            <h2>Skills and tools</h2>
            <p>List tools you can use today (Zendesk, Salesforce, Slack) and skills you can prove.</p>
            <div className="stack">
              <TagInput
                label="Skills"
                values={form.skills}
                max={CANDIDATE_LIMITS.skills}
                placeholder="Customer support, order management, QA"
                onChange={(values) => update('skills', values)}
              />
              <TagInput
                label="Tools"
                values={form.tools}
                max={CANDIDATE_LIMITS.tools}
                placeholder="Zendesk, Salesforce, Shopify"
                onChange={(values) => update('tools', values)}
              />
            </div>
          </section>
        ) : null}

        {step === 4 ? (
          <>
            <section className="form-card">
              <h2>Process experience</h2>
              <p>Years of experience by process type. This drives compatibility for every job.</p>
              <div className="stack">
                {form.processExperience.map((entry, index) => (
                  <div key={`${entry.processType}-${index}`} className="row" style={{ alignItems: 'flex-end' }}>
                    <Select
                      label="Process"
                      value={entry.processType}
                      options={Object.entries(processTypeLabels).map(([value, label]) => ({ value, label }))}
                      onChange={(e) => {
                        const next = [...form.processExperience]
                        next[index] = { ...entry, processType: e.target.value as ProcessType }
                        update('processExperience', next)
                      }}
                    />
                    <Field
                      label="Years"
                      type="number"
                      min={0}
                      max={50}
                      step={0.5}
                      value={entry.years}
                      onChange={(e) => {
                        const next = [...form.processExperience]
                        next[index] = { ...entry, years: Number(e.target.value) }
                        update('processExperience', next)
                      }}
                    />
                    <Button
                      variant="ghost"
                      size="small"
                      aria-label={`Remove ${processTypeLabels[entry.processType]}`}
                      onClick={() => update('processExperience', form.processExperience.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={form.processExperience.length >= CANDIDATE_LIMITS.processExperience}
                  onClick={() => update('processExperience', [...form.processExperience, { processType: 'customer_service', years: 1 }])}
                >
                  <Plus size={15} aria-hidden="true" /> Add experience
                </Button>
              </div>
            </section>
            <section className="form-card">
              <h2>Education</h2>
              <p>Optional, but it helps with roles that require a specific qualification.</p>
              <div className="stack">
                {form.education.map((entry, index) => (
                  <div key={index} className="panel-pad" style={{ border: '1px solid var(--color-line)', borderRadius: 10 }}>
                    <div className="form-grid">
                      <Field
                        label="Institution"
                        value={entry.institution}
                        onChange={(e) => {
                          const next = [...form.education]
                          next[index] = { ...entry, institution: e.target.value }
                          update('education', next)
                        }}
                      />
                      <Field
                        label="Qualification"
                        value={entry.qualification ?? ''}
                        onChange={(e) => {
                          const next = [...form.education]
                          next[index] = { ...entry, qualification: e.target.value }
                          update('education', next)
                        }}
                      />
                      <Field
                        label="Field of study"
                        value={entry.field ?? ''}
                        onChange={(e) => {
                          const next = [...form.education]
                          next[index] = { ...entry, field: e.target.value }
                          update('education', next)
                        }}
                      />
                      <Field
                        label="Year completed"
                        type="number"
                        min={1950}
                        max={2100}
                        value={entry.endYear ?? ''}
                        onChange={(e) => {
                          const next = [...form.education]
                          next[index] = { ...entry, endYear: e.target.value ? Number(e.target.value) : undefined }
                          update('education', next)
                        }}
                      />
                    </div>
                    <div className="form-actions">
                      <Button variant="ghost" size="small" onClick={() => update('education', form.education.filter((_, i) => i !== index))}>
                        <Trash2 size={15} aria-hidden="true" /> Remove
                      </Button>
                    </div>
                  </div>
                ))}
                <Button
                  variant="secondary"
                  size="small"
                  disabled={form.education.length >= CANDIDATE_LIMITS.education}
                  onClick={() => update('education', [...form.education, { institution: '' }])}
                >
                  <Plus size={15} aria-hidden="true" /> Add education
                </Button>
              </div>
            </section>
          </>
        ) : null}

        {step === 5 ? (
          <ResumeStep
            path={form.resumePath}
            onUploaded={(path) => {
              setForm((current) => (current ? { ...current, resumePath: path } : current))
              setSaveState('saved')
            }}
          />
        ) : null}

        {step === 6 ? (
          <section className="form-card">
            <h2>Remote workspace</h2>
            <p>Employers require a reliable setup. Be honest: these checks are confirmed during onboarding.</p>
            <div className="form-grid">
              <Field
                label="Download speed (Mbps)"
                type="number"
                min={0}
                value={form.workspace.internetMbps}
                onChange={(e) => update('workspace', { ...form.workspace, internetMbps: Number(e.target.value) })}
              />
              <Field
                label="Power backup (hours)"
                type="number"
                min={0}
                max={24}
                value={form.workspace.powerBackupHours}
                onChange={(e) => update('workspace', { ...form.workspace, powerBackupHours: Number(e.target.value) })}
              />
            </div>
            <div className="stack section-gap">
              <Toggle
                checked={form.workspace.quietSpace}
                onChange={(checked) => update('workspace', { ...form.workspace, quietSpace: checked })}
                label="Quiet, private space"
                description="A room where you can take calls without background noise."
              />
              <Toggle
                checked={form.workspace.headset}
                onChange={(checked) => update('workspace', { ...form.workspace, headset: checked })}
                label="Noise-cancelling headset"
              />
              <Toggle
                checked={form.workspace.webcam}
                onChange={(checked) => update('workspace', { ...form.workspace, webcam: checked })}
                label="Working webcam"
              />
            </div>
          </section>
        ) : null}

        {step === 7 ? (
          <section className="form-card">
            <h2>Weekly availability</h2>
            <p>
              Select the hours you can work in <b>{form.timezone || 'your timezone'}</b>. Employers compare this with their shift.
            </p>
            <WeeklyAvailabilityGrid
              value={form.availability}
              timezone={form.timezone || 'UTC'}
              onChange={(next) => update('availability', next, false)}
            />
            <div className="form-actions">
              <Button
                size="small"
                onClick={async () => {
                  setSaveState('saving')
                  try {
                    await api('candidate/availability', { method: 'PUT', body: { availability: form.availability } })
                    setSaveState('saved')
                  } catch (err) {
                    setSaveState('error')
                    setSaveError(messageOf(err))
                  }
                }}
              >
                <Save size={15} aria-hidden="true" /> Save availability
              </Button>
            </div>
          </section>
        ) : null}

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Button variant="secondary" size="small" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
            <ChevronLeft size={15} aria-hidden="true" /> Back
          </Button>
          <Button
            size="small"
            disabled={step === STEPS.length}
            onClick={() => {
              void flush()
              setStep((s) => Math.min(STEPS.length, s + 1))
            }}
          >
            Next <ChevronRight size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>

      <aside className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>Profile strength</h2>
          </div>
          <div className="panel-pad" style={{ textAlign: 'center' }}>
            <ProgressRing value={completeness} label={`${completeness}% complete`} caption="completed sections" />
            <p className="small-text" style={{ marginTop: 12 }}>
              {sections.filter((section) => !isSectionDone(section.key, preview)).length} sections left. Each section is worth 10%.
            </p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-head">
            <h2>Checklist</h2>
          </div>
          <div className="panel-pad">
            <ul className="risk-list">
              {sections.map((section) => {
                const done = isSectionDone(section.key, preview)
                return (
                  <li key={section.key} className={done ? 'ok' : undefined}>
                    {done ? <CheckCircle2 size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
                    {section.label}
                  </li>
                )
              })}
            </ul>
            <div className="stack section-gap">
              <Button href="/candidate/typing-test" size="small" variant="secondary">
                {data.bestTypingWpm ? `Typing: ${data.bestTypingWpm} WPM` : 'Take the typing test'}
              </Button>
              <Button href={`/candidate/settings`} size="small" variant="ghost">
                Privacy and account settings
              </Button>
            </div>
          </div>
        </section>
      </aside>
    </div>
  )
}

function isSectionDone(key: string, profile: Record<string, unknown>): boolean {
  switch (key) {
    case 'headline':
      return Boolean(profile.headline)
    case 'location':
      return Boolean(profile.locationCountry && profile.timezone)
    case 'languages':
      return Array.isArray(profile.languages) && profile.languages.length > 0
    case 'skills':
      return (Array.isArray(profile.skills) && profile.skills.length > 0) || (Array.isArray(profile.tools) && profile.tools.length > 0)
    case 'experience':
      return Array.isArray(profile.processExperience) && profile.processExperience.length > 0
    case 'education':
      return Array.isArray(profile.education) && profile.education.length > 0
    case 'resume':
      return Boolean(profile.resumePath)
    case 'workspace': {
      const workspace = profile.workspace as Partial<Workspace> | undefined
      return Boolean(workspace && workspace.internetMbps && workspace.quietSpace)
    }
    case 'availability': {
      const availability = profile.availability as Partial<WeeklyAvailability> | undefined
      return Boolean(availability && Object.values(availability).some((hours) => Array.isArray(hours) && hours.length > 0))
    }
    case 'typing':
      return Boolean(profile.bestTypingWpm)
    default:
      return false
  }
}

function TagInput({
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
    if (!value) return
    if (!values.includes(value) && values.length < max) onChange([...values, value])
    setDraft('')
  }
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="tag-input">
        {values.map((value) => (
          <span key={value}>
            {value}
            <button type="button" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}>
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          placeholder={placeholder}
          disabled={values.length >= max}
          aria-label={`Add a ${label.toLowerCase()} item`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault()
              add()
            }
          }}
          onBlur={add}
        />
      </div>
      <small>
        {values.length}/{max}. Press Enter after each item.
      </small>
    </div>
  )
}

function ResumeStep({ path, onUploaded }: { path: string | null; onUploaded: (path: string) => void }) {
  const [file, setFile] = useState<{ name: string; size: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [viewUrl, setViewUrl] = useState<string | null>(null)

  async function upload(picked: File) {
    setBusy(true)
    setError(null)
    try {
      const signed = (await uploadFile(picked, 'candidate/resume/upload-url', {
        maxBytes: 5 * 1024 * 1024,
        mimeTypes: [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
      })) as { path: string }
      await api('candidate/resume/verify', { method: 'POST', body: { path: signed.path } })
      setFile({ name: picked.name, size: picked.size })
      onUploaded(signed.path)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  async function view() {
    try {
      const result = await api<{ signedUrl: string }>('candidate/resume/url')
      setViewUrl(result.signedUrl)
      window.open(result.signedUrl, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(messageOf(err))
    }
  }

  return (
    <section className="form-card">
      <h2>Resume</h2>
      <p>PDF, DOC or DOCX up to 5 MB. The file name is randomised and the contents are checked before saving.</p>
      {error ? <Alert tone="error" title="Could not save the resume" description={error} iconSize={18} /> : null}
      <FileUpload
        label="Upload resume"
        accept={['.pdf', '.doc', '.docx']}
        maxBytes={5 * 1024 * 1024}
        file={file ?? (path ? { name: 'Resume on file', size: 0 } : null)}
        onSelect={upload}
        onRemove={undefined}
        hint="You can replace it at any time. Applications keep the version you applied with."
      />
      {busy ? <p className="small-text">Uploading and verifying...</p> : null}
      {path ? (
        <div className="row section-gap">
          <Button variant="secondary" size="small" onClick={view}>
            <Eye size={15} aria-hidden="true" /> View current resume
          </Button>
          {viewUrl ? <span className="small-text">Opened in a new tab.</span> : null}
        </div>
      ) : null}
      <p className="small-text" style={{ marginTop: 12 }}>
        <UploadCloud size={14} aria-hidden="true" style={{ verticalAlign: -2 }} /> We never share your resume until you apply to a
        role.
      </p>
    </section>
  )
}
