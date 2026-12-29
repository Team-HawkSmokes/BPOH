import nodemailer from 'nodemailer'
import type { EmailConfig } from '../config'
import type { Logger } from '../logger'
import type { RenderedEmail } from './templates'

/**
 * Transactional email. Providers: SMTP (local: the Supabase stack's Mailpit on port 54325) or
 * Resend (REST API). Only the template name and provider message id are ever logged: never the
 * recipient, subject variables or links (they carry one-time tokens).
 */
export type Mailer = {
  send(to: string, email: RenderedEmail): Promise<void>
}

const RESEND_URL = 'https://api.resend.com/emails'

export function createMailer(config: EmailConfig, logger: Logger): Mailer {
  const provider = config.provider

  if (provider.kind === 'none') {
    logger.warn('EMAIL_PROVIDER=none: email is turned off, nothing will be sent')
    return {
      async send(_to, email) {
        logger.info({ template: email.template, provider: 'none' }, 'email skipped (EMAIL_PROVIDER=none)')
      },
    }
  }

  if (provider.kind === 'resend') {
    return {
      async send(to, email) {
        const res = await fetch(RESEND_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${provider.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: config.from, to: [to], subject: email.subject, html: email.html, text: email.text }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!res.ok) throw new Error(`Resend rejected the email with status ${res.status}`)
        const { id } = (await res.json()) as { id?: string }
        logger.info({ template: email.template, provider: 'resend', messageId: id }, 'email sent')
      },
    }
  }

  const transport = nodemailer.createTransport({
    host: provider.host,
    port: provider.port,
    secure: provider.secure,
    ...(provider.user ? { auth: { user: provider.user, pass: provider.pass ?? '' } } : {}),
    connectionTimeout: 10_000,
  })
  return {
    async send(to, email) {
      const info = await transport.sendMail({ from: config.from, to, subject: email.subject, html: email.html, text: email.text })
      logger.info({ template: email.template, provider: 'smtp', messageId: info.messageId }, 'email sent')
    },
  }
}

/**
 * Sends without delaying the HTTP response, so response times do not reveal whether an account
 * exists. Failures are logged (template name only) and never reach the client.
 */
export function sendInBackground(mailer: Mailer, logger: Logger, to: string, email: RenderedEmail) {
  mailer.send(to, email).catch((err: unknown) => {
    logger.error({ template: email.template, err }, 'email delivery failed')
  })
}
