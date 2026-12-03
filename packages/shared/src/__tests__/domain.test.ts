import { describe, expect, it } from 'vitest'
import {
  checkCompanyWebsite,
  companySlug,
  jobModerationSignals,
  jobSlug,
  jobInputSchema,
  publishMissingFields,
  salaryLabel,
  slugify,
} from '../jobs'
import { computeCompleteness, onboardingState, requiredOnboardingComplete } from '../candidates'
import { sanitizePlainText, sanitizeRichText, detectFeeLanguage } from '../text'
import { staticRiskSignals } from '../companies'

describe('slugs', () => {
  it('creates URL-safe slugs and strips accents', () => {
    expect(slugify('Customer Support Specialist')).toBe('customer-support-specialist')
    expect(slugify('  Café  BPO — Night shift! ')).toBe('cafe-bpo-night-shift')
    expect(jobSlug('Tech Support', 'Vertex Global', 'abc123')).toBe('tech-support-vertex-global-abc123')
    expect(companySlug('Cloudstaff Pro')).toBe('cloudstaff-pro')
  })
})

describe('sanitisation', () => {
  it('strips tags and control characters from plain text', () => {
    expect(sanitizePlainText('<script>alert(1)</script>Hello <b>world</b>')).toBe('Hello world')
    expect(sanitizePlainText('line\u0000one\n\ntwo')).toBe('line one two')
  })

  it('keeps only allow-listed rich text tags and safe links', () => {
    const cleaned = sanitizeRichText('<p>Hi <strong>there</strong><script>x</script><a href="javascript:alert(1)">bad</a><a href="https://ok.test">ok</a></p>')
    expect(cleaned).toContain('<p>')
    expect(cleaned).toContain('<strong>')
    expect(cleaned).not.toContain('<script')
    expect(cleaned).not.toContain('javascript:')
    expect(cleaned).toContain('href="https://ok.test"')
  })

  it('flags fee language for moderation', () => {
    expect(detectFeeLanguage('A training fee of $50 is required')).toHaveLength(1)
    expect(detectFeeLanguage('We pay a monthly salary and provide equipment')).toHaveLength(0)
    expect(jobModerationSignals({ title: 'Role', description: 'Send payment via gift card' }).length).toBeGreaterThan(0)
  })
})

describe('job publishing requirements', () => {
  const complete = {
    title: 'Customer Support Specialist',
    processType: 'customer_service' as const,
    workMode: 'voice' as const,
    requiredLanguages: [{ code: 'en', minProficiency: 'C1' as const }],
    experienceLevel: 'entry' as const,
    timezone: 'America/New_York',
    shiftStart: '09:00',
    shiftEnd: '18:00',
    scheduleType: 'Full time',
    salaryMin: 900,
    salaryMax: 1200,
    description: 'Help customers solve account and product questions across phone, email and chat every day.',
    responsibilities: ['Resolve customer questions'],
    requirements: ['English C1'],
  }
  it('accepts a complete job and rejects an empty one', () => {
    expect(publishMissingFields(complete)).toEqual([])
    expect(publishMissingFields({})).toContain('Job title')
    expect(publishMissingFields({ ...complete, description: '' })).toContain('A role description (at least 40 characters)')
  })

  it('validates salary ranges and shift pairs', () => {
    const bad = jobInputSchema.safeParse({ ...complete, salaryMin: 2000, salaryMax: 1000 })
    expect(bad.success).toBe(false)
    const partialShift = jobInputSchema.safeParse({ ...complete, shiftEnd: undefined })
    expect(partialShift.success).toBe(false)
  })

  it('formats salaries', () => {
    expect(salaryLabel(900, 1200)).toBe('$900–$1,200/mo')
    expect(salaryLabel(null, null)).toBe('Salary not disclosed')
  })
})

describe('candidate completeness', () => {
  it('scores the ten sections and mirrors the onboarding steps', () => {
    const empty = computeCompleteness({})
    expect(empty.score).toBe(0)
    const full = computeCompleteness({
      headline: 'Support specialist',
      locationCountry: 'PH',
      timezone: 'Asia/Manila',
      languages: [{ code: 'en', proficiency: 'C1' }],
      skills: ['Customer support'],
      tools: [],
      processExperience: [{ processType: 'voice', years: 2 }],
      education: [{ institution: 'University' }],
      resumePath: 'resumes/u/cv.pdf',
      workspace: { quietSpace: true },
      availability: { mon: [9] },
      bestTypingWpm: 55,
    })
    expect(full.score).toBe(100)
    const state = onboardingState({
      headline: 'Support specialist',
      locationCountry: 'PH',
      timezone: 'Asia/Manila',
      languages: [{ code: 'en' }],
      skills: ['Support'],
      processExperience: [{ processType: 'voice' }],
      education: [{ institution: 'University' }],
      resumePath: 'resumes/u/cv.pdf',
      workspace: { quietSpace: true },
      availability: { mon: [9] },
      bestTypingWpm: null,
    })
    expect(requiredOnboardingComplete(state)).toBe(true)
    expect(state.typing).toBe(false)
  })
})

describe('SSRF-safe website check', () => {
  it('accepts public https websites', () => {
    expect(checkCompanyWebsite('https://www.example.com/about').ok).toBe(true)
  })
  it('rejects internal, credentialed and non-web URLs', () => {
    for (const url of [
      'http://localhost:3000',
      'http://127.0.0.1',
      'http://169.254.169.254/latest/meta-data',
      'http://192.168.1.10',
      'ftp://example.com',
      'https://user:pass@example.com',
      'javascript:alert(1)',
      'https://example.com:8080',
    ]) {
      expect(checkCompanyWebsite(url).ok, url).toBe(false)
    }
  })
})

describe('company risk signals', () => {
  it('flags free email and domain mismatch', () => {
    const signals = staticRiskSignals({ businessEmail: 'hr@gmail.com', website: 'https://acme-bpo.com' })
    expect(signals.map((s) => s.code)).toContain('free_email_domain')
    expect(signals.map((s) => s.code)).toContain('domain_mismatch')
  })
  it('accepts a matching business domain', () => {
    const signals = staticRiskSignals({ businessEmail: 'hr@acme-bpo.com', website: 'https://acme-bpo.com' })
    expect(signals).toEqual([])
  })
})
