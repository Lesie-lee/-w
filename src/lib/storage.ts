import type { MoodEntry } from '../types'
import { localDateKey } from './date'
import { isStickerKey } from './stickers'
import { normalizeBlocks } from './moodBlocks'
import { STORAGE_KEY, MAX_CONTENT_LENGTH } from './constants'

export { STORAGE_KEY, MAX_CONTENT_LENGTH }

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem'>

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isEntry(value: unknown): value is MoodEntry {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
    typeof item.content === 'string' &&
    typeof item.createdAt === 'string'
  )
}

export function loadEntries(storage: Reader = window.localStorage): MoodEntry[] {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isEntry)
  } catch {
    return []
  }
}

/**
 * 新记录始终追加，不覆盖同一天的既有记录。
 * 日期取自传入时刻的本地日期。
 */
export function saveEntry(
  content: string,
  now: Date = new Date(),
  storage: Writer = window.localStorage,
  sticker?: string,
  blocks?: string[],
): MoodEntry {
  const trimmed = content.trim()
  if (!trimmed) throw new Error('请先写下此刻的感受。')
  if (trimmed.length > MAX_CONTENT_LENGTH) {
    throw new Error(`单次记录请控制在 ${MAX_CONTENT_LENGTH} 字以内。`)
  }

  const entry: MoodEntry = {
    id: createId(),
    date: localDateKey(now),
    content: trimmed,
    createdAt: now.toISOString(),
    ...(isStickerKey(sticker) ? { sticker } : {}),
    ...(blocks ? { blocks: normalizeBlocks(blocks) } : {}),
  }
  const next = [...loadEntries(storage), entry]
  storage.setItem(STORAGE_KEY, JSON.stringify(next))
  return entry
}
