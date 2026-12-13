import type { MoodEntry } from '../types'
import { localDateKey } from './date'
import { isStickerKey, type StickerKey } from './stickers'
import { normalizeBlocks, representativeSticker } from './moodBlocks'

/**
 * 产品体验闭环 · 纯前端本地工具层
 * - 负面情绪智能路由判定
 * - 近 7 天情绪微周报
 * - 历史页隐私锁（localStorage 持久化）
 * - 全局呼吸安抚浮层触发
 * 零后端、零 API、零数据库依赖。
 */

/* ── 1. 负面情绪判定 ─────────────────────────────────────── */
/** 偏负向的贴纸键（今日心情页五选：开心/平静/幸福/低落/焦虑） */
const NEGATIVE_STICKERS = new Set<StickerKey>(['moon', 'cloud'])
/** 偏负向的情绪小块 id（来自 moodBlocks） */
const NEGATIVE_BLOCKS = new Set<string>([
  'wronged', // 委屈
  'anxious', // 焦虑
  'down',    // 低落
  'tired',   // 疲惫
  'empty-battery', // 快没电了
  'tangled', // 心里乱乱
  'want-vent', // 想倾诉
  'want-hug',  // 要抱抱
  'want-listen', // 想被听见
])

/** 命中任一负向信号即判定为偏负向（贴纸优先，其次情绪小块） */
export function isNegativeMood(sticker?: string, blocks?: string[]): boolean {
  if (sticker && isStickerKey(sticker) && NEGATIVE_STICKERS.has(sticker)) return true
  return normalizeBlocks(blocks ?? []).some((id) => NEGATIVE_BLOCKS.has(id))
}

/** 情绪疏导卡片文案（按命中来源给出不同温柔引导） */
export function supportLine(sticker?: string, blocks?: string[]): string {
  if (sticker === 'cloud' || (blocks ?? []).some((id) => id === 'anxious' || id === 'tangled')) {
    return '抱抱你，感受到你现在有些紧绷。要不要花 1 分钟，跟着小W做个深呼吸？'
  }
  if (sticker === 'moon' || (blocks ?? []).some((id) => id === 'down' || id === 'wronged')) {
    return '抱抱你，这几天辛苦啦。要不要花 1 分钟，跟着小W慢慢把节奏找回来？'
  }
  return '抱抱你，你现在的感受都值得被接住。要不要花 1 分钟，跟着小W做个深呼吸？'
}

/* ── 2. 近 7 天情绪微周报 ─────────────────────────────────── */
const CHEER: Record<StickerKey, string> = {
  sun: '保持这份晴朗，明天也要闪闪发光。',
  leaf: '稳稳的节奏，也是一种力量。',
  heart: '被幸福填满的这几天，要好好收藏。',
  star: '眼里有光，心里有盼头。',
  moon: '这几天辛苦了，允许自己慢慢来。',
  cloud: '紧绷的这几天，记得给呼吸一点空间。',
}

const FALLBACK_CHEER = '无论阴晴，你都认真在生活。小W 都看见了。'

export interface WeeklyDigest {
  days: number
  total: number
  topLabel: string | null
  topSticker: StickerKey | null
  cheer: string
  hasAny: boolean
}

/** 近 7 天（含今天）有记录的天数、最多出现的情绪标签与鼓励语。 */
export function weeklyDigest(entries: MoodEntry[]): WeeklyDigest {
  const today = new Date()
  const keys = new Set<string>()
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    keys.add(localDateKey(d))
  }
  const recent = entries.filter((entry) => keys.has(entry.date))
  if (recent.length === 0) {
    return { days: 0, total: 0, topLabel: null, topSticker: null, cheer: FALLBACK_CHEER, hasAny: false }
  }

  const byDate = new Set(recent.map((entry) => entry.date))
  const counts = new Map<StickerKey, number>()
  for (const entry of recent) {
    const key = isStickerKey(entry.sticker)
      ? entry.sticker
      : representativeSticker(entry.blocks ?? [])
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  let topSticker: StickerKey | null = null
  let max = 0
  for (const [key, count] of counts) {
    if (count > max) { max = count; topSticker = key }
  }
  const topLabel = topSticker
    ? ({ sun: '开心', leaf: '平静', heart: '幸福', moon: '有点低落', cloud: '有点焦虑', star: '有期待' }[topSticker])
    : null
  return {
    days: byDate.size,
    total: recent.length,
    topLabel,
    topSticker,
    cheer: topSticker ? CHEER[topSticker] : FALLBACK_CHEER,
    hasAny: true,
  }
}

/* ── 2b. 本地情绪规律洞察（纯计算，零网络请求） ───────────── */
/**
 * 从本地心情记录里找一条克制的观察：
 * - 优先识别「低落后重新好起来」的自我修复轨迹；
 * - 其次统计最常记录的时段（深夜/清晨/上午/午后/夜晚）。
 * 记录不足 2 条或没有稳定规律时返回 null，由调用方整行隐藏。
 */
export function moodPatternInsight(entries: MoodEntry[]): string | null {
  if (entries.length < 2) return null

  const ordered = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  let recoveries = 0
  for (let i = 1; i < ordered.length; i += 1) {
    const before = isNegativeMood(ordered[i - 1].sticker, ordered[i - 1].blocks)
    const after = isNegativeMood(ordered[i].sticker, ordered[i].blocks)
    if (before && !after) recoveries += 1
  }
  if (recoveries >= 2) return `最近有 ${recoveries} 次从低落慢慢走回来，你很会照顾自己。`
  if (recoveries === 1) return '低落后，你把自己慢慢找回来了，小W看见了。'

  const buckets = new Map<string, number>()
  for (const entry of entries) {
    const hour = new Date(entry.createdAt).getHours()
    const label = hour >= 23 || hour < 5 ? '深夜' : hour < 9 ? '清晨' : hour < 12 ? '上午' : hour < 18 ? '午后' : '夜晚'
    buckets.set(label, (buckets.get(label) ?? 0) + 1)
  }
  let top = ''
  let max = 0
  for (const [label, count] of buckets) {
    if (count > max) { max = count; top = label }
  }
  if (!top || max < 2) return null
  return `你最常在「${top}」写心情，那时的自己也被好好接住了。`
}

/* ── 3. 历史页隐私锁 ─────────────────────────────────────── */
const LOCK_KEY = 'xiaow.historyLock.v1'

interface HistoryLock {
  enabled: boolean
  pin: string
}

export function getHistoryLock(): HistoryLock | null {
  try {
    const raw = window.localStorage.getItem(LOCK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as HistoryLock
    if (parsed && parsed.enabled && /^\d{4}$/.test(String(parsed.pin))) return parsed
    return null
  } catch {
    return null
  }
}

export function isHistoryLockEnabled(): boolean {
  return getHistoryLock() !== null
}

export function setHistoryLock(pin: string): void {
  try {
    window.localStorage.setItem(LOCK_KEY, JSON.stringify({ enabled: true, pin }))
  } catch { /* 存储失败静默降级 */ }
}

export function clearHistoryLock(): void {
  try {
    window.localStorage.removeItem(LOCK_KEY)
  } catch { /* 静默 */ }
}

export function verifyHistoryLock(pin: string): boolean {
  const lock = getHistoryLock()
  return Boolean(lock && lock.pin === pin)
}

/* ── 4. 全局呼吸安抚浮层触发 ─────────────────────────────── */
export const BREATH_OPEN_EVENT = 'xiaow:breathing-open'

/** 从任意页面打开沉浸式呼吸安抚浮层（纯前端 CustomEvent，不依赖路由）。 */
export function openBreathing(): void {
  try {
    window.dispatchEvent(new CustomEvent(BREATH_OPEN_EVENT))
  } catch { /* 极端环境降级 */ }
}
