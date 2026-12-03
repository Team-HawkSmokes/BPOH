import { describe, expect, it } from 'vitest'
import {
  emailSchema,
  homePathForRole,
  mfaVerifyRequestSchema,
  passwordChecks,
  passwordSchema,
  PASSWORD_SYMBOLS,
  registerRequestSchema,
} from '../index'

const messages = (value: string) => {
  const result = passwordSchema.safeParse(value)
  return result.success ? [] : result.error.issues.map((i) => i.message)
}

describe('password policy', () => {
  it('accepts a password with 10+ characters, upper, lower, number and symbol', () => {
    expect(passwordSchema.safeParse('Remote!Bpo2026').success).toBe(true)
  })

  it.each([
    ['Short!1a', 'Use at least 10 characters'],
    ['ALLUPPER!2026', 'Add a lowercase letter'],
    ['alllower!2026', 'Add an uppercase letter'],
    ['NoDigits!here', 'Add a number'],
    ['NoSymbols2026x', 'Add a symbol'],
  ])('rejects %s (%s)', (password, message) => {
    expect(messages(password)).toContain(message)
  })

  it('reports every missing rule at once', () => {
    expect(messages('abc')).toEqual([
      'Use at least 10 characters',
      'Add an uppercase letter',
      'Add a number',
      'Add a symbol',
    ])
  })

  it('rejects passwords over the 72-character bcrypt limit', () => {
    expect(passwordSchema.safeParse(`Aa1!${'x'.repeat(69)}`).success).toBe(false)
    expect(passwordSchema.safeParse(`Aa1!${'x'.repeat(68)}`).success).toBe(true)
  })

  it('counts every symbol Supabase Auth accepts, and nothing else', () => {
    for (const symbol of PASSWORD_SYMBOLS) expect(passwordChecks(symbol).symbol, symbol).toBe(true)
    for (const other of [' ', 'é', '§', 'a', '1']) expect(passwordChecks(other).symbol, other).toBe(false)
  })
})

describe('registration', () => {
  const valid = {
    role: 'candidate',
    email: '  New.User@Example.COM ',
    password: 'Remote!Bpo2026',
    fullName: ' Alex Rivera ',
    privacyConsent: true,
  }

  it('normalizes email and name', () => {
    const parsed = registerRequestSchema.parse(valid)
    expect(parsed.email).toBe('new.user@example.com')
    expect(parsed.fullName).toBe('Alex Rivera')
  })

  it('requires privacy consent', () => {
    expect(registerRequestSchema.safeParse({ ...valid, privacyConsent: false }).success).toBe(false)
    expect(registerRequestSchema.safeParse({ ...valid, privacyConsent: undefined }).success).toBe(false)
  })

  it('never accepts admin as a self-registration role', () => {
    expect(registerRequestSchema.safeParse({ ...valid, role: 'admin' }).success).toBe(false)
  })

  it('rejects malformed email addresses', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false)
  })
})

describe('mfa verify request', () => {
  it('accepts a 6-digit code or a recovery code, not both', () => {
    expect(mfaVerifyRequestSchema.safeParse({ code: '123456' }).success).toBe(true)
    expect(mfaVerifyRequestSchema.safeParse({ recoveryCode: 'ABCDE-23456' }).success).toBe(true)
    expect(mfaVerifyRequestSchema.safeParse({ code: '123456', recoveryCode: 'abcde-23456' }).success).toBe(false)
    expect(mfaVerifyRequestSchema.safeParse({ code: '12345' }).success).toBe(false)
  })
})

describe('role-based redirects', () => {
  it('sends each role to its workspace', () => {
    expect(homePathForRole('candidate')).toBe('/candidate/dashboard')
    expect(homePathForRole('employer')).toBe('/employer/dashboard')
    expect(homePathForRole('admin')).toBe('/admin/overview')
  })
})
