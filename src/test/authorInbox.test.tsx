import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import { AuthorAdminView } from '../components/AuthorAdminView'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('作者信箱前端', () => {
  it('底部导航固定四个 Tab，访客会话 ID 持久化且发送后立即显示', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('/api/author-inbox?') && !init?.method) {
        return jsonResponse({ messages: [] })
      }
      if (url === '/api/author-inbox' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body))
        return jsonResponse({
          message: {
            id: 'server-message-1',
            role: 'user',
            content: body.content,
            createdAt: '2026-12-08T12:00:00.000Z',
          },
        }, 201)
      }
      return jsonResponse({ error: { message: 'unexpected' } }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    const first = render(<App />)
    expect(screen.getAllByRole('button', { name: /今日心情|心情历史|AI 陪伴|树洞信箱/ })).toHaveLength(4)
    fireEvent.click(screen.getByRole('button', { name: '树洞信箱' }))
    // 第 4 Tab 升级为「树洞信箱」，顶部轻量导航切到「给作者留言」后进入原信箱（45s 轮询不变）。
    fireEvent.click(screen.getByRole('button', { name: '给作者留言' }))

    expect(await screen.findByText('信箱还空着')).toBeTruthy()
    expect(screen.getByText(/不是冰冷的自动回复/)).toBeTruthy()
    expect(screen.getByText(/12356/)).toBeTruthy()
    const sessionId = localStorage.getItem('xiaow.authorSessionId.v1')
    expect(sessionId).toMatch(/^xiaow-/)

    fireEvent.change(screen.getByLabelText('写给作者的消息'), {
      target: { value: '想和作者分享一件小事。' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    expect(await screen.findByText('想和作者分享一件小事。')).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/author-inbox',
      expect.objectContaining({ method: 'POST' }),
    ))
    first.unmount()

    render(<App />)
    expect(localStorage.getItem('xiaow.authorSessionId.v1')).toBe(sessionId)
  })

  it('发送失败时恢复输入并显示友好错误', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith('/api/author-inbox?') && !init?.method) {
        return jsonResponse({ messages: [] })
      }
      return jsonResponse({ error: { message: '留言太频繁了，请稍后再试。' } }, 429)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '树洞信箱' }))
    fireEvent.click(screen.getByRole('button', { name: '给作者留言' }))
    await screen.findByText('信箱还空着')

    fireEvent.change(screen.getByLabelText('写给作者的消息'), {
      target: { value: '这条发送会失败' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect((await screen.findByRole('alert')).textContent).toContain('留言太频繁了')
    expect((screen.getByLabelText('写给作者的消息') as HTMLInputElement).value).toBe('这条发送会失败')
    expect(screen.queryByText('这条发送会失败')).toBeNull()
  })

  it('作者后台验证口令后可选择会话并人工回复', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/author-admin/login') {
        return jsonResponse({ ok: true })
      }
      if (url === '/api/author-admin/sessions' && !init?.method) {
        return jsonResponse({
          sessions: [{
            sessionId: 'xiaow-session-123456',
            createdAt: '2026-12-08T12:00:00.000Z',
            updatedAt: '2026-12-08T12:00:00.000Z',
            lastMessageAt: '2026-12-08T12:00:00.000Z',
            userMessageCount: 1,
            messageCount: 1,
            lastMessage: '想聊聊',
            lastMessageRole: 'user',
          }],
        })
      }
      if (url === '/api/author-admin/sessions/xiaow-session-123456') {
        return jsonResponse({
          session: {
            sessionId: 'xiaow-session-123456',
            messages: [{
              id: 'm1',
              role: 'user',
              content: '想聊聊',
              createdAt: '2026-12-08T12:00:00.000Z',
            }],
          },
        })
      }
      if (url.endsWith('/replies')) {
        return jsonResponse({
          message: {
            id: 'm2',
            role: 'author',
            content: '我在，愿意听。',
            createdAt: '2026-12-08T12:01:00.000Z',
          },
        }, 201)
      }
      return jsonResponse({ error: { message: 'unexpected' } }, 404)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<AuthorAdminView />)

    fireEvent.change(screen.getByLabelText('管理口令'), { target: { value: 'test-token' } })
    fireEvent.click(screen.getByRole('button', { name: '进入作者后台' }))
    expect(await screen.findByText('想聊聊')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('回复这位访客'), { target: { value: '我在，愿意听。' } })
    fireEvent.click(screen.getByRole('button', { name: '发送回复' }))
    expect(await screen.findByText('我在，愿意听。')).toBeTruthy()
  })
})
