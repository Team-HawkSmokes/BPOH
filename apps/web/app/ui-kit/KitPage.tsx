'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  CheckCircle2,
  Filter,
  Flag,
  Inbox,
  ShieldCheck,
  Star,
  Users,
  Wifi,
} from 'lucide-react'
import { applicationStatusSchema } from '@remotebpo/shared'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Checkbox,
  CompanyCard,
  CompanyLogo,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  FileUpload,
  FilterPanel,
  JobCard,
  KanbanCard,
  KanbanColumn,
  MetricCard,
  MobileFilterPanel,
  Modal,
  Pagination,
  PrimaryMetricCard,
  ProgressRing,
  RatingInput,
  RatingStars,
  RemoteBadge,
  Select,
  SkeletonCard,
  StatusChip,
  Stepper,
  TabPanel,
  Tabs,
  TextArea,
  Toggle,
  VerifiedBadge,
  WeeklyAvailabilityGrid,
  useToast,
  type DataTableColumn,
  type FilterSelection,
  type SalaryRange,
} from '@/components/ui'
import {
  KIT_COMPANIES,
  KIT_EXTRA_SWATCHES,
  KIT_FILTER_GROUPS,
  KIT_JOBS,
  KIT_PIPELINE,
  KIT_SWATCHES,
  KIT_VERIFICATIONS,
  kitAvailability,
  type KitVerificationRow,
} from './fixtures'

const APPLY_STEPS = ['Profile', 'Questions', 'Review']
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

const VERIFICATION_COLUMNS: Array<DataTableColumn<KitVerificationRow>> = [
  {
    key: 'company',
    header: 'Company',
    cell: (r) => (
      <div className="company-cell">
        <CompanyLogo name={r.company} size="small" />
        <span>
          <b>{r.company}</b>
          <small>{r.country} · BPO Services</small>
        </span>
      </div>
    ),
  },
  { key: 'submitted', header: 'Submitted', cell: (r) => r.submitted },
  {
    key: 'documents',
    header: 'Documents',
    cell: (r) => <span className={r.documentsComplete ? 'success-text' : 'warning-text'}>{r.documents}</span>,
  },
  {
    key: 'risk',
    header: 'Risk signals',
    cell: (r) =>
      r.risk ? (
        <Badge tone="featured">
          <Flag size={11} aria-hidden="true" /> {r.risk}
        </Badge>
      ) : (
        <Badge tone="success">No signals</Badge>
      ),
  },
  { key: 'reviewer', header: 'Reviewer', cell: (r) => r.reviewer },
  {
    key: 'action',
    header: 'Action',
    srOnlyHeader: true,
    cell: (r) => (
      <Button href={`/admin/verifications/${r.id}`} variant="secondary" size="small" aria-label={`Review ${r.company}`}>
        Review
      </Button>
    ),
  },
]

export function KitPage({ page }: { page: number }) {
  const toast = useToast()

  // Fields & controls
  const [alerts, setAlerts] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('short')
  const [process, setProcess] = useState('customer_service')

  // Cards
  const [saved, setSaved] = useState<Record<string, boolean>>({ 'kit-job-2': true })

  // Navigation & data
  const [tab, setTab] = useState('pending')
  const [step, setStep] = useState(1)

  // Overlays
  const [modalOpen, setModalOpen] = useState(false)
  const [modalStep, setModalStep] = useState(1)
  const [consent, setConsent] = useState(true)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filters, setFilters] = useState<FilterSelection>({ process: ['customer_service'] })
  const [salary, setSalary] = useState<SalaryRange>({ min: '', max: '' })

  // Forms
  const [shift, setShift] = useState('')
  const [shiftError, setShiftError] = useState<string | undefined>()
  const [resume, setResume] = useState<{ name: string; size: number } | null>(null)
  const [availability, setAvailability] = useState(kitAvailability)
  const [rating, setRating] = useState<number | null>(4)
  const [newsletter, setNewsletter] = useState(false)

  const filterCount = Object.values(filters).reduce((n, v) => n + v.length, 0)
  const resultCount = 146 - filterCount * 9
  const rowsForTab = KIT_VERIFICATIONS.filter((r) =>
    tab === 'pending' ? r.reviewer === 'Unassigned' : tab === 'under_review' ? r.reviewer !== 'Unassigned' : false,
  )

  const clearFilters = () => {
    setFilters({})
    setSalary({ min: '', max: '' })
  }

  return (
    <div className="kit-page">
      <div className="kit-intro">
        <Badge tone="remote">DESIGN SYSTEM · v1.1</Badge>
        <h1>RemoteBPO Hub UI Kit</h1>
        <p>A practical, accessible component foundation for a trust-first hiring marketplace.</p>
      </div>

      {/* ---------------- Sections reproduced from the design export ---------------- */}
      <section className="kit-section" aria-labelledby="kit-colors">
        <h2 id="kit-colors">Color system</h2>
        <div className="swatches">
          {KIT_SWATCHES.map(([label, hex]) => (
            <div className="swatch" key={label}>
              <span style={{ background: hex }} />
              <b>{label}</b>
              <small>{hex}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="kit-section kit-grid" aria-label="Typography and buttons">
        <div>
          <h2>Typography</h2>
          <div className="type-samples">
            <h1>Heading one</h1>
            <h2>Heading two</h2>
            <h3>Heading three</h3>
            <p>Body text is optimized for clear reading across devices.</p>
            <small>Caption and supporting information</small>
          </div>
        </div>
        <div>
          <h2>Buttons</h2>
          <div className="component-stack">
            <Button onClick={() => toast.show({ title: 'Primary action', description: 'Lime background, ink text.' })}>
              Primary action
            </Button>
            <Button variant="secondary" onClick={() => toast.show({ title: 'Secondary action', tone: 'info' })}>
              Secondary action
            </Button>
            <Button variant="ghost" onClick={() => toast.show({ title: 'Ghost action', tone: 'info' })}>
              Ghost action
            </Button>
            <Button variant="destructive" onClick={() => toast.show({ title: 'Report flow opens here', tone: 'warn' })}>
              <Flag size={17} aria-hidden="true" /> Report
            </Button>
            <Button disabled>Disabled</Button>
          </div>
        </div>
      </section>

      <section className="kit-section kit-grid" aria-label="Fields, controls, badges and states">
        <div>
          <h2>Fields &amp; controls</h2>
          <div className="component-stack wide-components">
            <Field
              label="Email address"
              type="email"
              placeholder="name@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
            />
            <Field
              label="Password"
              type="text"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              error={password.length < 10 ? 'Use at least 10 characters.' : undefined}
              hint="Strong password"
            />
            <Select
              label="Process type"
              value={process}
              onChange={(e) => setProcess(e.currentTarget.value)}
              options={[
                { value: 'customer_service', label: 'Customer service' },
                { value: 'tech_support', label: 'Technical support' },
                { value: 'data_entry', label: 'Data entry' },
              ]}
            />
            <Toggle checked={alerts} onChange={setAlerts} label="Email job alerts" description="Recommended matches once a day" />
          </div>
        </div>
        <div>
          <h2>Badges &amp; states</h2>
          <div className="badge-showcase">
            <VerifiedBadge />
            <Badge tone="featured">
              <Star size={12} aria-hidden="true" /> Featured
            </Badge>
            <RemoteBadge />
            <Badge tone="process">Voice</Badge>
            <Badge>Non-Voice</Badge>
            {applicationStatusSchema.options
              .filter((s) => s !== 'withdrawn' && s !== 'hired')
              .map((s) => (
                <StatusChip key={s} status={s} />
              ))}
          </div>
          <Alert tone="success" title="Changes saved" description="Your profile was updated successfully." />
          <Alert tone="error" title="Something went wrong" description="Check your connection and try again." />
        </div>
      </section>

      <section className="kit-section" aria-labelledby="kit-states">
        <h2 id="kit-states">Loading, empty &amp; recovery states</h2>
        <div className="state-grid">
          <SkeletonCard label="Loading jobs" />
          <EmptyState
            title="No jobs match these filters"
            description="Try removing a filter or broadening your search."
            action={
              <Button variant="secondary" size="small" onClick={() => toast.show({ title: 'Filters cleared', tone: 'info' })}>
                Clear filters
              </Button>
            }
          />
          <ErrorState
            variant="offline"
            title="You’re offline"
            description="We’ll reconnect and save your progress automatically."
            action={
              <Button variant="secondary" size="small" onClick={() => toast.show({ title: 'Reconnecting…', tone: 'info' })}>
                Try again
              </Button>
            }
          />
        </div>
      </section>

      {/* ---------------- Remaining §4 components (same tokens, same language) ---------------- */}
      <section className="kit-section" aria-labelledby="kit-tokens">
        <h2 id="kit-tokens">Supporting tokens</h2>
        <div className="swatches">
          {KIT_EXTRA_SWATCHES.map(([label, hex]) => (
            <div className="swatch" key={label}>
              <span style={{ background: hex }} />
              <b>{label}</b>
              <small>{hex}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="kit-section" aria-labelledby="kit-cards">
        <h2 id="kit-cards">Job &amp; company cards</h2>
        <div className="kit-cards">
          {KIT_JOBS.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              saved={!!saved[job.id]}
              onToggleSave={(id, next) => {
                setSaved((s) => ({ ...s, [id]: next }))
                toast.show({ title: next ? 'Job saved' : 'Removed from saved jobs' })
              }}
            />
          ))}
        </div>
        <h3 className="kit-sub">Listing variant</h3>
        <JobCard job={KIT_JOBS[0]!} variant="stacked" saved={!!saved['kit-job-1']} onToggleSave={(id, next) => setSaved((s) => ({ ...s, [id]: next }))} />
        <h3 className="kit-sub">Companies</h3>
        <div className="kit-cards">
          {KIT_COMPANIES.map((c) => (
            <CompanyCard key={c.name} company={c} />
          ))}
        </div>
      </section>

      <section className="kit-section" aria-labelledby="kit-nav">
        <h2 id="kit-nav">Navigation &amp; data</h2>
        <h3 className="kit-sub">Tabs + data table</h3>
        <div className="panel">
          <div className="panel-head">
            <Tabs
              idBase="kit-verifications"
              label="Verification status"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'pending', label: 'Pending', count: 2 },
                { id: 'under_review', label: 'Under review', count: 1 },
                { id: 'resolved', label: 'Resolved' },
              ]}
            />
          </div>
          <TabPanel idBase="kit-verifications" id={tab}>
            <DataTable
              caption="Company verification queue"
              columns={VERIFICATION_COLUMNS}
              rows={rowsForTab}
              rowKey={(r) => r.id}
              emptyState={
                <EmptyState icon={Inbox} title="Nothing resolved yet" description="Approved and rejected companies appear here." />
              }
            />
          </TabPanel>
        </div>

        <h3 className="kit-sub">Pagination</h3>
        <Pagination page={page} totalPages={12} getHref={(p) => `/ui-kit?page=${p}`} label="Kit pagination" />

        <h3 className="kit-sub">Stepper</h3>
        <div className="panel" style={{ overflow: 'hidden' }}>
          <Stepper steps={APPLY_STEPS} current={step} label="Application progress" />
          <div className="modal-actions">
            <Button variant="secondary" disabled={step === 1} onClick={() => setStep(step - 1)}>
              Back
            </Button>
            <Button disabled={step === APPLY_STEPS.length} onClick={() => setStep(step + 1)}>
              Continue <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </div>
        </div>

        <h3 className="kit-sub">Rings &amp; metrics</h3>
        <div className="kit-row">
          <ProgressRing value={94} size="sm" label="94% match" />
          <ProgressRing value={94} size="md" label="94% job match" caption="job match" />
          <div className="metric-card primary-metric" style={{ minWidth: 260 }}>
            <div>
              <small>Ring on ink</small>
              <h2>72%</h2>
            </div>
            <ProgressRing value={72} size="lg" label="72% profile strength" />
          </div>
        </div>
        <div className="dash-grid" style={{ marginTop: 16 }}>
          <PrimaryMetricCard
            label="Profile strength"
            percent={92}
            detail="Add your typing score to stand out."
            action={{ label: 'Complete profile', href: '/candidate/profile' }}
          />
          <MetricCard label="Active applications" value="7" detail="+2 this week" />
          <MetricCard label="Saved jobs" value="14" detail="3 closing soon" icon={BriefcaseBusiness} />
          <MetricCard label="Flagged for review" value="3" detail="Needs a decision" icon={Flag} iconTone="danger" />
        </div>

        <h3 className="kit-sub">Kanban</h3>
        <div className="kanban">
          {KIT_PIPELINE.map((col) => (
            <KanbanColumn key={col.status} status={col.status} count={col.cards.length}>
              {col.cards.map((card) => (
                <KanbanCard key={card.id} card={card} />
              ))}
            </KanbanColumn>
          ))}
        </div>
      </section>

      <section className="kit-section kit-grid" aria-label="Feedback and overlays">
        <div>
          <h2>Feedback</h2>
          <div className="kit-stack">
            <Alert
              tone="info"
              icon={Bell}
              iconSize={18}
              title="Get new matches in your inbox"
              description="Create an alert for “Customer support · Remote”"
              action={
                <Button variant="secondary" size="small" onClick={() => toast.show({ title: 'Alert created' })}>
                  Create alert
                </Button>
              }
            />
            <Alert tone="success" title="Application sent" description="Track updates from your dashboard." />
            <Alert tone="warn" title="Listing expires in 3 days" description="Extend it to keep receiving applicants." />
            <Alert tone="error" title="Upload failed" description="The file type is not allowed." />
            <div className="component-stack">
              <Button variant="secondary" onClick={() => toast.show({ title: 'Changes saved', description: 'Your profile was updated.' })}>
                <CheckCircle2 size={17} aria-hidden="true" /> Show toast
              </Button>
              <Button variant="secondary" onClick={() => toast.show({ title: 'Could not save', description: 'Try again.', tone: 'error' })}>
                Show error toast
              </Button>
            </div>
          </div>
        </div>
        <div>
          <h2>Overlays</h2>
          <div className="component-stack">
            <Button
              onClick={() => {
                setModalStep(1)
                setModalOpen(true)
              }}
            >
              Open modal
            </Button>
            <Button variant="secondary" onClick={() => setFiltersOpen(true)}>
              <Filter size={18} aria-hidden="true" /> Filters (mobile overlay)
            </Button>
          </div>
          <div style={{ marginTop: 18, maxWidth: 260 }}>
            <FilterPanel
              groups={KIT_FILTER_GROUPS}
              value={filters}
              onChange={setFilters}
              salary={salary}
              onSalaryChange={setSalary}
              onClear={clearFilters}
            />
          </div>
        </div>
      </section>

      <section className="kit-section kit-grid" aria-label="Forms">
        <div>
          <h2>Forms</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!shift) {
                setShiftError('Choose a preferred shift.')
                return
              }
              setShiftError(undefined)
              toast.show({ title: 'Preferences saved' })
            }}
          >
            <Select
              label="Preferred shift"
              placeholder="Select a shift"
              value={shift}
              error={shiftError}
              onChange={(e) => setShift(e.currentTarget.value)}
              options={[
                { value: 'day', label: 'Day shift' },
                { value: 'night', label: 'Night shift' },
                { value: 'rotating', label: 'Rotating' },
              ]}
            />
            <TextArea label="Briefly describe your Zendesk experience" placeholder="I have used Zendesk for..." hint="Optional · 300 characters max" maxLength={300} />
            <Checkbox label="Send me the weekly safety newsletter" checked={newsletter} onChange={(e) => setNewsletter(e.currentTarget.checked)} />
            <div style={{ marginTop: 12 }}>
              <Button type="submit">Save preferences</Button>
            </div>
          </form>
          <div style={{ marginTop: 24 }}>
            <FileUpload
              label="Resume"
              accept={['.pdf', '.doc', '.docx']}
              maxBytes={MAX_UPLOAD_BYTES}
              file={resume}
              onSelect={(f) => setResume({ name: f.name, size: f.size })}
              onRemove={() => setResume(null)}
            />
          </div>
        </div>
        <div>
          <h2>Availability, ratings &amp; people</h2>
          <WeeklyAvailabilityGrid value={availability} onChange={setAvailability} timezone="Asia/Manila" />
          <div style={{ marginTop: 22 }}>
            <RatingInput label="Payment reliability" value={rating} onChange={setRating} />
          </div>
          <div className="kit-row" style={{ marginTop: 14 }}>
            <RatingStars value={4.8} count={128} />
            <RatingStars value={4} showStars={5} />
          </div>
          <div className="kit-row" style={{ marginTop: 18 }}>
            <Avatar name="Alex Morgan" size="sm" />
            <Avatar name="Alex Morgan" />
            <Avatar name="Alex Morgan" size="lg" />
            <CompanyLogo name="Cloudstaff Pro" />
            <CompanyLogo name="NexaCare Solutions" size="large" />
          </div>
        </div>
      </section>

      <section className="kit-section" aria-labelledby="kit-layouts">
        <h2 id="kit-layouts">Layouts</h2>
        <div className="kit-layout-links">
          <Button href="/ui-kit/layouts/public" variant="secondary">
            <ShieldCheck size={17} aria-hidden="true" /> Public layout
          </Button>
          <Button href="/ui-kit/layouts/candidate" variant="secondary">
            <Users size={17} aria-hidden="true" /> Candidate workspace
          </Button>
          <Button href="/ui-kit/layouts/employer" variant="secondary">
            <BarChart3 size={17} aria-hidden="true" /> Employer workspace
          </Button>
          <Button href="/ui-kit/layouts/admin" variant="secondary">
            <Wifi size={17} aria-hidden="true" /> Admin workspace
          </Button>
        </div>
        <p style={{ marginTop: 14, fontSize: 13, color: 'var(--color-muted)' }}>
          Previews use kit fixtures. <Link href="/ui-kit" className="text-button">Back to top</Link>
        </p>
      </section>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        eyebrow="Applying to"
        title="Customer Support Specialist"
        headerExtra={<Stepper steps={APPLY_STEPS} current={modalStep} label="Application progress" />}
        actions={
          <>
            {modalStep > 1 ? (
              <Button variant="secondary" onClick={() => setModalStep(modalStep - 1)}>
                Back
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
            )}
            <Button
              disabled={modalStep === 3 && !consent}
              onClick={() => {
                if (modalStep < 3) setModalStep(modalStep + 1)
                else {
                  setModalOpen(false)
                  toast.show({ title: 'Application sent!', description: 'Track updates from your dashboard.' })
                }
              }}
            >
              {modalStep < 3 ? (
                <>
                  Continue <ArrowRight size={17} aria-hidden="true" />
                </>
              ) : (
                'Submit application'
              )}
            </Button>
          </>
        }
      >
        {modalStep === 1 ? (
          <>
            <h3>Review your application profile</h3>
            <Alert tone="success" title="Your profile is 92% complete" description="Strong profiles are more likely to get responses." />
          </>
        ) : modalStep === 2 ? (
          <>
            <h3>A couple of quick questions</h3>
            <Select
              label="Are you available to work 9am–6pm EST?"
              options={[
                { value: 'yes', label: 'Yes, I’m available' },
                { value: 'no', label: 'No' },
              ]}
            />
          </>
        ) : (
          <>
            <h3>Ready to apply?</h3>
            <Checkbox label="I confirm the information provided is accurate." checked={consent} onChange={(e) => setConsent(e.currentTarget.checked)} />
          </>
        )}
      </Modal>

      <MobileFilterPanel
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        resultCount={resultCount}
        groups={KIT_FILTER_GROUPS}
        value={filters}
        onChange={setFilters}
        salary={salary}
        onSalaryChange={setSalary}
        onClear={clearFilters}
      />
    </div>
  )
}
