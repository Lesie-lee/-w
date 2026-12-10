import { apiUrl } from './apiBase'

export interface AuthorInboxMessage {
  id: string
  role: 'user' | 'author'
  content: string
  createdAt: string
}

export interface AuthorSessionSummary {
  sessionId: string
  createdAt: string
  updatedAt: string
  lastMessageAt: string
  userMessageCount: number
  messageCount: number
  lastMessage: string
  lastMessageRole: 'user' | 'author'
}

export interface AuthorSessionDetail extends AuthorSessionSummary {
  messages: AuthorInboxMessage[]
}

const SESSION_KEY = 'xiaow.authorSessionId.v1'

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `xiaow-${crypto.randomUUID()}`
  }
  return `xiaow-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

export function getAuthorSessionId(): string {
  try {
    const existing = window.localStorage.getItem(SESSION_KEY)
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) return existing
    const created = createSessionId()
    window.localStorage.setItem(SESSION_KEY, created)
    return created
  } catch {
    return createSessionId()
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (!response.ok) {
    throw new Error(data.error?.message ?? '请求失败，请稍后再试。')
  }
  return data
}

export async function fetchAuthorMessages(sessionId: string, signal?: AbortSignal): Promise<AuthorInboxMessage[]> {
  const response = await fetch(apiUrl(`/author-inbox?sessionId=${encodeURIComponent(sessionId)}`), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal,
  })
  const data = await readResponse<{ messages: AuthorInboxMessage[] }>(response)
  return data.messages
}

export async function sendAuthorMessage(sessionId: string, content: string): Promise<AuthorInboxMessage> {
  const response = await fetch(apiUrl('/author-inbox'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sessionId, content }),
  })
  const data = await readResponse<{ message: AuthorInboxMessage }>(response)
  return data.message
}

export async function loginAuthorAdmin(token: string): Promise<void> {
  const response = await fetch(apiUrl('/author-admin/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ token }),
  })
  await readResponse<{ ok: boolean }>(response)
}

async function adminRequest<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(apiUrl(path), {
    ...init,
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    cache: 'no-store',
  })
  return readResponse<T>(response)
}

export function fetchAuthorSessions(token: string, signal?: AbortSignal): Promise<AuthorSessionSummary[]> {
  return adminRequest<{ sessions: AuthorSessionSummary[] }>(token, '/author-admin/sessions', { signal })
    .then((data) => data.sessions)
}

export function fetchAuthorSession(token: string, sessionId: string, signal?: AbortSignal): Promise<AuthorSessionDetail> {
  return adminRequest<{ session: AuthorSessionDetail }>(
    token,
    `/author-admin/sessions/${encodeURIComponent(sessionId)}`,
    { signal },
  ).then((data) => data.session)
}

export function replyAuthorSession(token: string, sessionId: string, content: string): Promise<AuthorInboxMessage> {
  return adminRequest<{ message: AuthorInboxMessage }>(
    token,
    `/author-admin/sessions/${encodeURIComponent(sessionId)}/replies`,
    { method: 'POST', body: JSON.stringify({ content }) },
  ).then((data) => data.message)
}

export function formatMessageTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}
