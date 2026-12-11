import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  fetchAuthorMessages,
  formatMessageTime,
  getAuthorSessionId,
  sendAuthorMessage,
  type AuthorInboxMessage,
} from '../lib/authorInbox'
import { XiaoWAvatar } from './XiaoWAvatar'

function localMessageId(): string {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function mergeMessages(current: AuthorInboxMessage[], incoming: AuthorInboxMessage[]): AuthorInboxMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]))
  for (const message of incoming) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => {
    const time = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    return time || a.id.localeCompare(b.id)
  })
}

export function AuthorInboxView() {
  const [sessionId] = useState(getAuthorSessionId)
  const [messages, setMessages] = useState<AuthorInboxMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const messageListRef = useRef<HTMLUListElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  // 首次载入用即时定位，之后的新消息用平滑滚动，避免打开信箱时出现一次突兀动画。
  const settledRef = useRef(false)

  const loadMessages = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true)
    try {
      const incoming = await fetchAuthorMessages(sessionId)
      setMessages((current) => mergeMessages(current, incoming))
      setError(null)
    } catch (reason) {
      if (!quiet) setError(reason instanceof Error ? reason.message : '暂时无法读取留言。')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [sessionId])

  useEffect(() => {
    const controller = new AbortController()
    fetchAuthorMessages(sessionId, controller.signal)
      .then((incoming) => {
        setMessages(incoming)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason.message : '暂时无法读取留言。')
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [sessionId])

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === 'visible') void loadMessages(true)
    }
    const timer = window.setInterval(poll, 10000)
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', poll)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', poll)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [loadMessages])

  // 每次进入页面、发送新消息或收到新回复后，自动滚动到最新一条消息。
  useEffect(() => {
    const list = messageListRef.current
    if (!list) return
    const smooth = settledRef.current
    if (typeof list.scrollTo === 'function') {
      list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    } else {
      list.scrollTop = list.scrollHeight
    }
    settledRef.current = true
  }, [messages.length])

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const content = input.trim()
    if (!content || sending) return
    if (content.length > 1000) {
      setError('留言最多 1000 字，请稍微缩短一点。')
      return
    }

    const temporary: AuthorInboxMessage = {
      id: localMessageId(),
      role: 'user',
      content,
      createdAt: new Date().toISOString(),
    }
    setMessages((current) => [...current, temporary])
    setInput('')
    setSending(true)
    setError(null)
    try {
      const saved = await sendAuthorMessage(sessionId, content)
      setMessages((current) => mergeMessages(
        current.filter((message) => message.id !== temporary.id),
        [saved],
      ))
    } catch (reason) {
      setMessages((current) => current.filter((message) => message.id !== temporary.id))
      setInput(content)
      setError(reason instanceof Error ? reason.message : '发送失败，请稍后再试。')
    } finally {
      setSending(false)
      // 发送成功后保持焦点，确保连续对话顺畅不中断。
      inputRef.current?.focus()
    }
  }

  return (
    <div className="view author-inbox-view companion-chat">
      <section className="author-notice" aria-label="信箱说明">
        <span className="page-buddy page-buddy--author" aria-hidden="true">
          <XiaoWAvatar size={64} mood="idle" variant="inline" />
        </span>
        <button
          type="button"
          className="author-notice-refresh"
          onClick={() => void loadMessages(true)}
          disabled={refreshing}
        >
          {refreshing ? '刷新中…' : '刷新'}
        </button>
        <div className="author-notice-title">
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 5.5h16v13H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          </span>
          <div>
            <strong>给作者留一封温暖小信</strong>
            <p>嗨，欢迎来到我的树洞角落。这里不是冰冷的自动回复，每一句倾诉或想法，我都会在忙完手头事后亲自来看、认真回你。如果此刻心里实在太难受，记得先拨打 12356 心理援助热线，让专业的人第一时间抱抱你。</p>
          </div>
        </div>
        <p className="author-notice-help">如有紧急危险，请立即拨打 120 / 110。</p>
      </section>

      <section className="chat chat-immersive author-chat" aria-label="作者信箱消息">
        <div className="author-chat-status">
          <span><i className={refreshing ? 'is-refreshing' : ''} />{refreshing ? '正在查看新回复…' : '每 10 秒自动查看新回复'}</span>
          <button type="button" onClick={() => void loadMessages(true)} disabled={refreshing}>刷新</button>
        </div>
        {loading ? (
          <p className="author-empty" role="status">正在打开信箱……</p>
        ) : messages.length === 0 ? (
          <div className="author-empty">
            <span className="author-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 5.5h16v13H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            </span>
            <strong>信箱还空着</strong>
            <p>写下想对作者说的话吧。不需要组织得很完美，真实就好。</p>
          </div>
        ) : (
          <ul className="message-list" ref={messageListRef}>
            {messages.map((message) => (
              <li key={message.id} className={`message ${message.role === 'user' ? 'user' : 'assistant'} author-message`}>
                {message.role === 'author' && (
                  <span className="message-avatar author-avatar" aria-hidden="true">
                    <XiaoWAvatar size={32} mood="idle" variant="chat" />
                  </span>
                )}
                <div className="message-body">
                  <span className="message-role">{message.role === 'user' ? '我' : '作者'}</span>
                  <p>{message.content}</p>
                  <time dateTime={message.createdAt}>{formatMessageTime(message.createdAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="chat-error" role="alert">{error}</p>}
      </section>

      <form className="chat-form chat-form--immersive author-form" onSubmit={handleSend}>
        <label htmlFor="author-input" className="sr-only">写给作者的消息</label>
        <div className="chat-controls">
          <input
            ref={inputRef}
            id="author-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="写给作者……"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={1000}
          />
          <button type="submit" className="primary-btn" disabled={sending || !input.trim()}>
            {sending ? '寄出中' : '发送'}
          </button>
        </div>
        <p className="author-input-hint">仅用于与作者沟通，请勿填写身份证号、住址等敏感信息。</p>
      </form>
    </div>
  )
}
