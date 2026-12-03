import type { Metadata } from 'next'
import { PublicLayout } from '@/components/layout/PublicLayout'

export const metadata: Metadata = { title: 'Privacy notice' }

export default function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="legal">
        <span className="eyebrow">Legal</span>
        <h1>Privacy notice</h1>
        <p className="lead">Last updated 3 December 2026. This notice explains what we collect and why.</p>

        <h2>What we collect</h2>
        <ul>
          <li>Account details: name, email, role, authentication metadata and security events.</li>
          <li>Candidate profile: headline, location, timezone, languages, skills, tools, process experience, education, availability, workspace and resume.</li>
          <li>Employer details: company profile, business registration documents, hiring domain and verification evidence.</li>
          <li>Activity: applications, messages, saved jobs and searches, notifications, reports and typing test results.</li>
          <li>Technical data: IP address, request IDs and security logs used to detect abuse.</li>
        </ul>

        <h2>Why we use it</h2>
        <p>
          To provide the marketplace, verify employers, calculate compatibility, deliver messages and alerts, prevent fraud and
          meet legal obligations. We do not sell personal data, and we do not use candidate data for advertising.
        </p>

        <h2>Who can see it</h2>
        <ul>
          <li>Employers see the profile snapshot, resume reference, answers and typing score you attach to an application.</li>
          <li>Private employer notes are never visible to candidates.</li>
          <li>Trust & Safety reviewers can see reports, verification evidence and audit logs when investigating.</li>
          <li>Service providers process data on our instructions (hosting, database, email delivery) under contract.</li>
        </ul>

        <h2>Your choices</h2>
        <ul>
          <li>Export a machine-readable copy of your personal data from Settings, Privacy.</li>
          <li>Delete your account. We anonymise your profile after a 30-day grace period; you can cancel during that period by signing in.</li>
          <li>Turn email notifications on or off per event in Settings, Notifications.</li>
          <li>Withdraw consent for optional processing at any time.</li>
        </ul>

        <h2>Retention and security</h2>
        <p>
          Active accounts are retained while needed to provide the service. Deletion removes or anonymises personal data except
          where we must keep limited records for fraud prevention, dispute resolution or law. Access tokens are short lived,
          refresh tokens rotate, passwords are stored by our authentication provider and never in our database, and sensitive
          fields are redacted from logs.
        </p>

        <h2>Contact</h2>
        <p>
          Data protection requests: <a href="mailto:privacy@remotebpohub.example">privacy@remotebpohub.example</a>. You can also use
          the in-product export and deletion tools.
        </p>
      </div>
    </PublicLayout>
  )
}
