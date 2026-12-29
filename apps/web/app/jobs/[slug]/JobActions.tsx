'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Send } from 'lucide-react'
import type { ScreeningQuestion } from '@remotebpo/shared'
import { Button } from '@/components/ui/Button'
import { ApplyModal } from './ApplyModal'
import { SaveJobButton } from './SaveJobButton'

type Props = {
  jobId: string
  jobTitle: string
  companyName: string
  questions: ScreeningQuestion[]
  saved: boolean
  hasApplied: boolean
  applicationId: string | null
  candidate: boolean
  loggedIn: boolean
  loginHref: string
}

export function JobActions(props: Props) {
  const [open, setOpen] = useState(false)

  const apply = props.hasApplied ? (
    <Button href={props.applicationId ? `/candidate/applications/${props.applicationId}` : '/candidate/applications'} variant="secondary" wide>
      <CheckCircle2 size={16} aria-hidden="true" /> Applied, view status
    </Button>
  ) : !props.loggedIn ? (
    <Button href={props.loginHref} wide>
      Sign in to apply <Send size={15} aria-hidden="true" />
    </Button>
  ) : !props.candidate ? (
    <p className="small-text" style={{ color: 'var(--color-control-line)' }}>
      Sign in with a candidate account to apply. <Link href="/login?switch=1" style={{ color: 'var(--color-lime)' }}>Switch account</Link>
    </p>
  ) : (
    <Button onClick={() => setOpen(true)} wide>
      Apply now <Send size={15} aria-hidden="true" />
    </Button>
  )

  return (
    <>
      <div className="stack">
        {apply}
        {props.candidate ? <SaveJobButton jobId={props.jobId} initialSaved={props.saved} /> : null}
        <p className="small-text" style={{ color: 'var(--color-control-line)', marginTop: 4 }}>
          Never pay a fee to apply.{' '}
          <Link href={`/safety?targetType=job&targetId=${props.jobId}#report`} className="inline-link" style={{ color: 'var(--color-lime)' }}>
            Report this job
          </Link>{' '}
          if anyone asks for money.
        </p>
      </div>
      {props.candidate && !props.hasApplied ? (
        <div className="sticky-apply">
          <div>
            <b style={{ fontSize: 14 }}>{props.jobTitle}</b>
            <p className="small-text">{props.companyName}</p>
          </div>
          <Button onClick={() => setOpen(true)} size="small">
            Apply
          </Button>
        </div>
      ) : null}
      <ApplyModal
        jobId={props.jobId}
        jobTitle={props.jobTitle}
        companyName={props.companyName}
        questions={props.questions}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
