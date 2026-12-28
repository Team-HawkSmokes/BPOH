import type { Metadata } from 'next'
import { Clock3, FileCheck2, ShieldCheck, Users } from 'lucide-react'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Button } from '@/components/ui/Button'

export const metadata: Metadata = {
  title: 'Hire verified remote BPO talent',
  description: 'Post verified remote BPO roles, screen with real requirements and manage a transparent hiring pipeline.',
}

const POINTS = [
  {
    icon: ShieldCheck,
    title: 'Verification that protects your brand',
    body: 'We review business registration, your hiring domain and identity before any role is published. Risk signals are shown to reviewers, not hidden.',
  },
  {
    icon: FileCheck2,
    title: 'Applications you can compare',
    body: 'Every application includes a profile snapshot, resume reference, typing score and compatibility breakdown for language, skills and timezone.',
  },
  {
    icon: Clock3,
    title: 'Pipeline discipline by default',
    body: 'A clear state machine prevents skipped or backwards moves. Candidates see every status change, which cuts status-chasing emails.',
  },
  {
    icon: Users,
    title: 'Private notes, shared context',
    body: 'Recruiter notes stay private to your company. Candidates never see them, and every moderation action is audited.',
  },
]

export default function ForEmployersPage() {
  return (
    <PublicLayout>
      <div className="marketing employer-marketing">
        <span className="eyebrow">For employers</span>
        <h1>Hire remote BPO talent without lowering your guard.</h1>
        <p className="lead">
          RemoteBPO Hub is built for teams that need to fill voice, chat and back-office roles quickly, without opening the door
          to fraudulent candidates or damaging their employer brand.
        </p>
        <div className="row" style={{ marginTop: 24 }}>
          <Button href="/register">Create an employer account</Button>
          <Button href="/jobs" variant="secondary">
            See how listings look
          </Button>
        </div>

        <div className="steps-grid employer-benefits-grid" style={{ marginTop: 44 }}>
          {POINTS.map((point) => (
            <article key={point.title} className="step-card">
              <div className="step-number">
                <point.icon size={17} aria-hidden="true" />
              </div>
              <h3>{point.title}</h3>
              <p>{point.body}</p>
            </article>
          ))}
        </div>

        <h2>Simple, honest pricing</h2>
        <p>
          Posting and applicant management are free while you are verified. We do not charge candidates, and we do not sell
          applications. Optional featured placement is labelled clearly and never affects ranking by relevance.
        </p>

        <h2>Moderation that keeps quality high</h2>
        <p>
          Job text is checked for fee language, unrealistic pay and scam patterns. Reports are reviewed within 24 hours, and every
          takedown, suspension and verification decision is written to an append-only audit log.
        </p>

        <div className="cta-band" style={{ marginTop: 36 }}>
          <div>
            <h2>Bring your hiring into one verified place.</h2>
            <p>Set up your company profile, submit verification and publish your first role.</p>
          </div>
          <div className="row employer-cta-actions">
            <Button href="/register">Start hiring</Button>
            <Button href="/safety" variant="secondary">
              Read our safety standards
            </Button>
          </div>
        </div>
      </div>
    </PublicLayout>
  )
}
