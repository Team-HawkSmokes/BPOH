import type { Metadata } from 'next'
import { PublicLayout } from '@/components/layout/PublicLayout'

export const metadata: Metadata = { title: 'About RemoteBPO Hub' }

export default function AboutPage() {
  return (
    <PublicLayout>
      <div className="legal">
        <span className="eyebrow">About us</span>
        <h1>A job board that treats trust as infrastructure.</h1>
        <p className="lead">
          Remote BPO work is global, fast-moving and easy to fake. RemoteBPO Hub exists to make the honest version of it easier to
          find.
        </p>
        <h2>What we believe</h2>
        <p>
          Candidates should not have to gamble their time, identity or money on an unverified inbox. Employers should not have to
          wade through fake applications or risk their brand on a platform that never checks who is posting.
        </p>
        <h2>How the marketplace works</h2>
        <p>
          Employers submit business registration and hiring-domain evidence. Reviewers see risk signals and decide. Only verified
          companies can publish. Listings expire automatically, and candidates see exactly what a role requires before applying.
        </p>
        <h2>What we will not do</h2>
        <ul>
          <li>Charge candidates to apply, train or be matched.</li>
          <li>Invent ratings, testimonials or marketplace statistics.</li>
          <li>Hide how verification or moderation decisions are made.</li>
          <li>Sell candidate data to third parties.</li>
        </ul>
        <p>
          Questions or partnership requests: <a href="mailto:hello@remotebpohub.example">hello@remotebpohub.example</a>.
        </p>
      </div>
    </PublicLayout>
  )
}
