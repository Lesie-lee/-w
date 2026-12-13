import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  fetchAuthorMessages,
  formatMessageTime,
  getAuthorSessionId,
  sendAuthorMessage,
  type AuthorInboxMessage,
} from '../lib/authorInbox'
import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'

function localMessageId(): string {
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// 本地草稿：仅缓存未寄出的输入内容，切换 Tab 后返回自动恢复；纯 localStorage，零后端改动。
const DRAFT_KEY = 'xiaow.authorDraft.v1'
function loadDraft(): string {
  try {
    return window.localStorage.getItem(DRAFT_KEY) ?? ''
  } catch {
    return ''
  }
}
function persistDraft(value: string): void {
  try {
    if (value) window.localStorage.setItem(DRAFT_KEY, value)
    else window.localStorage.removeItem(DRAFT_KEY)
  } catch {
    // 存储不可用时静默降级，不影响发送主流程。
  }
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
  const { t } = useI18n()
  const [sessionId] = useState(getAuthorSessionId)
  const [messages, setMessages] = useState<AuthorInboxMessage[]>([])
  const [input, setInput] = useState(loadDraft)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 寄语卡可折叠：默认收起为单行横幅，聚焦输入/发送后自动收起，可随时展开（纯视觉排布状态）
  const [noticeOpen, setNoticeOpen] = useState(false)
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
    let timer: number | undefined
    const poll = () => {
      if (document.visibilityState === 'visible') void loadMessages(true)
    }
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer)
      timer = undefined
    }
    const start = () => {
      stop()
      // 仅在页面可见时轮询，后台/锁屏时暂停以节省云函数额度
      if (document.visibilityState !== 'visible') return
      timer = window.setInterval(poll, 45000)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadMessages(true) // 切回页面立即拉取一次最新消息
        start()
      } else {
        stop()
      }
    }
    start()
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      window.removeEventListener('focus', poll)
      document.removeEventListener('visibilitychange', onVisibility)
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
    setNoticeOpen(false) // 发送后收起寄语卡，释放对话空间（纯视觉排布状态）
    try {
      const saved = await sendAuthorMessage(sessionId, content)
      setMessages((current) => mergeMessages(
        current.filter((message) => message.id !== temporary.id),
        [saved],
      ))
      persistDraft('') // 成功寄出后清空草稿缓存
    } catch (reason) {
      setMessages((current) => current.filter((message) => message.id !== temporary.id))
      setInput(content)
      persistDraft(content) // 发送失败保留草稿，避免长信丢失
      setError(reason instanceof Error ? reason.message : '发送失败，请稍后再试。')
    } finally {
      setSending(false)
      // 发送成功后保持焦点，确保连续对话顺畅不中断。
      inputRef.current?.focus()
    }
  }

  return (
    <div className="view author-inbox-view companion-chat">
      <section className={`author-notice ${noticeOpen ? 'is-open' : 'is-collapsed'}`} aria-label={t('信箱说明')}>
        <svg className="letter-plum" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <path d="M8 112 C22 96 30 78 34 58 C37 44 42 32 52 22" fill="none" stroke="#6B4A3A" strokeWidth="4" strokeLinecap="round" />
          <path d="M24 78 C34 74 42 72 50 74" fill="none" stroke="#6B4A3A" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M32 56 C24 52 18 52 12 54" fill="none" stroke="#6B4A3A" strokeWidth="2.2" strokeLinecap="round" />
          <g fill="#C04B4B">
            <path d="M52 22 C50 14 54 8 60 6 C58 14 56 18 56 24 Z" />
            <path d="M56 24 C64 22 70 26 72 32 C64 32 58 30 54 28 Z" />
            <path d="M52 22 C46 18 46 12 50 8 C52 14 52 18 54 22 Z" />
          </g>
          <g fill="#C04B4B" opacity="0.82">
            <circle cx="50" cy="72" r="6" />
            <path d="M50 66 C48 61 50 57 54 56 C54 61 52 64 52 68 Z" />
          </g>
          <g fill="#D98B7E">
            <circle cx="22" cy="50" r="3.4" />
            <circle cx="42" cy="76" r="2.6" />
            <circle cx="58" cy="44" r="2.4" />
          </g>
        </svg>
        <svg className="letter-petals" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
          <g fill="#C98B7E" opacity="0.9">
            <path d="M84 18 C90 12 98 12 102 18 C96 22 88 22 84 18 Z" />
            <path d="M96 44 C104 40 110 44 110 52 C102 52 96 50 96 44 Z" />
            <path d="M72 78 C80 74 88 76 90 84 C82 86 74 84 72 78 Z" />
            <path d="M104 92 C110 88 116 92 116 100 C108 100 104 98 104 92 Z" />
          </g>
        </svg>
        <span className="author-postmark" aria-hidden="true">{t('小W 亲启')}</span>
        <span className="page-buddy page-buddy--author" aria-hidden="true">
          <XiaoWAvatar size={64} mood="idle" variant="inline" />
        </span>
        <button
          type="button"
          className="author-notice-refresh"
          onClick={() => void loadMessages(true)}
          disabled={refreshing}
        >
          {t(refreshing ? '刷新中…' : '刷新')}
        </button>
        <div className="author-notice-title">
          <span aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 5.5h16v13H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
          </span>
          <div>
            <strong>{t('给作者留一封温暖小信')}</strong>
            <p id="author-notice-detail">{t('嗨，欢迎来到我的树洞角落。这里不是冰冷的自动回复，每一句倾诉或想法，我都会在忙完手头事后亲自来看、认真回你。如果此刻心里实在太难受，记得先拨打 12356 心理援助热线，让专业的人第一时间抱抱你。')}</p>
          </div>
          <button
            type="button"
            className="author-notice-toggle"
            onClick={() => setNoticeOpen((open) => !open)}
            aria-expanded={noticeOpen}
            aria-controls="author-notice-detail"
          >
            {t(noticeOpen ? '收起' : '查看详情')}
          </button>
        </div>
        <p className="author-notice-help">{t('如有紧急危险，请立即拨打 120 / 110。')}</p>
      </section>

      <section className="chat chat-immersive author-chat" aria-label={t('作者信箱消息')}>
        <div className="author-chat-status">
          <span><i className={refreshing ? 'is-refreshing' : ''} />{t(refreshing ? '正在查看新回复…' : '每 10 秒自动查看新回复')}</span>
          <button type="button" onClick={() => void loadMessages(true)} disabled={refreshing}>{t('刷新')}</button>
        </div>
        {loading ? (
          <p className="author-empty" role="status">{t('正在打开信箱……')}</p>
        ) : messages.length === 0 ? (
          <div className="author-empty">
            <span className="author-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 5.5h16v13H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
            </span>
            <strong>{t('信箱还空着')}</strong>
            <p>{t('写下想对作者说的话吧。不需要组织得很完美，真实就好。')}</p>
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
                  <span className="message-role">{t(message.role === 'user' ? '我' : '作者')}</span>
                  <p>{message.content}</p>
                  <time dateTime={message.createdAt}>{formatMessageTime(message.createdAt)}</time>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="chat-error" role="alert">{t(error)}</p>}
      </section>

      <form className="chat-form chat-form--immersive author-form" onSubmit={handleSend}>
        <label htmlFor="author-input" className="sr-only">{t('写给作者的消息')}</label>
        <div className="chat-controls">
          <input
            ref={inputRef}
            id="author-input"
            value={input}
            onChange={(event) => {
              setInput(event.target.value)
              persistDraft(event.target.value)
            }}
            onFocus={() => setNoticeOpen(false)}
            placeholder={t('写给作者……')}
            autoComplete="off"
            enterKeyHint="send"
            maxLength={1000}
          />
          <button type="submit" className="primary-btn" disabled={sending || !input.trim()}>
            {t(sending ? '寄出中' : '发送')}
          </button>
        </div>
        <p className="author-input-hint">{t('仅用于与作者沟通，请勿填写身份证号、住址等敏感信息。')}</p>
      </form>
    </div>
  )
}
