import { describe, expect, it, vi } from 'vitest'
import { fetchProviderHealth, getProviderName, sendChat } from './aiProvider'
import type { ChatMessage } from '../types'

const messages: ChatMessage[] = [
  { id: '1', role: 'user', content: '我有点焦虑', createdAt: '2026-12-07T09:00:00.000Z' },
]

function stubFetch(result: { ok: boolean; status?: number; json: () => Promise<unknown> }) {
  const mock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => result)
  vi.stubGlobal('fetch', mock)
  return mock
}

describe('AI Provider', () => {
  it('默认使用 Mock，不发起网络请求', async () => {
    const fetchMock = stubFetch({ ok: false, json: async () => ({}) })
    expect(getProviderName()).toBe('mock')
    const result = await sendChat(messages)
    expect(result.source).toBe('mock')
    expect(result.reply).toContain('焦虑的时候')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('http 模式发送结构化请求并接收真实回复', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    const fetchMock = stubFetch({
      ok: true,
      json: async () => ({ reply: '我在这里，愿意听你说。', model: 'qwen-plus', source: 'http' }),
    })

    const result = await sendChat(messages)
    expect(result).toEqual({ reply: '我在这里，愿意听你说。', source: 'http', model: 'qwen-plus' })

    const [, init] = fetchMock.mock.calls[0]
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body)).messages.at(-1).content).toBe('我有点焦虑')
  })

  it('把额度错误映射为用户友好提示', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    stubFetch({
      ok: false,
      status: 429,
      json: async () => ({ error: { code: 'DAILY_REQUEST_LIMIT', message: '今天的陪伴次数已用完，明天再来吧。' } }),
    })
    await expect(sendChat(messages)).rejects.toThrow('今天的陪伴次数已用完')
  })

  it('读取服务端健康状态', async () => {
    stubFetch({
      ok: true,
      json: async () => ({
        ok: true,
        provider: 'dashscope',
        model: 'qwen-plus',
        providerReady: true,
        limits: { dailyRequests: 200, dailyTokens: 200000, reserveTokensPerRequest: 2400 },
      }),
    })
    const health = await fetchProviderHealth()
    expect(health.providerReady).toBe(true)
    expect(health.model).toBe('qwen-plus')
  })
})
