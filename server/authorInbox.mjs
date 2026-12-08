import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/
const ROLE_VALUES = new Set(['user', 'author'])

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function emptyStore() {
  return { version: 1, sessions: [] }
}

function normalizeStore(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.sessions)) return emptyStore()
  const sessions = value.sessions
    .filter((session) => session && SESSION_ID_PATTERN.test(session.sessionId) && Array.isArray(session.messages))
    .map((session) => ({
      sessionId: session.sessionId,
      createdAt: session.createdAt || new Date(0).toISOString(),
      updatedAt: session.updatedAt || session.createdAt || new Date(0).toISOString(),
      lastMessageAt: session.lastMessageAt || session.updatedAt || session.createdAt || new Date(0).toISOString(),
      userMessageCount: Number.isFinite(session.userMessageCount) ? session.userMessageCount : 0,
      messages: session.messages
        .filter((message) => message && ROLE_VALUES.has(message.role) && typeof message.content === 'string')
        .map((message) => ({
          id: String(message.id || randomUUID()),
          role: message.role,
          content: message.content,
          createdAt: message.createdAt || new Date(0).toISOString(),
        })),
    }))
  return { version: 1, sessions }
}

function summarize(session) {
  const last = session.messages.at(-1)
  return {
    sessionId: session.sessionId,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    lastMessageAt: session.lastMessageAt,
    userMessageCount: session.userMessageCount,
    messageCount: session.messages.length,
    lastMessage: last?.content ?? '',
    lastMessageRole: last?.role ?? 'user',
  }
}

function safeEqual(left, right) {
  const a = createHash('sha256').update(String(left ?? '')).digest()
  const b = createHash('sha256').update(String(right ?? '')).digest()
  return timingSafeEqual(a, b)
}

export function createAuthorInboxService(options = {}) {
  const filePath = resolve(options.filePath ?? 'server/data/author-inbox.json')
  const adminToken = options.adminToken ?? ''
  const maxMessageChars = Number(options.maxMessageChars ?? 1000)
  const maxPerMinute = Number(options.maxPerMinute ?? 5)
  const webhookUrl = options.webhookUrl ?? ''
  const adminUrl = options.adminUrl ?? ''
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const logger = options.logger ?? console
  let storePromise = null
  let writeQueue = Promise.resolve()
  const rateByClient = new Map()

  function load() {
    if (!storePromise) {
      storePromise = readFile(filePath, 'utf8')
        .then((raw) => normalizeStore(JSON.parse(raw)))
        .catch((error) => {
          if (error?.code === 'ENOENT') return emptyStore()
          throw error
        })
    }
    return storePromise
  }

  async function persist(store) {
    await mkdir(dirname(filePath), { recursive: true })
    const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    await rename(temporaryPath, filePath)
  }

  function mutate(mutator) {
    const operation = writeQueue.then(async () => {
      const store = await load()
      const result = mutator(store)
      await persist(store)
      return result
    })
    writeQueue = operation.catch(() => {})
    return operation
  }

  function assertReady() {
    if (!adminToken) {
      const error = new Error('作者后台尚未配置管理口令。')
      error.status = 503
      error.code = 'AUTHOR_ADMIN_NOT_CONFIGURED'
      throw error
    }
  }

  function assertAdmin(token) {
    assertReady()
    if (!safeEqual(token, adminToken)) {
      const error = new Error('管理口令不正确。')
      error.status = 401
      error.code = 'AUTHOR_UNAUTHORIZED'
      throw error
    }
  }

  function validateSessionId(sessionId) {
    if (typeof sessionId !== 'string' || !SESSION_ID_PATTERN.test(sessionId)) {
      const error = new Error('访客会话标识不正确。')
      error.status = 400
      error.code = 'INVALID_SESSION_ID'
      throw error
    }
    return sessionId
  }

  function validateContent(content) {
    if (typeof content !== 'string') {
      const error = new Error('请输入文字内容。')
      error.status = 400
      error.code = 'INVALID_MESSAGE'
      throw error
    }
    const trimmed = content.trim()
    if (!trimmed || trimmed.length > maxMessageChars) {
      const error = new Error(`留言内容需为 1-${maxMessageChars} 字。`)
      error.status = 400
      error.code = 'INVALID_MESSAGE'
      throw error
    }
    return trimmed
  }

  function consumeRate(clientKey) {
    const now = Date.now()
    const minute = Math.floor(now / 60000)
    const key = String(clientKey || 'unknown').slice(0, 160)
    let record = rateByClient.get(key)
    if (!record || record.minute !== minute) {
      record = { minute, count: 0 }
      rateByClient.set(key, record)
    }
    if (record.count >= maxPerMinute) {
      const error = new Error('留言太频繁了，请稍后再试。')
      error.status = 429
      error.code = 'AUTHOR_RATE_LIMIT'
      throw error
    }
    record.count += 1
    if (rateByClient.size > 1000) {
      for (const [entryKey, value] of rateByClient) {
        if (value.minute < minute) rateByClient.delete(entryKey)
      }
    }
  }

  async function notifyNewMessage(sessionId, messageLength) {
    if (!webhookUrl) return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    try {
      await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'author_inbox.new_message',
          sessionId,
          messageLength,
          createdAt: new Date().toISOString(),
          // 附上作者后台链接，方便在手机上直接点开回复
          adminUrl: adminUrl || undefined,
        }),
        signal: controller.signal,
      })
    } catch (error) {
      logger?.warn?.(JSON.stringify({ event: 'author_inbox_webhook_failed', code: error?.name ?? 'ERROR' }))
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    filePath,
    isAdminConfigured: Boolean(adminToken),
    login(token) {
      assertAdmin(token)
      return { ok: true }
    },
    async listMessages(sessionId) {
      const id = validateSessionId(sessionId)
      const store = await load()
      const session = store.sessions.find((item) => item.sessionId === id)
      return clone(session?.messages ?? [])
    },
    addUserMessage(sessionId, content, clientKey) {
      const id = validateSessionId(sessionId)
      const messageContent = validateContent(content)
      consumeRate(clientKey)
      const now = new Date().toISOString()
      return mutate((store) => {
        let session = store.sessions.find((item) => item.sessionId === id)
        if (!session) {
          session = {
            sessionId: id,
            createdAt: now,
            updatedAt: now,
            lastMessageAt: now,
            userMessageCount: 0,
            messages: [],
          }
          store.sessions.push(session)
        }
        const message = { id: randomUUID(), role: 'user', content: messageContent, createdAt: now }
        session.messages.push(message)
        session.userMessageCount += 1
        session.updatedAt = now
        session.lastMessageAt = now
        void notifyNewMessage(id, messageContent.length)
        return clone(message)
      })
    },
    async listSessions(token) {
      assertAdmin(token)
      const store = await load()
      return store.sessions
        .map(summarize)
        .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
    },
    async getSession(token, sessionId) {
      assertAdmin(token)
      const id = validateSessionId(sessionId)
      const store = await load()
      const session = store.sessions.find((item) => item.sessionId === id)
      if (!session) {
        const error = new Error('没有找到这个访客会话。')
        error.status = 404
        error.code = 'AUTHOR_SESSION_NOT_FOUND'
        throw error
      }
      return clone({ ...summarize(session), messages: session.messages })
    },
    addAuthorReply(token, sessionId, content) {
      assertAdmin(token)
      const id = validateSessionId(sessionId)
      const messageContent = validateContent(content)
      const now = new Date().toISOString()
      return mutate((store) => {
        const session = store.sessions.find((item) => item.sessionId === id)
        if (!session) {
          const error = new Error('没有找到这个访客会话。')
          error.status = 404
          error.code = 'AUTHOR_SESSION_NOT_FOUND'
          throw error
        }
        const message = { id: randomUUID(), role: 'author', content: messageContent, createdAt: now }
        session.messages.push(message)
        session.updatedAt = now
        session.lastMessageAt = now
        return clone(message)
      })
    },
  }
}
