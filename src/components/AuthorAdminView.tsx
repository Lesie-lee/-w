import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  fetchAuthorSession,
  fetchAuthorSessions,
  formatMessageTime,
  loginAuthorAdmin,
  replyAuthorSession,
  type AuthorSessionDetail,
  type AuthorSessionSummary,
} from '../lib/authorInbox'
import { generateEmpathyDraft } from '../lib/empathyDraft'

const TOKEN_KEY = 'xiaow.authorAdminToken.v1'

function loadSavedToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveToken(value: string): void {
  try {
    if (value) window.localStorage.setItem(TOKEN_KEY, value)
    else window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    // 隐私模式等无法写入时静默忽略
  }
}

export function AuthorAdminView() {
  const [token, setToken] = useState(loadSavedToken)
  const [authenticated, setAuthenticated] = useState(false)
  const [remember, setRemember] = useState(true)
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list')
  const [sessions, setSessions] = useState<AuthorSessionSummary[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<AuthorSessionDetail | null>(null)
  const [reply, setReply] = useState('')
  const [loading, setLoading] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const messagesRef = useRef<HTMLDivElement | null>(null)
  const draftAbortRef = useRef<AbortController | null>(null)
  const autoLoginTried = useRef(false)
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 720px)').matches)

  const loadSessions = useCallback(async (quiet = false) => {
    if (!token) return
    if (!quiet) setLoading(true)
    try {
      const next = await fetchAuthorSessions(token)
      setSessions(next)
      setSelectedId((current) => current ?? next[0]?.sessionId ?? null)
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法读取会话列表。')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (!authenticated) return
    void loadSessions()
    const timer = window.setInterval(() => void loadSessions(true), 15000)
    return () => window.clearInterval(timer)
  }, [authenticated, loadSessions])

  // 监听窗口尺寸变化，决定用「双栏」还是「列表/详情切换」的手机视图。
  useEffect(() => {
    const media = window.matchMedia('(max-width: 720px)')
    const onChange = () => {
      setIsMobile(media.matches)
      if (!media.matches) setMobileView('list')
    }
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  // 手机端进入会话详情后自动定位到最新一条消息。
  useEffect(() => {
    const container = messagesRef.current
    if (container) container.scrollTop = container.scrollHeight
  }, [detail?.messages.length, mobileView])

  useEffect(() => {
    if (!authenticated || !selectedId) {
      setDetail(null)
      return
    }
    let controller: AbortController | null = null
    const loadDetail = async () => {
      controller = new AbortController()
      setDetailLoading(true)
      try {
        const next = await fetchAuthorSession(token, selectedId, controller.signal)
        setDetail(next)
        setError(null)
      } catch (reason: unknown) {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setError(reason instanceof Error ? reason.message : '无法读取会话。')
      } finally {
        setDetailLoading(false)
      }
    }
    void loadDetail()
    const timer = window.setInterval(() => void loadDetail(), 15000)
    return () => {
      window.clearInterval(timer)
      controller?.abort()
    }
  }, [authenticated, selectedId, token])

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = token.trim()
    if (!value) return
    setLoading(true)
    setError(null)
    try {
      await loginAuthorAdmin(value)
      setAuthenticated(true)
      if (remember) saveToken(value)
      else saveToken('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '登录失败。')
    } finally {
      setLoading(false)
    }
  }

  // 打开作者后台时，如已保存口令且当前未登录，自动尝试登录，便于手机随时打开即可回复。
  // 只在首次挂载时尝试一次；用户手动输入口令时不应触发自动登录，否则登录表单会先消失。
  useEffect(() => {
    if (authenticated || autoLoginTried.current) return
    autoLoginTried.current = true
    if (!token.trim()) return
    let cancelled = false
    loginAuthorAdmin(token.trim())
      .then(() => {
        if (!cancelled) {
          setAuthenticated(true)
          setError(null)
        }
      })
      .catch(() => {
        // 口令失效或网络异常，留在登录页等待手动输入。
        if (!cancelled) setAuthenticated(false)
      })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated])

  const handleReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const content = reply.trim()
    if (!content || !selectedId || sending) return
    if (content.length > 1000) {
      setError('回复最多 1000 字。')
      return
    }
    setSending(true)
    setError(null)
    try {
      const saved = await replyAuthorSession(token, selectedId, content)
      setDetail((current) => current ? {
        ...current,
        updatedAt: saved.createdAt,
        lastMessageAt: saved.createdAt,
        lastMessage: saved.content,
        lastMessageRole: 'author',
        messageCount: current.messageCount + 1,
        messages: [...current.messages, saved],
      } : current)
      setReply('')
      await loadSessions(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '回复失败。')
    } finally {
      setSending(false)
    }
  }

  // 生成共情草稿：只把结果填入输入框供作者审阅，绝不在此发送。
  // 发送仍由 handleReply 在作者手动点击「发送回复」时完成。
  const handleGenerateDraft = async () => {
    if (!detail || drafting || sending) return
    setDrafting(true)
    setDraftError(null)
    draftAbortRef.current?.abort()
    const controller = new AbortController()
    draftAbortRef.current = controller
    try {
      const draft = await generateEmpathyDraft(detail.messages, controller.signal)
      if (controller.signal.aborted) return
      setReply(draft.text)
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setDraftError('草稿暂时没生成出来，不影响你手动书写回复，请稍后再试。')
    } finally {
      if (draftAbortRef.current === controller) draftAbortRef.current = null
      setDrafting(false)
    }
  }

  const logout = () => {
    draftAbortRef.current?.abort()
    saveToken('')
    setToken('')
    setRemember(true)
    setAuthenticated(false)
    setSessions([])
    setSelectedId(null)
    setDetail(null)
    setReply('')
    setDraftError(null)
    setError(null)
    setMobileView('list')
  }

  if (!authenticated) {
    return (
      <main className="admin-login-shell">
        <section className="admin-login-card" aria-labelledby="admin-login-title">
          <span className="admin-login-mark" aria-hidden="true">W</span>
          <p className="eyebrow">作者专用</p>
          <h1 id="admin-login-title">小W 留言管理</h1>
          <p>输入服务端配置的作者管理口令，查看并回复访客留言。开启「在此设备记住」后，下次打开手机浏览器即可直接进入，无需重复输入。</p>
          <form onSubmit={handleLogin}>
            <label htmlFor="admin-token">管理口令</label>
            <input
              id="admin-token"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="current-password"
              placeholder="请输入 AUTHOR_ADMIN_TOKEN"
            />
            <label className="admin-remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              在此设备记住登录态
            </label>
            <button type="submit" className="primary-btn" disabled={loading || !token.trim()}>
              {loading ? '正在验证…' : '进入作者后台'}
            </button>
          </form>
          {error && <p className="chat-error" role="alert">{error}</p>}
          <a className="admin-back-link" href="#/author">返回访客信箱</a>
        </section>
      </main>
    )
  }

  const openConversation = (sessionId: string) => {
    draftAbortRef.current?.abort()
    setSelectedId(sessionId)
    setReply('')
    setDraftError(null)
    if (isMobile) setMobileView('detail')
  }

  const showDetail = !isMobile || mobileView === 'detail'

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          {isMobile && showDetail && selectedId ? (
            <button
              type="button"
              className="admin-mobile-back"
              aria-label="返回会话列表"
              onClick={() => setMobileView('list')}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14.5 5 8 12l6.5 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ) : (
            <span className="admin-header-mark" aria-hidden="true">W</span>
          )}
          <div>
            <p className="eyebrow">作者专用</p>
            <h1>{isMobile && showDetail ? '回复访客' : '访客留言'}</h1>
          </div>
        </div>
        <div className="admin-header-actions">
          {isMobile && showDetail ? null : (
            <button type="button" onClick={() => void loadSessions(true)} disabled={loading}>刷新列表</button>
          )}
          <button type="button" onClick={logout}>{isMobile ? '退出' : '退出登录'}</button>
        </div>
      </header>

      {error && <p className="chat-error admin-error" role="alert">{error}</p>}

      <div className="admin-workspace">
        <aside
          className={`admin-session-panel ${showDetail ? 'is-mobile-hidden' : ''}`}
          aria-label="访客会话列表"
        >
          <div className="admin-panel-title">
            <strong>全部会话</strong>
            <span>{sessions.length}</span>
          </div>
          {loading && sessions.length === 0 ? (
            <p className="admin-empty">正在加载……</p>
          ) : sessions.length === 0 ? (
            <p className="admin-empty">还没有访客留言。</p>
          ) : (
            <ul className="admin-session-list">
              {sessions.map((session) => (
                <li key={session.sessionId}>
                  <button
                    type="button"
                    className={selectedId === session.sessionId ? 'is-active' : ''}
                    onClick={() => openConversation(session.sessionId)}
                  >
                    <span className="admin-session-top">
                      <strong>访客 {session.sessionId.slice(-6)}</strong>
                      <time dateTime={session.lastMessageAt}>{formatMessageTime(session.lastMessageAt)}</time>
                    </span>
                    <span className="admin-session-preview">{session.lastMessage}</span>
                    <span className="admin-session-meta">
                      {session.userMessageCount} 条留言 · {session.lastMessageRole === 'user' ? '等待回复' : '已回复'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section
          className={`admin-conversation ${showDetail ? '' : 'is-mobile-hidden'}`}
          aria-label="会话详情"
        >
          {!selectedId || !detail ? (
            <div className="admin-empty admin-conversation-empty">
              {detailLoading ? '正在加载会话……' : isMobile ? '点选一个会话查看并回复。' : '从左侧选择一个访客会话。'}
            </div>
          ) : (
            <>
              <div className="admin-conversation-header">
                <div>
                  <strong>访客 {detail.sessionId.slice(-6)}</strong>
                  <code>{detail.sessionId}</code>
                </div>
                <span>{detail.userMessageCount} 条访客留言</span>
              </div>
              <div className="admin-messages" ref={messagesRef}>
                {detail.messages.map((message) => (
                  <article key={message.id} className={`admin-message admin-message--${message.role}`}>
                    <span>{message.role === 'user' ? '访客' : '作者'}</span>
                    <p>{message.content}</p>
                    <time dateTime={message.createdAt}>{formatMessageTime(message.createdAt)}</time>
                  </article>
                ))}
              </div>
              <form className="admin-reply-form" onSubmit={handleReply}>
                <div className="admin-reply-heading">
                  <label htmlFor="admin-reply">回复这位访客</label>
                  <button
                    type="button"
                    className="admin-draft-btn"
                    onClick={() => void handleGenerateDraft()}
                    disabled={drafting || sending}
                  >
                    {drafting ? '正在构思草稿…' : '生成共情草稿'}
                  </button>
                </div>
                <textarea
                  id="admin-reply"
                  value={reply}
                  onChange={(event) => {
                    setReply(event.target.value)
                    if (draftError) setDraftError(null)
                  }}
                  maxLength={1000}
                  rows={3}
                  placeholder="写下真诚、简短的回复……也可以先生成一份草稿再修改。"
                />
                {draftError && <p className="admin-draft-error" role="status">{draftError}</p>}
                <div>
                  <span>{reply.length}/1000</span>
                  <button type="submit" className="primary-btn" disabled={sending || !reply.trim()}>
                    {sending ? '发送中…' : '发送回复'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
