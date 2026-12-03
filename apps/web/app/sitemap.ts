import type { MetadataRoute } from 'next'

const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/+$/, '')
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')

// Generated on request so newly published jobs and companies appear without a redeploy. The API
// response is the source of truth; the catch below keeps the sitemap valid during an outage.
export const dynamic = 'force-dynamic'

type SitemapData = {
  jobs: Array<{ slug: string; updatedAt: string }>
  companies: Array<{ slug: string; updatedAt: string }>
}

async function loadSitemap(): Promise<SitemapData> {
  try {
    const response = await fetch(`${API_URL}/api/v1/public/sitemap`, { next: { revalidate: 3600 } })
    if (!response.ok) return { jobs: [], companies: [] }
    return (await response.json()) as SitemapData
  } catch {
    return { jobs: [], companies: [] }
  }
}

/** Database-driven sitemap. Public pages are always included; jobs and companies come from the API. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { jobs, companies } = await loadSitemap()
  const now = new Date()
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/jobs`, lastModified: now, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/companies`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/for-employers`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${SITE_URL}/safety`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ]
  return [
    ...staticPages,
    ...jobs.map((job) => ({
      url: `${SITE_URL}/jobs/${job.slug}`,
      lastModified: new Date(job.updatedAt),
      changeFrequency: 'daily' as const,
      priority: 0.8,
    })),
    ...companies.map((company) => ({
      url: `${SITE_URL}/companies/${company.slug}`,
      lastModified: new Date(company.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ]
}
