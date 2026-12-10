import { describe, expect, it, vi } from 'vitest'
import { sendChat } from './aiProvider'
import { CHAT_MODES, DEFAULT_CHAT_MODE, chatModeInstruction } from './chatModes'
import { detectHighRisk, isLateNight, shouldHintAfterTurns } from './safetyCare'
import type { ChatMessage } from '../types'

const messages: ChatMessage[] = [
  { id: '1', role: 'user', content: '我有点难过', createdAt: '2026-12-10T09:00:00.000Z' },
]

function stubOkFetch() {
  const mock = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({ reply: '我在这里。', source: 'http' }),
    }),
  )
  vi.stubGlobal('fetch', mock)
  return mock
}

describe('对话模式切换', () => {
  it('默认选中「只想被抱抱」，且提供两个选项', () => {
    expect(DEFAULT_CHAT_MODE).toBe('hug')
    expect(CHAT_MODES.map((item) => item.label)).toEqual(['只想被抱抱', '帮我理理头绪'])
  })

  it('两种模式的风格指令不同', () => {
    expect(chatModeInstruction('hug')).not.toBe(chatModeInstruction('sort'))
    expect(chatModeInstruction('hug')).toContain('温柔接纳')
    expect(chatModeInstruction('sort')).toContain('梳理')
  })
})

describe('安全兜底检测', () => {
  it('命中高危表达', () => {
    expect(detectHighRisk('我真的不想活了')).toBe(true)
    expect(detectHighRisk('想 自杀')).toBe(true)
    expect(detectHighRisk('活不下去')).toBe(true)
  })

  it('普通倾诉不误判', () => {
    expect(detectHighRisk('今天有点累')).toBe(false)
    expect(detectHighRisk('我好难过，想找人说说')).toBe(false)
  })

  it('深夜与多轮提醒条件', () => {
    expect(isLateNight(new Date(2026, 0, 1, 2, 30))).toBe(true)
    expect(isLateNight(new Date(2026, 0, 1, 12, 0))).toBe(false)
    expect(shouldHintAfterTurns(7)).toBe(false)
    expect(shouldHintAfterTurns(8)).toBe(true)
  })
})

describe('sendChat 请求上下文模式标识', () => {
  it('未指定模式时请求体与改动前一致', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    const mock = stubOkFetch()
    await sendChat(messages)
    const body = JSON.parse(String(mock.mock.calls[0][1]?.body))
    expect(body.mode).toBeUndefined()
    expect(body.messages.at(-1).content).toBe('我有点难过')
  })

  it('指定模式时携带 mode 与风格指令，且保留原话', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    const mock = stubOkFetch()
    await sendChat(messages, undefined, 'sort')
    const body = JSON.parse(String(mock.mock.calls[0][1]?.body))
    expect(body.mode).toBe('sort')
    expect(body.messages.at(-1).content).toContain(chatModeInstruction('sort'))
    expect(body.messages.at(-1).content).toContain('我有点难过')
  })
})
