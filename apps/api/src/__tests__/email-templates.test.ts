import { describe, expect, it } from 'vitest'
import { accountExistsTemplate, escapeHtml, resetPasswordTemplate, verifyEmailTemplate } from '../email/templates'

const url = 'http://localhost:3000/verify-email?token=abc_DEF-123'

describe('auth email templates', () => {
  it('verify email: link in HTML and text, 24-hour expiry stated', () => {
    const email = verifyEmailTemplate({ fullName: 'Alex Rivera', url })
    expect(email.template).toBe('verify_email')
    expect(email.subject).toBe('Confirm your email for RemoteBPO Hub')
    expect(email.html).toContain(`href="${url}"`)
    expect(email.text).toContain(url)
    expect(email.text).toContain('expires in 24 hours')
  })

  it('reset password: 60-minute one-time link', () => {
    const email = resetPasswordTemplate({ fullName: 'Alex', url })
    expect(email.html).toContain('expires in 60 minutes and works once')
    expect(email.text).toContain(url)
  })

  it('account exists: points to sign-in and reset', () => {
    const email = accountExistsTemplate({ fullName: 'Alex', loginUrl: 'http://w/login', resetUrl: 'http://w/forgot-password' })
    expect(email.html).toContain('href="http://w/login"')
    expect(email.text).toContain('http://w/forgot-password')
  })

  it('escapes user-controlled values', () => {
    const email = verifyEmailTemplate({ fullName: '<script>alert("x")</script>', url })
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    expect(escapeHtml(`a&b'"`)).toBe('a&amp;b&#39;&quot;')
  })

  it('uses the design tokens (lime button with ink text)', () => {
    const { html } = verifyEmailTemplate({ fullName: 'Alex', url })
    expect(html).toContain('background:#A3E635')
    expect(html).toContain('color:#122327')
  })
})
