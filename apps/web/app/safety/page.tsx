import type { Metadata } from 'next'
import { AlertTriangle, CheckCircle2, Flag, LockKeyhole, ShieldCheck } from 'lucide-react'
import { reportTargetTypeSchema } from '@remotebpo/shared'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { Button } from '@/components/ui/Button'
import { ReportForm } from '@/components/safety/ReportForm'

export const metadata: Metadata = {
  title: 'Safety and verification',
  description: 'How RemoteBPO Hub verifies employers, protects candidates and handles reports.',
}

type SearchParams = Promise<{ targetType?: string; targetId?: string }>

export default async function SafetyPage({ searchParams }: { searchParams?: SearchParams }) {
  // "Report this job" links here with the target preselected: /safety?targetType=job&targetId=…
  const params = (await searchParams) ?? {}
  const parsedTargetType = reportTargetTypeSchema.safeParse(params.targetType)
  const initialTargetType = parsedTargetType.success ? parsedTargetType.data : undefined
  const initialTargetId = params.targetId ?? ''
  return (
    <PublicLayout>
      <div className="legal">
        <span className="eyebrow">Trust & safety</span>
        <h1>How we keep remote job listings honest</h1>
        <p className="lead">
          Remote work attracts great employers and opportunistic scammers. These are the checks and rules that apply to every
          listing on RemoteBPO Hub.
        </p>

        <h2>Employer verification</h2>
        <ul>
          <li>Business registration documents are reviewed by a human before a company can publish.</li>
          <li>We compare the company website, hiring domain and email domain, and flag free email providers.</li>
          <li>Duplicate company names, brand-new accounts and prior upheld reports are surfaced to reviewers as risk signals.</li>
          <li>Verification is rechecked if ownership changes or a company receives serious reports.</li>
        </ul>

        <h2>What employers must never ask for</h2>
        <div className="stack">
          <div className="alert error" role="alert">
            <AlertTriangle size={20} aria-hidden="true" />
            <span>
              <b>No application, training or equipment fees</b>
              <small>Legitimate employers pay you. Anyone asking for a deposit, crypto payment or gift cards is a scam.</small>
            </span>
          </div>
          <div className="alert warn" role="status">
            <AlertTriangle size={20} aria-hidden="true" />
            <span>
              <b>No ID documents or bank details before a written offer</b>
              <small>Never send passports, bank logins or full bank details during an interview or assessment.</small>
            </span>
          </div>
        </div>

        <h2>How we handle reports</h2>
        <p>
          Every report enters a queue with a 24-hour response target. Depending on the evidence, we may take down a listing,
          remove a review, suspend an account or dismiss the report. The reporter is notified of the outcome, and the decision is
          recorded in an audit log.
        </p>
        <ul>
          <li>
            <CheckCircle2 size={15} aria-hidden="true" /> Reports are private. The reported party is not told who reported them.
          </li>
          <li>
            <CheckCircle2 size={15} aria-hidden="true" /> Repeat offenders are suspended and their listings removed.
          </li>
          <li>
            <LockKeyhole size={15} aria-hidden="true" /> Moderators can only act on evidence; every action has a reason and reviewer.
          </li>
        </ul>

        <h2 id="report">Report a job, company or message</h2>
        <p>
          If something feels wrong, report it. You do not need to be sure: our team reviews every submission. You can also email
          trust@remotebpohub.example for urgent safety issues.
        </p>
        <ReportForm initialTargetType={initialTargetType} initialTargetId={initialTargetId} />

        <p style={{ marginTop: 28 }}>
          <ShieldCheck size={15} aria-hidden="true" /> RemoteBPO Hub never charges candidates and never asks for payment details
          by email or chat.
        </p>
        <div className="row">
          <Button href="/jobs" variant="secondary">
            Back to verified jobs
          </Button>
          <Button href="/privacy" variant="ghost">
            <Flag size={15} aria-hidden="true" /> Privacy notice
          </Button>
        </div>
      </div>
    </PublicLayout>
  )
}
