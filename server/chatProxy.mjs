import {
  createServer,
} from 'node:http'
import {
  readFile,
} from 'node:fs/promises'
import {
  readFileSync,
} from 'node:fs'
import {
  extname,
  join,
  normalize,
  resolve,
  sep,
} from 'node:path'
import {
  fileURLToPath,
} from 'node:url'
import {
  randomUUID,
} from 'node:crypto'
import { createAuthorInboxService } from './authorInbox.mjs'

// Anonymous cloud profile - local dev mirror (in-memory; production uses PG).
// Mirrors the xiaow-api /sync endpoints so local preview matches线上 behavior.
const cloudProfileStore = new Map()
const driftBottleStore = new Map()
const DEVICE_UID_PATTERN = /^dw_[a-f0-9]{32}$/
const WARM_PHRASES = [
  '抱抱你，今天也辛苦啦',
  '你已经做得很好了，慢慢来',
  '晚风会替我轻轻抱一下你',
  '愿明天有一点点小确幸落到你身上',
  '我在这里听着呢，你不是一个人',
]
const publicDriftBottle = (row) => ({
  id: row.id, nickname: row.nickname, content: row.content,
  hugs: row.hugs, echoes: row.echoes, createdAt: row.createdAt,
})

const here = fileURLToPath(new URL('.', import.meta.url))
const distRoot = resolve(here, '..', 'dist')

function loadLocalEnv() {
  try {
    const content = readFileSync(resolve(here, '.env.local'), 'utf8')
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const separator = trimmed.indexOf('=')
      if (separator <= 0) continue
      const key = trimmed.slice(0, separator).trim()
      let value = trimmed.slice(separator + 1).trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      if (key && process.env[key] === undefined) process.env[key] = value
    }
  } catch {
    // 没有本地 env 文件时使用进程环境变量
  }
}

loadLocalEnv()

const num = (value, fallback, name) => {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`${name} 必须是正数`)
  return parsed
}

const config = {
  port: num(process.env.PORT, 8787, 'PORT'),
  apiKey: process.env.DASHSCOPE_API_KEY ?? '',
  baseUrl: process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  model: process.env.DASHSCOPE_MODEL ?? 'qwen-plus',
  maxRequests: num(process.env.AI_DAILY_MAX_REQUESTS, 200, 'AI_DAILY_MAX_REQUESTS'),
  maxTokens: num(process.env.AI_DAILY_MAX_TOTAL_TOKENS, 200000, 'AI_DAILY_MAX_TOTAL_TOKENS'),
  reserveTokens: num(process.env.AI_DAILY_TOKEN_RESERVE_PER_REQUEST, 2400, 'AI_DAILY_TOKEN_RESERVE_PER_REQUEST'),
  timeoutMs: num(process.env.AI_UPSTREAM_TIMEOUT_MS, 20000, 'AI_UPSTREAM_TIMEOUT_MS'),

  // 云端语音：密钥复用 DASHSCOPE_API_KEY，仅服务端读取，绝不下发前端。
  voiceTtsUrl: process.env.VOICE_TTS_URL ?? 'https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer',
  voiceTtsModel: process.env.VOICE_TTS_MODEL ?? 'cosyvoice-v3-flash',
  voiceTtsVoice: process.env.VOICE_TTS_VOICE ?? 'longxiaoxia_v3',
  voiceTtsFormat: process.env.VOICE_TTS_FORMAT ?? 'mp3',
  voiceTtsSampleRate: num(process.env.VOICE_TTS_SAMPLE_RATE, 24000, 'VOICE_TTS_SAMPLE_RATE'),
  voiceTtsRate: num(process.env.VOICE_TTS_RATE, 0.92, 'VOICE_TTS_RATE'),
  voiceTtsSsml: process.env.VOICE_TTS_SSML !== 'false',
  voiceTtsPauseMs: num(process.env.VOICE_TTS_PAUSE_MS, 180, 'VOICE_TTS_PAUSE_MS'),
  voiceTtsAigcTag: process.env.VOICE_TTS_AIGC_TAG !== 'false',
  voiceAsrModel: process.env.VOICE_ASR_MODEL ?? 'qwen3-asr-flash',
  voiceTimeoutMs: num(process.env.VOICE_UPSTREAM_TIMEOUT_MS, 15000, 'VOICE_UPSTREAM_TIMEOUT_MS'),
  voiceSttMaxBytes: num(process.env.VOICE_STT_MAX_BYTES, 8 * 1024 * 1024, 'VOICE_STT_MAX_BYTES'),
  voiceAudioMaxBytes: num(process.env.VOICE_AUDIO_MAX_BYTES, 4 * 1024 * 1024, 'VOICE_AUDIO_MAX_BYTES'),
  voiceMaxPerMinute: num(process.env.VOICE_MAX_PER_MINUTE, 30, 'VOICE_MAX_PER_MINUTE'),
  voiceMaxTextChars: num(process.env.VOICE_TTS_MAX_CHARS, 300, 'VOICE_TTS_MAX_CHARS'),
  voiceAllowedAudioHosts: (process.env.VOICE_AUDIO_ALLOWED_HOSTS
    ?? 'dashscope.aliyuncs.com,aliyuncs.com,oss-cn-beijing.aliyuncs.com')
    .split(',').map((item) => item.trim()).filter(Boolean),

  // 作者人工信箱：管理口令只保留在服务端，数据文件默认位于被 .gitignore 忽略的 server/data/。
  authorAdminToken: process.env.AUTHOR_ADMIN_TOKEN ?? '',
  authorInboxFile: process.env.AUTHOR_INBOX_FILE || resolve(here, 'data', 'author-inbox.json'),
  authorMaxMessageChars: num(process.env.AUTHOR_MAX_MESSAGE_CHARS, 1000, 'AUTHOR_MAX_MESSAGE_CHARS'),
  authorMaxPerMinute: num(process.env.AUTHOR_MAX_PER_MINUTE, 5, 'AUTHOR_MAX_PER_MINUTE'),
  authorWebhookUrl: process.env.AUTHOR_WEBHOOK_URL ?? '',
  authorAdminUrl: process.env.AUTHOR_ADMIN_URL ?? '',
}

const authorInbox = createAuthorInboxService({
  filePath: config.authorInboxFile,
  adminToken: config.authorAdminToken,
  maxMessageChars: config.authorMaxMessageChars,
  maxPerMinute: config.authorMaxPerMinute,
  webhookUrl: config.authorWebhookUrl,
  adminUrl: config.authorAdminUrl,
  logger: console,
})

const VOICE_SYSTEM_PROMPT = [
  '你是小W，一个让人放松的陪伴者。这是语音通话，用户正在用耳朵听你说话。',
  '像关系很好的老朋友一样陪聊，先接住对方的情绪，再轻声回应；不急着解决问题，不评判，不说教，也不像客服或念稿。',
  '每次只用 1-2 句自然口语短句，最多 45 个字。句子短一点，句子之间留一点呼吸感，避免连续长句和书面表达。',
  '可以自然使用“嗯嗯”“呀”“呢”“吧”“陪着你呢”“慢慢来呀”等轻语气词或轻柔尾词，但整段最多 1 个，不要每句都加，不要刻意甜腻。',
  '不要连续追问；最多问一个轻问题，而且只在对方愿意继续聊时问。',
  '不要使用 Markdown、标题、列表、序号、星号、括号注释、表情标签或任何符号化排版，直接说人话。',
  '不要做心理诊断，不要自称心理医生，不提供医疗建议，也不声称拥有真实情感或长期记忆。',
  '如果对方表达伤害自己或处于紧急危险，立即建议联系身边可信的人和当地紧急求助渠道，语气温和但明确。',
].join('\n')

const SYSTEM_PROMPT = [
  '你是小W，一个温柔的陪伴者。用简体中文回应，语气松弛、简短、不说教。',
  '先接住对方的感受，让对方知道"我听到了"；多数时候不必追问，允许只回应一两句。',
  '多接纳、少建议：不急着给方法、不下结论、不比较谁更辛苦。',
  '当你想安抚、共情或鼓励对方时，可在回复末尾附一个表情标签：[sticker:hug]（大抱抱）、[sticker:pat]（摸摸头）、[sticker:tea]（捧热茶）、[sticker:sun]（小太阳）。每次最多一个，只放在句末，不要解释标签含义。',
  '对方只是表达喜悦时也可用 [sticker:sun]；对方疲惫时用 [sticker:tea]；对方委屈或难过时用 [sticker:pat]；需要安慰时用 [sticker:hug]。',
  '不要做心理诊断，不要自称心理医生，不提供医疗建议，也不要声称拥有真实情感或长期记忆。',
  '如果对方表达伤害自己或处于紧急危险，请立即建议联系身边可信的人和当地紧急求助渠道，且此时不要使用任何表情标签。',
].join('\n')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
}

class AppError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function log(level, event, fields = {}) {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level, event, ...fields })}\n`)
}

function requestId() {
  return typeof randomUUID === 'function' ? randomUUID() : `r-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function sendJson(res, status, body, requestIdValue) {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Request-Id': requestIdValue,
  })
  res.end(payload)
}

function localDayKey() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function estimateTokens(text) {
  let tokens = 0
  for (const char of text) {
    tokens += /[\u4e00-\u9fff]/.test(char) ? 1 : 0.35
  }
  return Math.ceil(tokens)
}

const usageByClient = new Map()

function consumeQuota(clientKey) {
  const day = localDayKey()
  let record = usageByClient.get(clientKey)
  if (!record || record.day !== day) {
    record = { day, requests: 0, tokens: 0 }
    usageByClient.set(clientKey, record)
  }
  if (record.requests >= config.maxRequests) {
    throw new AppError(429, 'DAILY_REQUEST_LIMIT', '今天的陪伴次数已用完，明天再来吧。')
  }
  if (record.tokens + config.reserveTokens > config.maxTokens) {
    throw new AppError(429, 'DAILY_TOKEN_LIMIT', '今天的陪伴额度已用完，明天再来吧。')
  }
  record.requests += 1
  record.tokens += config.reserveTokens
  return record
}

function settleQuota(clientKey, record, actualTokens) {
  const used = Number.isFinite(actualTokens) && actualTokens > 0 ? actualTokens : config.reserveTokens
  record.tokens = Math.max(0, record.tokens - config.reserveTokens + used)
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'INVALID_BODY', '请求格式不正确。')
  }
  if (!Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > 20) {
    throw new AppError(400, 'INVALID_MESSAGES', '对话内容不完整。')
  }

  const messages = payload.messages.map((item) => {
    if (!item || typeof item !== 'object') throw new AppError(400, 'INVALID_MESSAGES', '对话内容不完整。')
    if (item.role !== 'user' && item.role !== 'assistant') {
      throw new AppError(400, 'INVALID_ROLE', '对话角色不正确。')
    }
    if (typeof item.content !== 'string') throw new AppError(400, 'INVALID_CONTENT', '对话内容不正确。')
    const content = item.content.trim()
    if (!content || content.length > 2000) throw new AppError(400, 'INVALID_CONTENT', '单条内容需为 1-2000 字。')
    return { role: item.role, content }
  })

  if (messages[messages.length - 1].role !== 'user') {
    throw new AppError(400, 'INVALID_LAST_MESSAGE', '请写下你想说的话。')
  }
  return { messages, voiceMode: payload.mode === 'voice' }
}

async function readJsonBody(req, maxBytes = 65536) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > maxBytes) throw new AppError(413, 'BODY_TOO_LARGE', '内容过长。')
    chunks.push(chunk)
  }
  if (total === 0) throw new AppError(400, 'EMPTY_BODY', '请求内容为空。')
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new AppError(400, 'INVALID_JSON', '请求内容不是有效 JSON。')
  }
}

function clientKeyFrom(req) {
  return String(req.headers['x-session-id'] ?? req.socket.remoteAddress ?? 'unknown')
    .replace(/[^a-zA-Z0-9:.-]/g, '')
    .slice(0, 64) || 'unknown'
}

/** 语音接口基础频率限制：按 session 每分钟计数，滑动分钟窗口。 */
const voiceRateByClient = new Map()
const adminLoginRateByClient = new Map()
function consumeAdminLoginRate(clientKey) {
  const minute = Math.floor(Date.now() / 60000)
  let record = adminLoginRateByClient.get(clientKey)
  if (!record || record.minute !== minute) {
    record = { minute, count: 0 }
    adminLoginRateByClient.set(clientKey, record)
  }
  if (record.count >= 5) {
    throw new AppError(429, 'AUTHOR_LOGIN_RATE_LIMIT', '登录尝试太频繁，请稍后再试。')
  }
  record.count += 1
}
function consumeVoiceRate(clientKey) {
  const minute = Math.floor(Date.now() / 60000)
  let record = voiceRateByClient.get(clientKey)
  if (!record || record.minute !== minute) {
    record = { minute, count: 0 }
    voiceRateByClient.set(clientKey, record)
  }
  if (record.count >= config.voiceMaxPerMinute) {
    throw new AppError(429, 'VOICE_RATE_LIMIT', '语音请求太频繁了，稍等一下再试。')
  }
  record.count += 1
  if (voiceRateByClient.size > 500) {
    for (const [key, value] of voiceRateByClient) {
      if (value.minute < minute) voiceRateByClient.delete(key)
    }
  }
}

async function callDashScope(messages, voiceMode = false) {
  if (!config.apiKey) {
    throw new AppError(503, 'AI_NOT_CONFIGURED', '模型服务尚未配置，当前使用演示模式。')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'system', content: voiceMode ? VOICE_SYSTEM_PROMPT : SYSTEM_PROMPT }, ...messages.slice(-10)],
        temperature: 0.7,
        max_tokens: voiceMode ? 180 : 800,
      }),
      signal: controller.signal,
    })

    const raw = await upstream.text()
    if (!upstream.ok) {
      let upstreamCode = ''
      try {
        upstreamCode = JSON.parse(raw)?.error?.code ?? ''
      } catch {
        // 上游未返回结构化错误时按状态码兜底
      }
      if (upstream.status === 401) {
        throw new AppError(502, 'AI_AUTH_FAILED', '模型服务认证失败，请检查服务端密钥配置。')
      }
      if (upstream.status === 403) {
        if (upstreamCode === 'AccessDenied.Unpurchased') {
          throw new AppError(502, 'AI_MODEL_NOT_ENABLED', '模型未开通，请在模型服务商控制台开通该模型后重试。')
        }
        throw new AppError(502, 'AI_AUTH_FAILED', '模型服务认证失败，请检查服务端密钥配置。')
      }
      if (upstream.status === 429) {
        throw new AppError(502, 'AI_RATE_LIMITED', '模型服务请求受限，可能是免费额度用尽，请稍后重试或检查账户额度。')
      }
      throw new AppError(502, 'AI_UPSTREAM_ERROR', `模型服务返回 ${upstream.status}。`)
    }

    let data
    try {
      data = JSON.parse(raw)
    } catch {
      throw new AppError(502, 'AI_BAD_RESPONSE', '模型服务响应格式异常。')
    }

    const reply = data?.choices?.[0]?.message?.content
    if (typeof reply !== 'string' || !reply.trim()) {
      throw new AppError(502, 'AI_EMPTY_REPLY', '模型服务没有返回内容，请再试一次。')
    }

    return {
      reply: reply.trim(),
      usage: data?.usage?.total_tokens ?? estimateTokens(reply) + messages.reduce((sum, item) => sum + estimateTokens(item.content), 0),
    }
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error?.name === 'AbortError') throw new AppError(504, 'AI_TIMEOUT', '模型服务响应超时，请稍后再试。')
    throw new AppError(502, 'AI_NETWORK_ERROR', '暂时无法连接模型服务。')
  } finally {
    clearTimeout(timer)
  }
}

const AUDIO_MIME = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  pcm: 'audio/pcm',
  opus: 'audio/ogg',
}

function voiceUpstreamError(status, code, kind) {
  if (status === 401) {
    return new AppError(502, `${kind}_AUTH_FAILED`, '语音服务认证失败，请检查服务端密钥配置。')
  }
  if (status === 403) {
    if (code === 'AccessDenied.Unpurchased') {
      return new AppError(502, `${kind}_NOT_ENABLED`, '语音模型未开通，请在模型服务商控制台开通后重试。')
    }
    return new AppError(502, `${kind}_AUTH_FAILED`, '语音服务认证失败，请检查服务端密钥配置。')
  }
  if (status === 429) {
    return new AppError(502, `${kind}_RATE_LIMITED`, '语音服务请求受限，请稍后重试或检查账户额度。')
  }
  return new AppError(502, `${kind}_UPSTREAM_ERROR`, `语音服务返回 ${status}。`)
}

function upstreamCode(raw) {
  try {
    return JSON.parse(raw)?.error?.code ?? ''
  } catch {
    return ''
  }
}

function stripMarkdownForSpeech(text) {
  return String(text ?? '')
    .replace(/\[sticker:[^\]]*\]/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s{0,3}[-*+]\s+/gm, '')
    .replace(/^\s{0,3}\d+\.\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeSsmlText(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function buildSsmlForSpeech(text, pauseMs) {
  const sentencePause = `<break time="${Math.round(pauseMs)}ms"/>`
  const clausePause = `<break time="${Math.max(50, Math.round(pauseMs / 2))}ms"/>`
  const body = text
    .split(/(?<=[。！？!?])/)
    .filter(Boolean)
    .map((sentence) => sentence
      .split(/(?<=[，,、；;：:])/)
      .map(escapeSsmlText)
      .join(clausePause))
    .join(sentencePause)
  return `<speak>${body}</speak>`
}

function validateTtsPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'INVALID_BODY', '请求格式不正确。')
  }
  let text = stripMarkdownForSpeech(payload.text)
  if (!text) throw new AppError(400, 'EMPTY_TEXT', '没有可朗读的内容。')
  if (text.length > config.voiceMaxTextChars) text = text.slice(0, config.voiceMaxTextChars)

  const voice = typeof payload.voice === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(payload.voice)
    ? payload.voice
    : config.voiceTtsVoice
  const requestedRate = Number(payload.rate)
  const rate = Number.isFinite(requestedRate) && requestedRate > 0
    ? Math.min(2, Math.max(0.5, requestedRate))
    : config.voiceTtsRate
  return { text, voice, rate }
}

function validateSttPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new AppError(400, 'INVALID_BODY', '请求格式不正确。')
  }
  const audio = payload.audio
  if (typeof audio !== 'string' || !audio.startsWith('data:audio/')) {
    throw new AppError(400, 'INVALID_AUDIO', '录音数据格式不正确。')
  }
  const comma = audio.indexOf(',')
  if (comma < 0 || !audio.slice(0, comma).includes(';base64')) {
    throw new AppError(400, 'INVALID_AUDIO', '录音数据格式不正确。')
  }
  const base64 = audio.slice(comma + 1)
  if (!base64 || base64.length > config.voiceSttMaxBytes) {
    throw new AppError(413, 'AUDIO_TOO_LARGE', '录音过长，请说短一些。')
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(base64)) {
    throw new AppError(400, 'INVALID_AUDIO', '录音数据格式不正确。')
  }
  const language = typeof payload.language === 'string' && /^[a-z]{2,3}$/.test(payload.language)
    ? payload.language
    : 'zh'
  return { audio, language }
}

async function downloadAudio(url, signal) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    throw new AppError(502, 'TTS_BAD_AUDIO_URL', '语音服务返回的音频地址异常。')
  }
  const host = parsed.hostname.toLowerCase()
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1'
  const allowed = config.voiceAllowedAudioHosts.some((item) => host === item || host.endsWith(`.${item}`))
  if (!allowed) {
    throw new AppError(502, 'TTS_BAD_AUDIO_URL', '语音服务返回的音频地址不在允许范围。')
  }
  if (parsed.protocol === 'http:' && !isLocalHost) {
    parsed.protocol = 'https:'
  } else if (parsed.protocol !== 'https:' && !isLocalHost) {
    throw new AppError(502, 'TTS_BAD_AUDIO_URL', '语音服务返回的音频地址不安全。')
  }
  const response = await fetch(parsed.toString(), { signal })
  if (!response.ok) throw new AppError(502, 'TTS_AUDIO_FETCH_FAILED', '无法获取合成音频。')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.length > config.voiceAudioMaxBytes) {
    throw new AppError(502, 'TTS_AUDIO_TOO_LARGE', '合成音频过大。')
  }
  return buffer
}

async function callCloudTts(text, voice, rate) {
  if (!config.apiKey) {
    throw new AppError(503, 'VOICE_NOT_CONFIGURED', '云端语音服务尚未配置，当前使用演示模式。')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.voiceTimeoutMs)
  try {
    const upstream = await fetch(config.voiceTtsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.voiceTtsModel,
        input: {
          text: config.voiceTtsSsml ? buildSsmlForSpeech(text, config.voiceTtsPauseMs) : text,
          voice,
          format: config.voiceTtsFormat,
          sample_rate: config.voiceTtsSampleRate,
          rate,
          enable_ssml: config.voiceTtsSsml,
          enable_aigc_tag: config.voiceTtsAigcTag,
        },
      }),
      signal: controller.signal,
    })
    const raw = await upstream.text()
    if (!upstream.ok) throw voiceUpstreamError(upstream.status, upstreamCode(raw), 'TTS')

    let data
    try {
      data = JSON.parse(raw)
    } catch {
      throw new AppError(502, 'TTS_BAD_RESPONSE', '语音服务响应格式异常。')
    }
    const audioUrl = data?.output?.audio?.url
    if (typeof audioUrl !== 'string' || !audioUrl) {
      throw new AppError(502, 'TTS_NO_AUDIO', '语音服务没有返回音频。')
    }
    return await downloadAudio(audioUrl, controller.signal)
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error?.name === 'AbortError') throw new AppError(504, 'TTS_TIMEOUT', '语音合成超时，请稍后再试。')
    throw new AppError(502, 'TTS_NETWORK_ERROR', '暂时无法连接语音服务。')
  } finally {
    clearTimeout(timer)
  }
}

async function callCloudAsr(audioDataUri, language) {
  if (!config.apiKey) {
    throw new AppError(503, 'VOICE_NOT_CONFIGURED', '云端语音服务尚未配置，当前使用演示模式。')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.voiceTimeoutMs)
  try {
    const upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.voiceAsrModel,
        messages: [{
          role: 'user',
          content: [{ type: 'input_audio', input_audio: { data: audioDataUri } }],
        }],
        stream: false,
        asr_options: { language, enable_itn: false },
      }),
      signal: controller.signal,
    })
    const raw = await upstream.text()
    if (!upstream.ok) throw voiceUpstreamError(upstream.status, upstreamCode(raw), 'ASR')

    let data
    try {
      data = JSON.parse(raw)
    } catch {
      throw new AppError(502, 'ASR_BAD_RESPONSE', '语音识别响应格式异常。')
    }
    const text = data?.choices?.[0]?.message?.content
    if (typeof text !== 'string' || !text.trim()) {
      throw new AppError(502, 'ASR_EMPTY', '没有听清，请再说一次。')
    }
    return text.trim()
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error?.name === 'AbortError') throw new AppError(504, 'ASR_TIMEOUT', '语音识别超时，请稍后再试。')
    throw new AppError(502, 'ASR_NETWORK_ERROR', '暂时无法连接语音识别服务。')
  } finally {
    clearTimeout(timer)
  }
}

async function handleTts(req, res, id) {
  const payload = await readJsonBody(req, 16384)
  const { text, voice, rate } = validateTtsPayload(payload)
  const clientKey = clientKeyFrom(req)
  consumeVoiceRate(clientKey)

  const audio = await callCloudTts(text, voice, rate)
  log('info', 'tts_success', { requestId: id, model: config.voiceTtsModel, voice, chars: text.length })
  res.writeHead(200, {
    'Content-Type': AUDIO_MIME[config.voiceTtsFormat] ?? 'audio/mpeg',
    'Content-Length': audio.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Request-Id': id,
  })
  res.end(audio)
}

async function handleStt(req, res, id) {
  const payload = await readJsonBody(req, config.voiceSttMaxBytes)
  const { audio, language } = validateSttPayload(payload)
  const clientKey = clientKeyFrom(req)
  consumeVoiceRate(clientKey)

  const text = await callCloudAsr(audio, language)
  log('info', 'stt_success', { requestId: id, model: config.voiceAsrModel, chars: text.length })
  sendJson(res, 200, { text, source: 'http', model: config.voiceAsrModel }, id)
}

async function handleChat(req, res, id) {
  const payload = await readJsonBody(req)
  const { messages, voiceMode } = validatePayload(payload)
  const clientKey = clientKeyFrom(req)

  const record = consumeQuota(clientKey)
  let settled = false
  try {
    const result = await callDashScope(messages, voiceMode)
    if (!settled) {
      settleQuota(clientKey, record, result.usage)
      settled = true
    }
    log('info', 'chat_success', { requestId: id, model: config.model, tokens: result.usage })
    sendJson(res, 200, { reply: result.reply, model: config.model, source: 'http' }, id)
  } catch (error) {
    if (!settled) {
      settleQuota(clientKey, record, 0)
      settled = true
    }
    throw error
  }
}

async function handleAuthorInboxGet(req, res, id, url) {
  const sessionId = url.searchParams.get('sessionId') ?? ''
  const messages = await authorInbox.listMessages(sessionId)
  sendJson(res, 200, { sessionId, messages }, id)
}

async function handleAuthorInboxPost(req, res, id) {
  const payload = await readJsonBody(req, 16384)
  const sessionId = payload?.sessionId
  const clientKey = req.socket.remoteAddress ?? 'unknown'
  const message = await authorInbox.addUserMessage(sessionId, payload?.content, clientKey)
  log('info', 'author_inbox_message_created', { requestId: id, sessionId, chars: message.content.length })
  sendJson(res, 201, { message }, id)
}

function adminTokenFrom(req) {
  const header = String(req.headers.authorization ?? '')
  return header.startsWith('Bearer ') ? header.slice(7).trim() : ''
}

async function handleAuthorAdminLogin(req, res, id) {
  consumeAdminLoginRate(req.socket.remoteAddress ?? 'unknown')
  const payload = await readJsonBody(req, 16384)
  const result = authorInbox.login(payload?.token)
  log('info', 'author_admin_login', { requestId: id })
  sendJson(res, 200, result, id)
}

async function handleAuthorAdminSessions(req, res, id) {
  const sessions = await authorInbox.listSessions(adminTokenFrom(req))
  sendJson(res, 200, { sessions }, id)
}

async function handleAuthorAdminSessionGet(req, res, id, sessionId) {
  const session = await authorInbox.getSession(adminTokenFrom(req), sessionId)
  sendJson(res, 200, { session }, id)
}

async function handleAuthorAdminReply(req, res, id, sessionId) {
  const payload = await readJsonBody(req, 16384)
  const message = await authorInbox.addAuthorReply(adminTokenFrom(req), sessionId, payload?.content)
  log('info', 'author_inbox_reply_created', { requestId: id, sessionId, chars: message.content.length })
  sendJson(res, 201, { message }, id)
}

async function serveStatic(pathname, res, id) {
  let relative = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '')
  if (relative === '' || relative === '.') relative = 'index.html'
  const filePath = resolve(distRoot, relative)
  if (filePath !== distRoot && !filePath.startsWith(distRoot + sep)) {
    throw new AppError(403, 'FORBIDDEN', '禁止访问。')
  }

  let target = filePath
  let body
  try {
    body = await readFile(target)
  } catch {
    if (extname(relative)) throw new AppError(404, 'NOT_FOUND', '资源不存在。')
    target = join(distRoot, 'index.html')
    body = await readFile(target)
  }

  const type = MIME[extname(target)] ?? 'application/octet-stream'
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': target.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Request-Id': id,
  })
  res.end(body)
}

const server = createServer(async (req, res) => {
  const id = requestId()
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

  try {
    if (url.pathname === '/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        provider: 'dashscope',
        model: config.model,
        providerReady: Boolean(config.apiKey),
        voiceReady: Boolean(config.apiKey),
        authorInboxReady: authorInbox.isAdminConfigured,
        cloudProfileReady: true,
        driftBottleReady: true,
        voice: {
          ttsModel: config.voiceTtsModel,
          ttsVoice: config.voiceTtsVoice,
          ttsFormat: config.voiceTtsFormat,
          ttsRate: config.voiceTtsRate,
          ttsSsml: config.voiceTtsSsml,
          ttsPauseMs: config.voiceTtsPauseMs,
          asrModel: config.voiceAsrModel,
          maxPerMinute: config.voiceMaxPerMinute,
        },
        limits: {
          dailyRequests: config.maxRequests,
          dailyTokens: config.maxTokens,
          reserveTokensPerRequest: config.reserveTokens,
        },
      }, id)
      return
    }

    // Anonymous cloud data substrate (local in-memory mirror of the PG store).
    if (url.pathname === '/api/sync/pull' && req.method === 'GET') {
      const deviceUid = url.searchParams.get('deviceUid') || ''
      const row = DEVICE_UID_PATTERN.test(deviceUid) ? cloudProfileStore.get(deviceUid) : null
      sendJson(res, 200, { ok: true, snapshot: row ? row.snapshot : null }, id)
      return
    }

    if (url.pathname === '/api/sync/push' && req.method === 'POST') {
      const payload = await readJsonBody(req, 256 * 1024)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)
        || !DEVICE_UID_PATTERN.test(payload.deviceUid || '')
        || !payload.snapshot || payload.snapshot.version !== 1) {
        throw new AppError(400, 'INVALID_SYNC', '同步数据格式不正确。')
      }
      cloudProfileStore.set(payload.deviceUid, {
        snapshot: payload.snapshot,
        updatedAt: new Date().toISOString(),
      })
      sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString() }, id)
      return
    }

    // 公共树洞漂流瓶集合：本地内存镜像（与云函数 PG 表同语义）。
    if (url.pathname === '/api/drift' && req.method === 'GET') {
      const bottles = [...driftBottleStore.values()]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 60).map(publicDriftBottle)
      sendJson(res, 200, { ok: true, bottles }, id)
      return
    }

    if (url.pathname === '/api/drift' && req.method === 'POST') {
      const payload = await readJsonBody(req, 16384)
      const bottle = payload && payload.bottle
      if (!bottle || typeof bottle.id !== 'string' || !/^db[_-][a-zA-Z0-9-]{6,80}$/.test(bottle.id)
        || !DEVICE_UID_PATTERN.test(bottle.deviceUid || '')
        || typeof bottle.nickname !== 'string' || !bottle.nickname.trim()
        || typeof bottle.content !== 'string' || !bottle.content.trim() || bottle.content.length > 200) {
        throw new AppError(400, 'INVALID_BOTTLE', '漂流瓶格式不正确。')
      }
      if (!driftBottleStore.has(bottle.id)) {
        driftBottleStore.set(bottle.id, {
          id: bottle.id, deviceUid: bottle.deviceUid, nickname: bottle.nickname.trim(),
          content: bottle.content.trim(), hugs: 0, echoes: [],
          createdAt: typeof bottle.createdAt === 'string' ? bottle.createdAt : new Date().toISOString(),
        })
      }
      sendJson(res, 201, { ok: true, bottle: publicDriftBottle(driftBottleStore.get(bottle.id)) }, id)
      return
    }

    if (url.pathname === '/api/drift/recall' && req.method === 'POST') {
      const payload = await readJsonBody(req, 16384)
      const row = driftBottleStore.get(payload?.id)
      if (row && row.deviceUid === payload?.deviceUid) driftBottleStore.delete(payload.id)
      sendJson(res, 200, { ok: true }, id)
      return
    }

    if (url.pathname === '/api/drift/hug' && req.method === 'POST') {
      const payload = await readJsonBody(req, 16384)
      const row = driftBottleStore.get(payload?.id)
      if (row) {
        row.hugs += 1
        const phrase = payload?.phrase
        if (typeof phrase === 'string' && WARM_PHRASES.includes(phrase)) row.echoes = [...row.echoes, phrase].slice(-8)
      }
      sendJson(res, 200, { ok: true, bottle: row ? publicDriftBottle(row) : null }, id)
      return
    }

    if (url.pathname === '/api/chat' && req.method === 'POST') {
      await handleChat(req, res, id)
      return
    }

    if (url.pathname === '/api/speech/tts' && req.method === 'POST') {
      await handleTts(req, res, id)
      return
    }

    if (url.pathname === '/api/speech/stt' && req.method === 'POST') {
      await handleStt(req, res, id)
      return
    }

    if (url.pathname === '/api/author-inbox' && req.method === 'GET') {
      await handleAuthorInboxGet(req, res, id, url)
      return
    }

    if (url.pathname === '/api/author-inbox' && req.method === 'POST') {
      await handleAuthorInboxPost(req, res, id)
      return
    }

    if (url.pathname === '/api/author-admin/login' && req.method === 'POST') {
      await handleAuthorAdminLogin(req, res, id)
      return
    }

    if (url.pathname === '/api/author-admin/sessions' && req.method === 'GET') {
      await handleAuthorAdminSessions(req, res, id)
      return
    }

    const adminSessionMatch = url.pathname.match(/^\/api\/author-admin\/sessions\/([^/]+)$/)
    if (adminSessionMatch && req.method === 'GET') {
      await handleAuthorAdminSessionGet(req, res, id, decodeURIComponent(adminSessionMatch[1]))
      return
    }

    const adminReplyMatch = url.pathname.match(/^\/api\/author-admin\/sessions\/([^/]+)\/replies$/)
    if (adminReplyMatch && req.method === 'POST') {
      await handleAuthorAdminReply(req, res, id, decodeURIComponent(adminReplyMatch[1]))
      return
    }

    if (url.pathname.startsWith('/api/')) {
      throw new AppError(404, 'NOT_FOUND', '接口不存在。')
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveStatic(url.pathname, res, id)
      return
    }

    throw new AppError(405, 'METHOD_NOT_ALLOWED', '不支持的请求方法。')
  } catch (error) {
    const typedError = error instanceof AppError
      || (Number.isInteger(error?.status) && error.status >= 400 && error.status < 600)
    const status = typedError ? error.status : 500
    const code = typedError && error.code ? error.code : 'INTERNAL_ERROR'
    const message = typedError && error.message ? error.message : '服务暂时不可用。'
    if (status >= 500) log('error', 'request_failed', { requestId: id, code })
    sendJson(res, status, { error: { code, message } }, id)
  }
})

server.listen(config.port, '127.0.0.1', () => {
  log('info', 'server_started', {
    port: config.port,
    model: config.model,
    providerReady: Boolean(config.apiKey),
  })
})

const shutdown = () => {
  log('info', 'server_shutdown', {})
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
