import { z } from 'zod'
import { patchOf } from './patch'
import { sanitizePlainText } from './text'

/** Messaging and notification contracts (BUILD_SPEC §7 FR-140..142). */

export const MESSAGE_MAX_LENGTH = 5000
export const MESSAGE_RATE_LIMIT_PER_MINUTE = 60

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Write a message').max(MESSAGE_MAX_LENGTH, 'Use at most 5000 characters'),
  attachmentPath: z.string().trim().max(300).optional(),
})
export type SendMessageInput = z.infer<typeof sendMessageSchema>

export const messageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  senderId: z.uuid().nullable(),
  senderName: z.string(),
  senderRole: z.enum(['candidate', 'employer', 'admin']),
  body: z.string(),
  attachmentPath: z.string().nullable(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
})
export type Message = z.infer<typeof messageSchema>

export const conversationSchema = z.object({
  id: z.uuid(),
  applicationId: z.uuid(),
  candidateId: z.uuid(),
  candidateName: z.string(),
  companyId: z.uuid(),
  companyName: z.string(),
  jobId: z.uuid(),
  jobTitle: z.string(),
  lastMessageAt: z.string().nullable(),
  lastMessage: z.string().nullable(),
  unreadCount: z.number(),
  otherPartyName: z.string(),
})
export type Conversation = z.infer<typeof conversationSchema>

export const conversationsResponseSchema = z.object({ conversations: z.array(conversationSchema) })
export const messagesResponseSchema = z.object({ messages: z.array(messageSchema) })

export const markReadSchema = z.object({ messageIds: z.array(z.uuid()).max(200).optional() })

export const MESSAGE_ATTACHMENT_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const

// Notifications ----------------------------------------------------------------------------------

export const notificationEvents = [
  'new_application',
  'status_change',
  'new_message',
  'job_alert',
  'verification_decision',
  'report_resolved',
  'new_review',
] as const
export const notificationEventSchema = z.enum(notificationEvents)
export type NotificationEvent = z.infer<typeof notificationEventSchema>

export const notificationEventLabels: Record<NotificationEvent, string> = {
  new_application: 'New applications',
  status_change: 'Application status changes',
  new_message: 'New messages',
  job_alert: 'Job alerts',
  verification_decision: 'Verification decisions',
  report_resolved: 'Report updates',
  new_review: 'New reviews',
}

export const notificationEventDescriptions: Record<NotificationEvent, string> = {
  new_application: 'When a candidate applies to one of your jobs.',
  status_change: 'When an employer moves your application to a new stage.',
  new_message: 'When someone replies in one of your conversations.',
  job_alert: 'Matching jobs from your saved searches.',
  verification_decision: 'When your company verification is approved or rejected.',
  report_resolved: 'When a report you filed is reviewed.',
  new_review: 'When a candidate leaves a review on your company.',
}

export const notificationSchema = z.object({
  id: z.uuid(),
  type: notificationEventSchema,
  payload: z.record(z.string(), z.unknown()),
  readAt: z.string().nullable(),
  createdAt: z.string(),
})
export type Notification = z.infer<typeof notificationSchema>

export const notificationsResponseSchema = z.object({
  notifications: z.array(notificationSchema),
  unreadCount: z.number(),
})

export const notificationPreferencesSchema = z.object({
  preferences: z.array(
    z.object({
      eventType: notificationEventSchema,
      inApp: z.boolean(),
      email: z.boolean(),
    }),
  ),
})
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>

export const updateNotificationPreferencesSchema = z.object({
  preferences: z
    .array(z.object({ eventType: notificationEventSchema, inApp: z.boolean(), email: z.boolean() }))
    .min(1)
    .max(notificationEvents.length),
})

/** Defaults are all on (spec §7). */
export function defaultNotificationPreferences(): NotificationPreferences['preferences'] {
  return notificationEvents.map((eventType) => ({ eventType, inApp: true, email: true }))
}

// Saved searches ---------------------------------------------------------------------------------

export const savedSearchInputSchema = z.object({
  name: z.string().trim().min(1, 'Name this search').max(80),
  filters: z.record(z.string(), z.unknown()).default({}),
  alertFrequency: z.enum(['instant', 'daily', 'weekly', 'off']).default('daily'),
})
export type SavedSearchInput = z.infer<typeof savedSearchInputSchema>

/** Partial update (PUT /saved-searches/:id): only the fields the client sent. */
export const savedSearchPatchSchema = patchOf(savedSearchInputSchema)

export const savedSearchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  filters: z.record(z.string(), z.unknown()),
  alertFrequency: z.enum(['instant', 'daily', 'weekly', 'off']),
  lastSentAt: z.string().nullable(),
  createdAt: z.string(),
  unsubscribeToken: z.string().optional(),
})
export type SavedSearch = z.infer<typeof savedSearchSchema>

export function sanitizeMessageBody(body: string): string {
  return sanitizePlainText(body, MESSAGE_MAX_LENGTH)
}
