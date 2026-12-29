'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { MessageSquare, Send, ShieldCheck } from 'lucide-react'
import { api, messageOf } from '@/lib/api'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { EmptyState, ErrorState } from '@/components/ui/States'
import { useApi } from '@/lib/use-api'
import { formatDate } from '@/lib/date-format'

type Conversation = {
  id: string
  applicationId: string
  candidateId: string
  candidateName: string
  companyName: string
  jobTitle: string
  lastMessageAt: string | null
  lastMessage: string | null
  unreadCount: number
  otherPartyName: string
}

type Message = {
  id: string
  conversationId: string
  senderId: string
  senderName: string
  senderRole: string
  body: string
  readAt: string | null
  createdAt: string
}

export function Messenger({ basePath }: { basePath: string }) {
  const params = useSearchParams()
  const conversations = useApi<{ conversations: Conversation[] }>('conversations')
  const list = conversations.data?.conversations ?? []
  const selected = params.get('id') ?? list[0]?.id ?? null
  const messages = useApi<{ messages: Message[] }>(selected ? `conversations/${selected}/messages` : null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const reloadMessages = messages.reload
  const reloadConversations = conversations.reload

  useEffect(() => {
    if (!selected) return
    const interval = setInterval(() => {
      reloadMessages()
      reloadConversations()
    }, 8000)
    return () => clearInterval(interval)
  }, [selected, reloadMessages, reloadConversations])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.data?.messages.length])

  const conversation = list.find((item) => item.id === selected) ?? null

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !draft.trim()) return
    setSending(true)
    setError(null)
    try {
      await api(`conversations/${selected}/messages`, { method: 'POST', body: { body: draft.trim() } })
      setDraft('')
      messages.reload()
      conversations.reload()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setSending(false)
    }
  }

  if (conversations.loading && !conversations.data) return <p className="small-text">Loading conversations...</p>
  if (conversations.error) {
    return (
      <ErrorState
        title="We could not load your messages"
        description={conversations.error}
        action={
          <Button size="small" variant="secondary" onClick={conversations.reload}>
            Try again
          </Button>
        }
      />
    )
  }
  if (list.length === 0) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No conversations yet"
        description={
          basePath.startsWith('/employer')
            ? 'Conversations start when you message an applicant from their application.'
            : 'When an employer messages you about an application, the conversation appears here.'
        }
        action={
          <Button href={basePath.startsWith('/employer') ? '/employer/applicants' : '/candidate/applications'} size="small">
            {basePath.startsWith('/employer') ? 'Open applicants' : 'View applications'}
          </Button>
        }
      />
    )
  }

  return (
    <div className="message-layout">
      <section className="conversation-list" aria-label="Conversations">
        <header>
          <h2 style={{ fontSize: 16 }}>Conversations</h2>
          <p className="small-text">{list.length} total · unread stays until you open a thread.</p>
        </header>
        <ul>
          {list.map((item) => (
            <li key={item.id}>
              <Link href={`${basePath}?id=${item.id}`} aria-current={item.id === selected ? 'page' : undefined}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{item.otherPartyName}</b>
                  <p>{item.jobTitle}</p>
                  <p>{item.lastMessage ?? 'No messages yet'}</p>
                </div>
                {item.unreadCount > 0 ? <i className="badge">{item.unreadCount}</i> : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="message-thread" aria-label="Message thread">
        {conversation ? (
          <>
            <div className="thread-head">
              <div className="spread">
                <div>
                  <h2>{conversation.otherPartyName}</h2>
                  <p className="small-text">
                    {conversation.jobTitle} · {conversation.companyName}
                  </p>
                </div>
                <Button href={`${basePath.startsWith('/employer') ? '/employer/applicants' : '/candidate/applications'}/${conversation.applicationId}`} size="small" variant="secondary">
                  View application
                </Button>
              </div>
            </div>
            <div className="thread-body">
              {messages.loading && !messages.data ? <p className="small-text">Loading messages...</p> : null}
              {messages.error ? <Alert tone="error" title="Could not load messages" description={messages.error} iconSize={18} /> : null}
              {(messages.data?.messages ?? []).map((message) => (
                <div key={message.id} className={message.senderRole === 'candidate' && basePath.startsWith('/candidate') ? 'bubble mine' : message.senderRole !== 'candidate' && basePath.startsWith('/employer') ? 'bubble mine' : 'bubble'}>
                  {message.body}
                  <small>
                    {message.senderName} · {formatDate(message.createdAt)}
                  </small>
                </div>
              ))}
              <div ref={bottom} />
            </div>
            <form className="thread-form" onSubmit={send}>
              <label htmlFor="message-body" className="sr-only">
                Write a message
              </label>
              <textarea
                id="message-body"
                value={draft}
                maxLength={4000}
                placeholder="Write a message..."
                onChange={(e) => setDraft(e.target.value)}
              />
              <Button type="submit" disabled={sending || !draft.trim()} size="small">
                {sending ? 'Sending...' : 'Send'} <Send size={14} aria-hidden="true" />
              </Button>
            </form>
            {error ? <p className="field-error" style={{ padding: '0 12px 10px' }}>{error}</p> : null}
            <p className="small-text" style={{ padding: '0 16px 12px' }}>
              <ShieldCheck size={13} aria-hidden="true" style={{ verticalAlign: -2 }} /> Never share bank details or pay a fee.
              Report suspicious messages.
            </p>
          </>
        ) : (
          <div className="panel-pad">
            <EmptyState title="Select a conversation" description="Choose a thread on the left to read and reply." />
          </div>
        )}
      </section>
    </div>
  )
}
