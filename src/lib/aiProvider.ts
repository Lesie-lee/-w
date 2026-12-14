import type { ChatMessage } from '../types'
import { apiUrl } from './apiBase'
import { createMockReply } from './mockProvider'
import { chatModeInstruction, type ChatMode } from './chatModes'

export type ProviderName = 'mock' | 'http'

export interface ChatResult {
  reply: string
  source: ProviderName
  model?: string
}

export interface ProviderHealth {
  ok: boolean
  provider: string
  model: string
  providerReady: boolean
  limits: {
    dailyRequests: number
    dailyTokens: number
    reserveTokensPerRequest: number
  }
}

export function getProviderName(): ProviderName {
  return import.meta.env.VITE_AI_PROVIDER === 'http' ? 'http' : 'mock'
}

function sessionId(): string {
  try {
    const existing = sessionStorage.getItem('xiaow.sessionId')
    if (existing) return existing
    const created = `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    sessionStorage.setItem('xiaow.sessionId', created)
    return created
  } catch {
    return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  }
}

// 英文模式下仅追加到「发往接口的文本副本」末尾的语言约束；中文模式不追加。
const ENGLISH_REPLY_HINT = '\n\n(Please reply warmly, concisely, and naturally in English only.)'

function wireMessages(messages: ChatMessage[], chatMode?: ChatMode, lang?: 'zh' | 'en') {
  const wired = messages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .slice(-10)
    .map(({ role, content }) => ({ role, content }))
  // 只在发送给后端的副本上注入风格指令；本地对话记录与历史不受影响。
  // 未传 chatMode 时行为与改动前完全一致。
  if (chatMode) {
    const last = wired[wired.length - 1]
    if (last && last.role === 'user') {
      last.content = `${chatModeInstruction(chatMode)}\n\n${last.content}`
    }
  }
  // 英文模式：仅在发送副本末尾追加语言约束；wired 为独立对象，UI 气泡仍用原始输入。
  // lang 非 'en'（含未传）时不追加，中文模式请求文本与改动前完全一致。
  if (lang === 'en') {
    const last = wired[wired.length - 1]
    if (last && last.role === 'user') {
      last.content = `${last.content}${ENGLISH_REPLY_HINT}`
    }
  }
  return wired
}

export async function fetchProviderHealth(signal?: AbortSignal): Promise<ProviderHealth> {
  const response = await fetch(apiUrl('/health'), { signal })
  if (!response.ok) throw new Error('暂时无法获取服务状态。')
  const data: unknown = await response.json()
  if (!data || typeof data !== 'object') throw new Error('服务状态格式异常。')
  return data as ProviderHealth
}

function friendlyError(status: number, payload: unknown): Error {
  const detail = payload && typeof payload === 'object' && 'error' in payload
    ? (payload as { error?: { message?: unknown } }).error?.message
    : undefined
  if (typeof detail === 'string' && detail) return new Error(detail)
  if (status === 429) return new Error('今天的陪伴额度已用完，明天再来吧。')
  if (status === 503) return new Error('模型服务尚未配置，当前为演示模式。')
  if (status >= 500) return new Error('模型服务暂时不可用，请稍后再试。')
  return new Error('发送失败，请稍后再试。')
}

export async function sendChat(
  messages: ChatMessage[],
  signal?: AbortSignal,
  chatMode?: ChatMode,
  lang?: 'zh' | 'en',
): Promise<ChatResult> {
  if (getProviderName() === 'mock') {
    const lastUser = [...messages].reverse().find((message) => message.role === 'user')
    return { reply: createMockReply(lastUser?.content ?? ''), source: 'mock' }
  }

  let response: Response
  try {
    response = await fetch(apiUrl('/chat'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Session-Id': sessionId(),
      },
      body: JSON.stringify({
        messages: wireMessages(messages, chatMode, lang),
        // 非 'voice' 值在云函数侧安全忽略，仅作请求上下文的模式标识。
        ...(chatMode ? { mode: chatMode } : {}),
      }),
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('暂时无法连接陪伴服务，请稍后再试。')
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('服务响应异常，请稍后再试。')
  }

  if (!response.ok) throw friendlyError(response.status, payload)
  if (!payload || typeof payload !== 'object' || !('reply' in payload)) {
    throw new Error('服务响应异常，请稍后再试。')
  }

  const result = payload as { reply?: unknown; model?: unknown; source?: unknown }
  if (typeof result.reply !== 'string' || !result.reply.trim()) {
    throw new Error('服务没有返回内容，请再试一次。')
  }
  return {
    reply: result.reply.trim(),
    source: result.source === 'http' ? 'http' : 'mock',
    model: typeof result.model === 'string' ? result.model : undefined,
  }
}
