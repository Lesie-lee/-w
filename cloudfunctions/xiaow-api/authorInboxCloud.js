'use strict'

const { createHash, randomUUID, timingSafeEqual } = require('crypto')

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/
const TABLE = 'author_inbox'

function safeEqual(left, right) {
  const a = createHash('sha256').update(String(left == null ? '' : left)).digest()
  const b = createHash('sha256').update(String(right == null ? '' : right)).digest()
  return timingSafeEqual(a, b)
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

function validateContent(content, maxMessageChars) {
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

function assertOk(result, fallbackMessage) {
  if (result && result.error) {
    const error = new Error(fallbackMessage)
    error.status = 500
    error.code = 'DB_ERROR'
    // Kept server-side only; the HTTP layer never serialises internalError.
    error.internalError = result.error
    throw error
  }
  return result
}

function mapRow(row) {
  if (!row) return null
  return {
    sessionId: row.session_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastMessageAt: row.last_message_at,
    userMessageCount: Number(row.user_message_count || 0),
    messages: Array.isArray(row.messages) ? row.messages : [],
  }
}

function summarize(session) {
  const messages = session.messages || []
  const last = messages.length ? messages[messages.length - 1] : null
  return {
    sessionId: session.sessionId,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    lastMessageAt: session.lastMessageAt,
    userMessageCount: session.userMessageCount || 0,
    messageCount: messages.length,
    lastMessage: last ? last.content : '',
    lastMessageRole: last ? last.role : 'user',
  }
}

/**
 * Cloud PostgreSQL backed author inbox. The `author_inbox` table plus the
 * `append_inbox_message` RPC keep state shared across devices and durable
 * across function restarts.
 */
function createAuthorInboxService(rdb, options = {}) {
  const adminToken = options.adminToken || ''
  const maxMessageChars = Number(options.maxMessageChars || 1000)
  const maxPerMinute = Number(options.maxPerMinute || 5)
  const webhookUrl = options.webhookUrl || ''
  const adminUrl = options.adminUrl || ''
  const fetchImpl = options.fetchImpl || globalThis.fetch
  const logger = options.logger || console
  const rateByClient = new Map()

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

  async function findSession(sessionId) {
    const result = await rdb.from(TABLE).select('*').eq('session_id', sessionId).limit(1)
    assertOk(result, '读取留言数据失败。')
    return mapRow(result.data && result.data[0])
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
          adminUrl: adminUrl || undefined,
        }),
        signal: controller.signal,
      })
    } catch (error) {
      logger.warn(JSON.stringify({ event: 'author_inbox_webhook_failed', code: error && error.name ? error.name : 'ERROR' }))
    } finally {
      clearTimeout(timer)
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value))
  }

  return {
    isAdminConfigured: Boolean(adminToken),
    login(token) {
      assertAdmin(token)
      return { ok: true }
    },
    async listMessages(sessionId) {
      const id = validateSessionId(sessionId)
      const session = await findSession(id)
      return clone((session && session.messages) || [])
    },
    async addUserMessage(sessionId, content, clientKey) {
      const id = validateSessionId(sessionId)
      const messageContent = validateContent(content, maxMessageChars)
      consumeRate(clientKey)
      const message = { id: randomUUID(), role: 'user', content: messageContent, createdAt: new Date().toISOString() }
      const result = await rdb.rpc('append_inbox_message', {
        p_session_id: id,
        p_message: message,
        p_user: true,
      })
      assertOk(result, '保存留言失败。')
      void notifyNewMessage(id, messageContent.length)
      return clone(message)
    },
    async listSessions(token) {
      assertAdmin(token)
      const result = await rdb.from(TABLE).select('*').order('last_message_at', { ascending: false }).limit(200)
      assertOk(result, '读取会话列表失败。')
      return (result.data || []).map(mapRow).filter(Boolean).map(summarize)
    },
    async getSession(token, sessionId) {
      assertAdmin(token)
      const id = validateSessionId(sessionId)
      const session = await findSession(id)
      if (!session) {
        const error = new Error('没有找到这个访客会话。')
        error.status = 404
        error.code = 'AUTHOR_SESSION_NOT_FOUND'
        throw error
      }
      return clone(Object.assign({}, summarize(session), { messages: session.messages }))
    },
    async addAuthorReply(token, sessionId, content) {
      assertAdmin(token)
      const id = validateSessionId(sessionId)
      const messageContent = validateContent(content, maxMessageChars)
      const message = { id: randomUUID(), role: 'author', content: messageContent, createdAt: new Date().toISOString() }
      const session = await findSession(id)
      if (!session) {
        const error = new Error('没有找到这个访客会话。')
        error.status = 404
        error.code = 'AUTHOR_SESSION_NOT_FOUND'
        throw error
      }
      const result = await rdb.rpc('append_inbox_message', {
        p_session_id: id,
        p_message: message,
        p_user: false,
      })
      assertOk(result, '保存回复失败。')
      return clone(message)
    },
  }
}

module.exports = { createAuthorInboxService }
