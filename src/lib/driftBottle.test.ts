import { describe, expect, it, vi } from 'vitest'
import {
  DRIFT_MAX_CHARS, LOCAL_BOTTLES_KEY, RECALLED_KEY, SEED_BOTTLES, WARM_PHRASES,
  createNickname, fetchDriftBottles, findUndriftedEntry, isMyBottle, loadLocalBottles,
  loadRecalledIds, mergeBottles, persistLocalBottles, persistRecalledIds,
  publishDriftBottle, recallDriftBottle, sendWarmth, splitNickname, validateDriftContent,
  type DriftBottle,
} from './driftBottle'

const bottle = (overrides: Partial<DriftBottle> = {}): DriftBottle => ({
  id: 'db-test-1', deviceUid: 'dw_' + 'a'.repeat(32), nickname: '晚风里的小邮差',
  content: '今天散步看到了很好看的晚霞。', hugs: 0, echoes: [],
  createdAt: '2026-12-15T02:00:00.000Z', ...overrides,
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('树洞漂流瓶 · 发布校验（安全熔断 + 隐私特征）', () => {
  it('普通倾诉通过校验', () => {
    expect(validateDriftContent('今天散步看到了很好看的晚霞。')).toEqual({ ok: true })
    expect(validateDriftContent('  晚风很轻  ')).toEqual({ ok: true })
  })

  it('空内容与超长内容被拒绝', () => {
    expect(validateDriftContent('   ')).toEqual({ ok: false, reason: 'empty' })
    expect(validateDriftContent('啊'.repeat(DRIFT_MAX_CHARS + 1))).toEqual({ ok: false, reason: 'too_long' })
  })

  it('高危危机词命中安全熔断，禁止公开', () => {
    expect(validateDriftContent('我真的不想活了')).toEqual({ ok: false, reason: 'high_risk' })
    expect(validateDriftContent('I want to kill myself')).toEqual({ ok: false, reason: 'high_risk' })
    expect(validateDriftContent(' 不想 活 ')).toEqual({ ok: false, reason: 'high_risk' })
  })

  it('手机号 / 微信号 / QQ / 邮箱 / 身份证等隐私特征被拦截', () => {
    expect(validateDriftContent('加我微信 abc_12345 聊聊')).toEqual({ ok: false, reason: 'privacy' })
    expect(validateDriftContent('我的手机号 13800138000')).toEqual({ ok: false, reason: 'privacy' })
    expect(validateDriftContent('联系我 138 0013 8000')).toEqual({ ok: false, reason: 'privacy' })
    expect(validateDriftContent('QQ：123456789')).toEqual({ ok: false, reason: 'privacy' })
    expect(validateDriftContent('me@example.com 等你')).toEqual({ ok: false, reason: 'privacy' })
    expect(validateDriftContent('11010119900101123X')).toEqual({ ok: false, reason: 'privacy' })
  })

  it('隐私特征规范化后仍能拦截空格绕过，且不误伤普通数字', () => {
    expect(validateDriftContent('今天走了 3000 步')).toEqual({ ok: true })
    expect(validateDriftContent('wx  hello_2026')).toEqual({ ok: false, reason: 'privacy' })
  })
})

describe('树洞漂流瓶 · 昵称、合并与归属', () => {
  it('随机昵称由两段治愈词池组成且可拆分供 i18n 使用', () => {
    const nickname = createNickname(() => 0)
    const parts = splitNickname(nickname)
    expect(parts).not.toBeNull()
    expect(`${parts?.[0] ?? ''}${parts?.[1] ?? ''}`).toBe(nickname)
    expect(splitNickname('完全随机的名字')).toBeNull()
  })

  it('预置 6 条示例与 5 句短句齐备，零审核风险', () => {
    expect(SEED_BOTTLES).toHaveLength(6)
    expect(SEED_BOTTLES.every((item) => item.seeded && item.content.length > 10)).toBe(true)
    expect(WARM_PHRASES).toHaveLength(5)
    expect(new Set(WARM_PHRASES).size).toBe(5)
  })

  it('合并云端/本地/示例时保留本地 deviceUid 并取较大抱抱数', () => {
    const local = bottle({ deviceUid: 'dw_' + 'b'.repeat(32), hugs: 2 })
    const cloud = bottle({ deviceUid: '', hugs: 5, echoes: ['抱抱你，今天也辛苦啦'] })
    const [merged] = mergeBottles([cloud], [local], [])
    expect(merged.deviceUid).toBe('dw_' + 'b'.repeat(32))
    expect(merged.hugs).toBe(5)
    expect(merged.echoes).toEqual(['抱抱你，今天也辛苦啦'])
    expect(mergeBottles([cloud], [local], []).length).toBeGreaterThanOrEqual(7)
  })

  it('已撤回的瓶子永不在合并结果中复现', () => {
    const list = mergeBottles([], [bottle()], ['db-test-1'])
    expect(list.some((item) => item.id === 'db-test-1')).toBe(false)
    expect(list.length).toBe(SEED_BOTTLES.length)
  })

  it('我的瓶子归属判定与最近未漂流心情查找', () => {
    const uid = 'dw_' + 'c'.repeat(32)
    expect(isMyBottle(bottle({ deviceUid: uid }), uid)).toBe(true)
    expect(isMyBottle(SEED_BOTTLES[0], uid)).toBe(false)
    const entries = [
      { content: '早上的心情', createdAt: '2026-12-15T01:00:00.000Z' },
      { content: '晚上的心情', createdAt: '2026-12-15T09:00:00.000Z' },
    ]
    expect(findUndriftedEntry(entries, [])?.content).toBe('晚上的心情')
    expect(findUndriftedEntry(entries, [bottle({ content: '晚上的心情' })])?.content).toBe('早上的心情')
    expect(findUndriftedEntry(entries, [bottle({ content: '早上的心情' }), bottle({ content: '晚上的心情' })])).toBeNull()
  })

  it('本地存储读写与撤回标记容错', () => {
    const store = new Map<string, string>()
    const writer = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
    }
    persistLocalBottles([bottle()], writer)
    expect(loadLocalBottles(writer)).toHaveLength(1)
    persistRecalledIds(['db-test-1'], writer)
    expect(loadRecalledIds(writer)).toEqual(['db-test-1'])
    expect(writer.getItem(LOCAL_BOTTLES_KEY)).toBeTruthy()
    expect(writer.getItem(RECALLED_KEY)).toBeTruthy()
    writer.setItem(LOCAL_BOTTLES_KEY, '{bad json')
    expect(loadLocalBottles(writer)).toEqual([])
  })
})

describe('树洞漂流瓶 · 云端 API', () => {
  it('列表/发布/撤回/抱抱四个端点路径与载荷正确', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === '/api/drift' && !init?.method) return jsonResponse({ bottles: [bottle()] })
      if (url === '/api/drift' && init?.method === 'POST') {
        return jsonResponse({ bottle: JSON.parse(String(init.body)).bottle }, 201)
      }
      if (url === '/api/drift/recall') return jsonResponse({ ok: true })
      if (url === '/api/drift/hug') return jsonResponse({ bottle: bottle({ hugs: 1, echoes: [WARM_PHRASES[0]] }) })
      return jsonResponse({ error: { message: 'unexpected' } }, 404)
    })
    const apiFetch = fetchMock as unknown as typeof fetch

    expect(await fetchDriftBottles(apiFetch)).toHaveLength(1)
    expect(await publishDriftBottle(bottle(), apiFetch)).toMatchObject({ id: 'db-test-1' })
    await recallDriftBottle('db-test-1', 'dw_' + 'a'.repeat(32), apiFetch)
    expect(await sendWarmth('db-test-1', WARM_PHRASES[0], apiFetch)).toMatchObject({ hugs: 1 })
    const recallCall = fetchMock.mock.calls.find(([url]) => String(url) === '/api/drift/recall') as unknown as [string, RequestInit]
    expect(JSON.parse(String(recallCall[1].body))).toEqual({ id: 'db-test-1', deviceUid: 'dw_' + 'a'.repeat(32) })
  })

  it('云端失败抛出可读错误，供 UI 静默降级', async () => {
    const fetchMock = (async () => jsonResponse({ error: { message: '暂时连不上树洞' } }, 503)) as unknown as typeof fetch
    await expect(fetchDriftBottles(fetchMock)).rejects.toThrow('暂时连不上树洞')
  })
})
