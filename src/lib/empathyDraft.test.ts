import { describe, expect, it, vi } from 'vitest'
import { buildDraftInstruction, generateEmpathyDraft } from './empathyDraft'
import type { AuthorInboxMessage } from './authorInbox'

function msg(role: 'user' | 'author', content: string): AuthorInboxMessage {
  return { id: `${role}-${Math.random()}`, role, content, createdAt: '2026-12-10T00:00:00.000Z' }
}

describe('作者后台 AI 共情草稿', () => {
  it('上下文只包含访客留言，作者已发内容不进入草稿请求', () => {
    const instruction = buildDraftInstruction([
      msg('user', '我最近压力好大'),
      msg('author', '这是作者之前的回复'),
      msg('user', '总是睡不着'),
    ])
    expect(instruction).toContain('我最近压力好大')
    expect(instruction).toContain('总是睡不着')
    expect(instruction).not.toContain('这是作者之前的回复')
  })

  it('指令包含树洞人设、80-150 字与非说教约束', () => {
    const instruction = buildDraftInstruction([msg('user', '心情很低落')])
    expect(instruction).toContain('小W树洞陪伴人设')
    expect(instruction).toContain('80')
    expect(instruction).toContain('150')
    expect(instruction).toContain('非说教')
    expect(instruction).toContain('情绪背景')
  })

  it('复用现有 /chat 接口，请求体不含 mode 与鉴权字段', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    const mock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) => ({
        ok: true,
        json: async () => ({ reply: '我在这里陪你。', source: 'http' }),
      }),
    )
    vi.stubGlobal('fetch', mock)

    const result = await generateEmpathyDraft([msg('user', '我好难过')])
    expect(result.text).toBe('我在这里陪你。')
    expect(result.source).toBe('http')

    const [url, init] = mock.mock.calls[0]
    expect(String(url)).toContain('/chat')
    const body = JSON.parse(String(init?.body))
    expect(body.messages).toHaveLength(1)
    expect(body.messages[0].content).toContain('我好难过')
    expect(body.mode).toBeUndefined()
    const headers = init?.headers as Record<string, string>
    expect(headers.Authorization).toBeUndefined()
  })

  it('草稿请求不调用任何发送/回复接口', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'http')
    const urls: string[] = []
    vi.stubGlobal('fetch', vi.fn(
      async (input: RequestInfo | URL) => {
        urls.push(String(input))
        return { ok: true, json: async () => ({ reply: '草稿文本', source: 'http' }) }
      },
    ))
    await generateEmpathyDraft([msg('user', '有点累')])
    expect(urls.some((url) => url.includes('replies'))).toBe(false)
    expect(urls.some((url) => url.includes('author-inbox'))).toBe(false)
    expect(urls.every((url) => url.includes('/chat'))).toBe(true)
  })
})
