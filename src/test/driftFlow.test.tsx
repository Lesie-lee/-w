import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { LOCAL_BOTTLES_KEY, RECALLED_KEY, WARM_PHRASES, SEED_BOTTLES } from '../lib/driftBottle'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function stubDriftApi() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === '/api/drift' && !init?.method) return jsonResponse({ bottles: [] })
    if (url === '/api/drift' && init?.method === 'POST') {
      return jsonResponse({ bottle: JSON.parse(String(init.body)).bottle }, 201)
    }
    if (url === '/api/drift/recall') return jsonResponse({ ok: true })
    if (url === '/api/drift/hug') return jsonResponse({ bottle: null })
    return jsonResponse({ error: { message: 'unexpected' } }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const localBottles = () => JSON.parse(window.localStorage.getItem(LOCAL_BOTTLES_KEY) ?? '[]')
const moodEntries = () => JSON.parse(window.localStorage.getItem('xiaow.moodEntries.v1') ?? '[]')
const typeMood = (value: string) => fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value } })
const goTreeHole = () => fireEvent.click(screen.getByRole('button', { name: '树洞信箱' }))

beforeEach(() => { stubDriftApi() })

describe('Step 36 · 保存心情双选 + 解释确认弹窗', () => {
  it('双卡片替换单一保存按钮，副标题与图标齐备', () => {
    render(<App />)
    expect(document.querySelector('.home-save-btn')).toBeNull()
    expect(document.querySelectorAll('.drift-choice')).toHaveLength(2)
    expect(screen.getByRole('button', { name: '保存今天的心情' })).toBeTruthy()
    expect(screen.getByText('仅自己看')).toBeTruthy()
    expect(screen.getByText('仅保存在个人历史记录中')).toBeTruthy()
    expect(screen.getByText('放进树洞漂流')).toBeTruthy()
    expect(screen.getByText('匿名发布收获温暖抱抱')).toBeTruthy()
    expect(document.querySelectorAll('.drift-choice-icon svg').length).toBeGreaterThanOrEqual(2)
  })

  it('仅自己看：直接私密保存，原有历史记录流程与基线一致', () => {
    render(<App />)
    typeMood('只写给自己看的一句话')
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    expect(moodEntries().some((entry: { content: string }) => entry.content === '只写给自己看的一句话')).toBe(true)
    expect(localBottles()).toHaveLength(0)
    expect(screen.getByText('保存成功，已记录今天的心情。')).toBeTruthy()
  })

  it('放进树洞漂流：解释确认弹窗含图标/标题/说明/双胶囊按钮，可取消', () => {
    render(<App />)
    typeMood('想把这句心事交给晚风')
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    expect(screen.getByRole('dialog', { name: '匿名放进树洞漂流？' })).toBeTruthy()
    expect(screen.getByText(/系统将自动生成随机治愈昵称并隐藏你的身份/)).toBeTruthy()
    expect(screen.getByText(/你可随时在树洞页面中撤回/)).toBeTruthy()
    expect(document.querySelector('.drift-dialog-icon svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: '取消' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '确认漂流' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localBottles()).toHaveLength(0)
  })

  it('确认漂流：同时写入个人历史与公共集合，轻提示可跳树洞', async () => {
    const fetchMock = stubDriftApi()
    render(<App />)
    typeMood('想把这句心事交给晚风')
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    fireEvent.click(screen.getByRole('button', { name: '确认漂流' }))

    const toast = screen.getByRole('status')
    expect(toast.textContent).toContain('你的漂流瓶已顺着晚风出发啦，去树洞看看')
    expect(moodEntries().some((entry: { content: string }) => entry.content === '想把这句心事交给晚风')).toBe(true)
    const bottles = localBottles()
    expect(bottles).toHaveLength(1)
    expect(bottles[0].nickname).toBeTruthy()
    expect(bottles[0].deviceUid).toMatch(/^dw_[a-f0-9]{32}$/)
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url) === '/api/drift')).toBe(true))

    fireEvent.click(toast)
    expect(document.querySelector('.treehole-view')).not.toBeNull()
    expect(document.querySelector('.drift-card.is-mine')).not.toBeNull()
    expect(screen.getAllByText('我的瓶子').length).toBeGreaterThan(0)
    expect(screen.getByText('想把这句心事交给晚风')).toBeTruthy()
  })

  it('高危危机词命中安全熔断：禁止公开，仅留在本地历史并温和提示', () => {
    stubDriftApi()
    render(<App />)
    typeMood('我真的不想活了')
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    fireEvent.click(screen.getByRole('button', { name: '确认漂流' }))
    expect(screen.getByRole('status').textContent).toContain('仅保存在本地历史记录中')
    expect(localBottles()).toHaveLength(0)
    expect(moodEntries().some((entry: { content: string }) => entry.content === '我真的不想活了')).toBe(true)
  })

  it('手机号 / 微信号等隐私特征拦截：禁止公开，仅留在本地历史', () => {
    render(<App />)
    typeMood('加我微信 abc_12345 聊聊吧')
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    fireEvent.click(screen.getByRole('button', { name: '确认漂流' }))
    expect(screen.getByRole('status').textContent).toContain('没有放进公开树洞')
    expect(localBottles()).toHaveLength(0)
    expect(moodEntries().length).toBe(1)

    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '我的手机号 13800138000' } })
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    fireEvent.click(screen.getByRole('button', { name: '确认漂流' }))
    expect(localBottles()).toHaveLength(0)
  })
})

describe('Step 36 · 第 4 Tab 树洞信箱', () => {
  it('保持底部 4 Tab，顶部提供树洞漂流瓶 | 给作者留言切换', () => {
    render(<App />)
    expect(screen.getAllByRole('button', { name: /今日心情|心情历史|AI 陪伴|树洞信箱/ })).toHaveLength(4)
    goTreeHole()
    expect(screen.getByRole('button', { name: '树洞漂流瓶' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '给作者留言' })).toBeTruthy()
    expect(document.querySelector('.mailbox-top-nav')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '给作者留言' }))
    expect(document.querySelector('.author-inbox-view')).not.toBeNull()
  })

  it('预置 6 条暖心示例避免冷启动空白，筛选胶囊与 + 投递心事入口齐备', () => {
    render(<App />)
    goTreeHole()
    expect(screen.getByRole('button', { name: '全部漂流瓶' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '我放进的瓶子' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '+ 投递心事' })).toBeTruthy()
    expect(document.querySelectorAll('.drift-card').length).toBe(SEED_BOTTLES.length)
    expect(screen.getByText(SEED_BOTTLES[0].content)).toBeTruthy()
    // 他人卡片只有抱抱与送一句温暖，不提供撤回
    expect(screen.queryByRole('button', { name: '撤回漂流' })).toBeNull()
  })

  it('我放进的瓶子筛选 + 撤回：从公开树洞移除，个人历史记录完整保留', () => {
    render(<App />)
    typeMood('想被撤回的一句心事')
    fireEvent.click(screen.getByRole('button', { name: '放进树洞漂流' }))
    fireEvent.click(screen.getByRole('button', { name: '确认漂流' }))
    goTreeHole()
    fireEvent.click(screen.getByRole('button', { name: '我放进的瓶子' }))
    expect(document.querySelectorAll('.drift-card')).toHaveLength(1)
    expect(screen.getByText('想被撤回的一句心事')).toBeTruthy()
    expect(screen.getByRole('button', { name: '撤回漂流' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '撤回漂流' }))
    expect(screen.queryByText('想被撤回的一句心事')).toBeNull()
    expect(JSON.parse(window.localStorage.getItem(RECALLED_KEY) ?? '[]')).toHaveLength(1)
    expect(moodEntries().some((entry: { content: string }) => entry.content === '想被撤回的一句心事')).toBe(true)
  })

  it('抱抱计数与送一句温暖：只用 5 句预设短句，零自由输入', () => {
    render(<App />)
    goTreeHole()
    const firstHug = screen.getAllByRole('button', { name: /抱抱 · / })[0]
    const before = Number(firstHug.textContent?.split('·')[1]?.trim())
    fireEvent.click(firstHug)
    expect(Number(screen.getAllByRole('button', { name: /抱抱 · / })[0].textContent?.split('·')[1]?.trim())).toBe(before + 1)

    fireEvent.click(screen.getAllByRole('button', { name: /送一句温暖/ })[0])
    expect(document.querySelectorAll('.drift-phrase')).toHaveLength(WARM_PHRASES.length)
    expect(document.querySelector('.drift-warm-dialog textarea')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: WARM_PHRASES[0] }))
    expect(screen.getByRole('status').textContent).toContain('已替你把这句温暖送出去')
  })

  it('+ 投递心事：直接写一句匿名投出，并可一键补投最近未漂流的今日心情', () => {
    render(<App />)
    // 先选「仅自己看」保存一条，模拟可补投的场景
    typeMood('先前只给自己看的一句话')
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    fireEvent.click(screen.getByRole('button', { name: '今日心情' }))
    goTreeHole()
    fireEvent.click(screen.getByRole('button', { name: '+ 投递心事' }))
    expect(screen.getByRole('dialog', { name: '投递心事' })).toBeTruthy()
    // 一键补投最近一条未漂流的今日心情
    fireEvent.click(screen.getByRole('button', { name: /一键投递最近一条今日心情/ }))
    expect(screen.getByText('先前只给自己看的一句话')).toBeTruthy()
    expect(localBottles()).toHaveLength(1)

    // 再直接写一句投出
    fireEvent.click(screen.getByRole('button', { name: '+ 投递心事' }))
    fireEvent.change(screen.getByLabelText('写一句心事'), { target: { value: '此刻写下的一句轻心事' } })
    fireEvent.click(screen.getByRole('button', { name: '确认投递' }))
    expect(screen.getByText('此刻写下的一句轻心事')).toBeTruthy()
    expect(localBottles()).toHaveLength(2)
  })

  it('补投弹窗同样执行高危词与隐私校验', () => {
    render(<App />)
    goTreeHole()
    fireEvent.click(screen.getByRole('button', { name: '+ 投递心事' }))
    fireEvent.change(screen.getByLabelText('写一句心事'), { target: { value: '我不想活了' } })
    fireEvent.click(screen.getByRole('button', { name: '确认投递' }))
    expect(screen.getByRole('status').textContent).toContain('先不把它放进公开树洞')
    expect(localBottles()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('写一句心事'), { target: { value: '加我微信 abc_12345' } })
    fireEvent.click(screen.getByRole('button', { name: '确认投递' }))
    expect(localBottles()).toHaveLength(0)
  })
})
