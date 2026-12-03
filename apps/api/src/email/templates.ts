/**
 * HTML + plain-text templates for auth emails, in the product's design language (ink, lime, sage;
 * Inter with system fallbacks). Inline styles and a table layout, because email clients ignore
 * stylesheets. Every interpolated value is HTML-escaped.
 */

export type RenderedEmail = {
  /** Template name, the only email detail that is logged. */
  template: 'verify_email' | 'reset_password' | 'account_exists' | 'notification'
  subject: string
  html: string
  text: string
}

const INK = '#122327'
const LIME = '#A3E635'
const MUTED = '#5A6E66'
const LINE = '#D9E3DC'
const CANVAS = '#F3F7F4'
const FONT = "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

type Layout = {
  preheader: string
  heading: string
  paragraphs: string[]
  action?: { label: string; url: string }
  footnote: string
}

function layout({ preheader, heading, paragraphs, action, footnote }: Layout): string {
  const p = (text: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:${INK};">${escapeHtml(text)}</p>`
  const button = action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>
        <td style="border-radius:10px;background:${LIME};">
          <a href="${escapeHtml(action.url)}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:700;color:${INK};text-decoration:none;border-radius:10px;">${escapeHtml(action.label)}</a>
        </td></tr></table>
        <p style="margin:0 0 16px;font-size:13px;line-height:20px;color:${MUTED};">If the button does not work, copy this link into your browser:<br><a href="${escapeHtml(action.url)}" style="color:#527B12;word-break:break-all;">${escapeHtml(action.url)}</a></p>`
    : ''
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:${CANVAS};font-family:${FONT};">
<span style="display:none;max-height:0;overflow:hidden;">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CANVAS};padding:32px 16px;"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td style="padding:0 0 16px;font-size:18px;font-weight:700;letter-spacing:-0.025em;color:${INK};">
      <span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:${LIME};margin-right:8px;"></span>RemoteBPO Hub
    </td></tr>
    <tr><td style="background:#FFFFFF;border:1px solid ${LINE};border-radius:12px;padding:32px 28px;">
      <h1 style="margin:0 0 16px;font-size:22px;line-height:30px;font-weight:700;letter-spacing:-0.025em;color:${INK};">${escapeHtml(heading)}</h1>
      ${paragraphs.map(p).join('\n      ')}
      ${button}
      <p style="margin:0;font-size:13px;line-height:20px;color:${MUTED};">${escapeHtml(footnote)}</p>
    </td></tr>
    <tr><td style="padding:16px 4px 0;font-size:12px;line-height:18px;color:${MUTED};">
      RemoteBPO Hub never asks for application or equipment fees. You received this email because of activity on your account.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}

function text(parts: Array<string | undefined>): string {
  return `${parts.filter(Boolean).join('\n\n')}\n\n-- \nRemoteBPO Hub never asks for application or equipment fees.\n`
}

export function verifyEmailTemplate(input: { fullName: string; url: string }): RenderedEmail {
  const hello = `Hi ${input.fullName},`
  const body = 'Confirm your email address to finish setting up your RemoteBPO Hub account.'
  const footnote = 'This link expires in 24 hours. If you did not create an account, you can ignore this email.'
  return {
    template: 'verify_email',
    subject: 'Confirm your email for RemoteBPO Hub',
    html: layout({
      preheader: body,
      heading: 'Confirm your email',
      paragraphs: [hello, body],
      action: { label: 'Confirm email', url: input.url },
      footnote,
    }),
    text: text([hello, body, `Confirm your email: ${input.url}`, footnote]),
  }
}

export function resetPasswordTemplate(input: { fullName: string; url: string }): RenderedEmail {
  const hello = `Hi ${input.fullName},`
  const body = 'We received a request to reset the password for your RemoteBPO Hub account.'
  const footnote =
    'This link expires in 60 minutes and works once. If you did not ask for a reset, ignore this email: your password stays the same.'
  return {
    template: 'reset_password',
    subject: 'Reset your RemoteBPO Hub password',
    html: layout({
      preheader: body,
      heading: 'Reset your password',
      paragraphs: [hello, body],
      action: { label: 'Choose a new password', url: input.url },
      footnote,
    }),
    text: text([hello, body, `Choose a new password: ${input.url}`, footnote]),
  }
}

/** Sent instead of a verification email when someone registers with an address that already has an account. */
export function accountExistsTemplate(input: { fullName: string; loginUrl: string; resetUrl: string }): RenderedEmail {
  const hello = `Hi ${input.fullName},`
  const body = 'Someone tried to create a RemoteBPO Hub account with this email address, but you already have one.'
  const hint = `If it was you, sign in instead. Forgot your password? Reset it here: ${input.resetUrl}`
  const footnote = 'If it was not you, no action is needed. Your account has not changed.'
  return {
    template: 'account_exists',
    subject: 'You already have a RemoteBPO Hub account',
    html: layout({
      preheader: body,
      heading: 'You already have an account',
      paragraphs: [hello, body, hint],
      action: { label: 'Sign in', url: input.loginUrl },
      footnote,
    }),
    text: text([hello, body, `Sign in: ${input.loginUrl}`, hint, footnote]),
  }
}

/** Product notification email (application updates, messages, alerts). */
export function notificationTemplate(input: {
  fullName: string
  heading: string
  body: string
  url: string
  actionLabel: string
  footnote?: string
}): RenderedEmail {
  const hello = `Hi ${input.fullName},`
  const footnote =
    input.footnote ?? 'You can change which emails you receive in Settings > Notifications.'
  return {
    template: 'notification',
    subject: input.heading,
    html: layout({
      preheader: input.body,
      heading: input.heading,
      paragraphs: [hello, input.body],
      action: { label: input.actionLabel, url: input.url },
      footnote,
    }),
    text: text([hello, input.body, `${input.actionLabel}: ${input.url}`, footnote]),
  }
}
