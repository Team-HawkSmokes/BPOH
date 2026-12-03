import type { Metadata } from 'next'
import { PublicLayout } from '@/components/layout/PublicLayout'

export const metadata: Metadata = { title: 'Terms of use' }

export default function TermsPage() {
  return (
    <PublicLayout>
      <div className="legal">
        <span className="eyebrow">Legal</span>
        <h1>Terms of use</h1>
        <p className="lead">Last updated 3 December 2026.</p>
        <h2>Using the marketplace</h2>
        <p>
          You must provide accurate information, keep your credentials secure and use the service only for lawful hiring or job
          seeking. One person may not maintain multiple candidate accounts to evade a suspension.
        </p>
        <h2>Employer obligations</h2>
        <ul>
          <li>You must have authority to hire for the company you represent.</li>
          <li>Listings must describe a real role, with accurate pay, shift, language and location requirements.</li>
          <li>You may not charge candidates any fee, request payment details, or ask for identity documents before a written offer.</li>
          <li>Verification evidence must be genuine. Submitting false documents ends access and may be reported.</li>
        </ul>
        <h2>Candidate obligations</h2>
        <ul>
          <li>Applications and screening answers must be truthful.</li>
          <li>Do not share another person&apos;s resume or personal data.</li>
          <li>Report suspected fraud rather than engaging with it.</li>
        </ul>
        <h2>Moderation</h2>
        <p>
          We may remove listings, restrict accounts or suspend access where these terms or our safety standards are broken. Where
          possible we explain the reason and provide a route to appeal.
        </p>
        <h2>Liability</h2>
        <p>
          We provide the platform, not the employment relationship. Employers are responsible for their hiring decisions and
          working conditions. Nothing in these terms limits rights you have under applicable law.
        </p>
        <h2>Contact</h2>
        <p>
          Questions: <a href="mailto:legal@remotebpohub.example">legal@remotebpohub.example</a>.
        </p>
      </div>
    </PublicLayout>
  )
}
