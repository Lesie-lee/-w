/**
 * 「树洞漂流瓶」公共数据层。
 *
 * 设计原则：
 * 1. 本地优先（localStorage），云端为 best-effort 公共集合，网络失败静默降级。
 * 2. 发布前必须过 validateDriftContent：复用既有 detectHighRisk 安全熔断，
 *    再叠加隐私特征（手机号/微信号/QQ/身份证/邮箱）校验，命中即禁止公开。
 * 3. 只公开随机治愈昵称 + 心情文字，不公开 deviceUid 之外的任何身份信息。
 */

import { apiUrl } from './apiBase'
import { detectHighRisk } from './safetyCare'

export interface DriftBottle {
  id: string
  /** 仅用于「我的瓶子」归属判定，不参与任何展示。 */
  deviceUid: string
  /** 随机治愈昵称（匿名）。 */
  nickname: string
  content: string
  hugs: number
  /** 收到的温暖短句回响（预设短句，非自由输入）。 */
  echoes: string[]
  createdAt: string
  /** 预置示例，仅本地渲染，不写入云端。 */
  seeded?: boolean
}

export type DriftRejectReason = 'empty' | 'too_long' | 'high_risk' | 'privacy'
export interface DriftValidation {
  ok: boolean
  reason?: DriftRejectReason
}

export const DRIFT_MAX_CHARS = 200
export const LOCAL_BOTTLES_KEY = 'xiaow.driftBottles.v1'
export const RECALLED_KEY = 'xiaow.driftRecalled.v1'

const NICK_PREFIX = ['晚风里的', '月亮下的', '云朵边的', '星子旁的', '慢慢来的', '捧着热茶的', '晒过太阳的', '轻轻走来的']
const NICK_SUFFIX = ['小树洞', '小信封', '小旅人', '小灯塔', '小云朵', '小邮差', '小蘑菇', '小星星', '小海盐', '小夜灯']

/** 5 句预设暖心短句：零审核风险的轻互动，不开放自由打字评论。 */
export const WARM_PHRASES = [
  '抱抱你，今天也辛苦啦',
  '你已经做得很好了，慢慢来',
  '晚风会替我轻轻抱一下你',
  '愿明天有一点点小确幸落到你身上',
  '我在这里听着呢，你不是一个人',
] as const

/** 6 条细腻真实的初始暖心示例，避免冷启动空白。 */
export const SEED_BOTTLES: DriftBottle[] = [
  {
    id: 'seed-1', deviceUid: 'seed', nickname: '晚风里的小邮差',
    content: '今天下班路上看到一只橘猫蹲在便利店门口，它看了我一眼，我居然就觉得今天也没那么糟。',
    hugs: 12, echoes: ['抱抱你，今天也辛苦啦', '愿明天有一点点小确幸落到你身上'],
    createdAt: '2026-12-12T21:14:00.000Z', seeded: true,
  },
  {
    id: 'seed-2', deviceUid: 'seed', nickname: '捧着热茶的小云朵',
    content: '给妈妈打了很久的电话，没说工作上的委屈，只听她讲楼下新开的花。挂掉之后，好像被轻轻接住了。',
    hugs: 8, echoes: ['你已经做得很好了，慢慢来'],
    createdAt: '2026-12-13T08:32:00.000Z', seeded: true,
  },
  {
    id: 'seed-3', deviceUid: 'seed', nickname: '慢慢来的小旅人',
    content: '面试又没过。坐在地铁上把耳机摘下来，听见旁边有人在笑，忽然觉得日子还是会一点点往前走的。',
    hugs: 21, echoes: ['我在这里听着呢，你不是一个人', '抱抱你，今天也辛苦啦'],
    createdAt: '2026-12-13T13:05:00.000Z', seeded: true,
  },
  {
    id: 'seed-4', deviceUid: 'seed', nickname: '星子旁的小蘑菇',
    content: '一个人搬完了最后一箱书，坐在地板上喝了杯温水。虽然房间还乱着，但这是完完全全属于我的角落了。',
    hugs: 15, echoes: ['你已经做得很好了，慢慢来'],
    createdAt: '2026-12-14T02:41:00.000Z', seeded: true,
  },
  {
    id: 'seed-5', deviceUid: 'seed', nickname: '晒过太阳的小信封',
    content: '很久没联系的朋友忽然发来一张旧合照，说「想起你了」。原来被人记得是这样轻又这样暖的一件事。',
    hugs: 19, echoes: ['愿明天有一点点小确幸落到你身上'],
    createdAt: '2026-12-14T10:20:00.000Z', seeded: true,
  },
  {
    id: 'seed-6', deviceUid: 'seed', nickname: '月亮下的小灯塔',
    content: '今天什么都没做成，只是把被子晒了、给绿植浇了水。晚上躺下来闻到太阳的味道，决定不责怪自己了。',
    hugs: 26, echoes: ['抱抱你，今天也辛苦啦', '晚风会替我轻轻抱一下你'],
    createdAt: '2026-12-14T15:48:00.000Z', seeded: true,
  },
]

/** 隐私特征：手机号、微信号、QQ、身份证、邮箱、长数字串。 */
const PRIVACY_PATTERNS: RegExp[] = [
  /(?<!\d)1[3-9]\d{9}(?!\d)/,
  /(?:微信|weixin|wechat|wx|vx|v信|加我|联系我)\s*[:：是]?\s*[a-zA-Z][-_a-zA-Z0-9]{4,19}/i,
  /(?:QQ|qq|扣扣)\s*[:：]?\s*\d{5,12}/,
  /(?<!\d)\d{17}[\dXx](?!\d)/,
  /[\w.+-]+@[\w-]+\.[\w.]+/,
  /(?<!\d)\d{11,}(?!\d)/,
]

/** 发布前校验：高危危机词（复用安全熔断）+ 隐私特征。 */
export function validateDriftContent(text: string): DriftValidation {
  const trimmed = (text || '').trim()
  if (!trimmed) return { ok: false, reason: 'empty' }
  if (trimmed.length > DRIFT_MAX_CHARS) return { ok: false, reason: 'too_long' }
  if (detectHighRisk(trimmed)) return { ok: false, reason: 'high_risk' }
  const normalized = trimmed.replace(/\s+/g, '')
  if (PRIVACY_PATTERNS.some((pattern) => pattern.test(normalized))) return { ok: false, reason: 'privacy' }
  return { ok: true }
}

/** 随机治愈昵称：两段词池组合，不含任何身份信息。 */
export function createNickname(random: () => number = Math.random): string {
  const pick = <T,>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]
  return `${pick(NICK_PREFIX)}${pick(NICK_SUFFIX)}`
}

/** 昵称拆成前后两段，供英文态分别查 i18n 字典（不翻译用户原创心事）。 */
export function splitNickname(nickname: string): [string, string] | null {
  const prefix = NICK_PREFIX.find((item) => nickname.startsWith(item))
  const suffix = NICK_SUFFIX.find((item) => nickname.endsWith(item))
  return prefix && suffix && prefix.length + suffix.length === nickname.length ? [prefix, suffix] : null
}

export function createBottleId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `db-${crypto.randomUUID()}`
  return `db-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storageOrNull(): Storage | null {
  try { return window.localStorage } catch { return null }
}

function isBottle(value: unknown): value is DriftBottle {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string' && typeof item.content === 'string'
    && typeof item.nickname === 'string' && typeof item.createdAt === 'string'
}

function safeBottle(value: unknown): DriftBottle | null {
  if (!isBottle(value)) return null
  const item = value as unknown as DriftBottle
  return {
    ...item,
    hugs: Number.isFinite(item.hugs) ? Math.max(0, item.hugs) : 0,
    echoes: Array.isArray(item.echoes) ? item.echoes.filter((v): v is string => typeof v === 'string').slice(-8) : [],
  }
}

export function loadLocalBottles(reader: Reader | null = storageOrNull()): DriftBottle[] {
  try {
    const parsed: unknown = JSON.parse(reader?.getItem(LOCAL_BOTTLES_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.map(safeBottle).filter((v): v is DriftBottle => v !== null) : []
  } catch { return [] }
}

export function persistLocalBottles(bottles: DriftBottle[], writer: Writer | null = storageOrNull()): void {
  try { writer?.setItem(LOCAL_BOTTLES_KEY, JSON.stringify(bottles)) } catch { /* silent degrade */ }
}

export function loadRecalledIds(reader: Reader | null = storageOrNull()): string[] {
  try {
    const parsed: unknown = JSON.parse(reader?.getItem(RECALLED_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch { return [] }
}

export function persistRecalledIds(ids: string[], writer: Writer | null = storageOrNull()): void {
  try { writer?.setItem(RECALLED_KEY, JSON.stringify(ids.slice(-200))) } catch { /* silent degrade */ }
}

/** 云端 + 本地 + 预置示例合并（按 id 去重，已撤回的永不复现），按时间倒序。 */
export function mergeBottles(cloud: DriftBottle[], local: DriftBottle[], recalledIds: string[] = []): DriftBottle[] {
  const recalled = new Set(recalledIds)
  const byId = new Map<string, DriftBottle>()
  // 本地最后合并：云端列表不下发 deviceUid（隐私保护），归属信息以本地为准。
  for (const bottle of [...SEED_BOTTLES, ...cloud, ...local]) {
    if (recalled.has(bottle.id)) continue
    const prev = byId.get(bottle.id)
    if (!prev) { byId.set(bottle.id, { ...bottle }); continue }
    const winner = bottle.hugs > prev.hugs || bottle.echoes.length > prev.echoes.length ? bottle : prev
    byId.set(bottle.id, {
      ...winner,
      deviceUid: bottle.deviceUid || prev.deviceUid || winner.deviceUid || '',
      hugs: Math.max(prev.hugs, bottle.hugs),
      echoes: winner.echoes.length >= prev.echoes.length ? winner.echoes : prev.echoes,
      seeded: bottle.seeded ?? prev.seeded,
    })
  }
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function isMyBottle(bottle: DriftBottle, deviceUid: string): boolean {
  return Boolean(deviceUid) && !bottle.seeded && bottle.deviceUid === deviceUid
}

/** 找出最近一条尚未漂流的今日心情内容（供「一键补投」）。 */
export function findUndriftedEntry(
  entries: { content: string; createdAt: string }[],
  bottles: DriftBottle[],
): { content: string; createdAt: string } | null {
  const drifted = new Set(bottles.map((bottle) => bottle.content.trim()))
  return [...entries]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .find((entry) => entry.content.trim() && !drifted.has(entry.content.trim())) ?? null
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({})) as T & { error?: { message?: string } }
  if (!response.ok) throw new Error(data.error?.message ?? '暂时连不上树洞，请稍后再试。')
  return data
}

const fetchOrGlobal = (fetchImpl?: typeof fetch): typeof fetch => fetchImpl || (typeof fetch !== 'undefined' ? fetch : (() => Promise.reject(new Error('no_fetch'))) as unknown as typeof fetch)

export async function fetchDriftBottles(fetchImpl?: typeof fetch): Promise<DriftBottle[]> {
  const response = await fetchOrGlobal(fetchImpl)(apiUrl('/drift'), { headers: { Accept: 'application/json' }, cache: 'no-store' })
  const data = await readResponse<{ bottles: DriftBottle[] }>(response)
  return Array.isArray(data.bottles) ? data.bottles.map(safeBottle).filter((v): v is DriftBottle => v !== null) : []
}

export async function publishDriftBottle(bottle: DriftBottle, fetchImpl?: typeof fetch): Promise<DriftBottle> {
  const response = await fetchOrGlobal(fetchImpl)(apiUrl('/drift'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ bottle }),
  })
  const data = await readResponse<{ bottle: DriftBottle }>(response)
  return safeBottle(data.bottle) ?? bottle
}

export async function recallDriftBottle(id: string, deviceUid: string, fetchImpl?: typeof fetch): Promise<void> {
  const response = await fetchOrGlobal(fetchImpl)(apiUrl('/drift/recall'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ id, deviceUid }),
  })
  await readResponse<{ ok: boolean }>(response)
}

export async function sendWarmth(id: string, phrase: string, fetchImpl?: typeof fetch): Promise<DriftBottle | null> {
  const response = await fetchOrGlobal(fetchImpl)(apiUrl('/drift/hug'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ id, phrase }),
  })
  const data = await readResponse<{ bottle: DriftBottle }>(response)
  return safeBottle(data.bottle)
}
