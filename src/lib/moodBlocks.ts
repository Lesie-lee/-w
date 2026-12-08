import type { StickerKey } from './stickers'
import { MAX_CONTENT_LENGTH } from './constants'

export type MoodDimension = 'emotion' | 'state' | 'need'

export interface MoodBlock {
  id: string
  label: string
  dimension: MoodDimension
  sticker?: StickerKey
}

/**
 * 三维心情小块：情绪 / 状态 / 需求。
 * 标签刻意避开已有精灵与快捷胶囊的文案，避免按钮重名影响可访问性查询。
 */
export const MOOD_BLOCKS: MoodBlock[] = [
  { id: 'tired', label: '疲惫', dimension: 'emotion', sticker: 'cloud' },
  { id: 'wronged', label: '委屈', dimension: 'emotion', sticker: 'heart' },
  { id: 'anxious', label: '焦虑', dimension: 'emotion', sticker: 'moon' },
  { id: 'glad', label: '开心', dimension: 'emotion', sticker: 'sun' },
  { id: 'calm', label: '平静', dimension: 'emotion', sticker: 'leaf' },
  { id: 'down', label: '低落', dimension: 'emotion', sticker: 'moon' },
  { id: 'empty-battery', label: '快没电了', dimension: 'state', sticker: 'cloud' },
  { id: 'spaced', label: '有点放空', dimension: 'state', sticker: 'leaf' },
  { id: 'tangled', label: '心里乱乱', dimension: 'state', sticker: 'moon' },
  { id: 'loose', label: '松松的', dimension: 'state', sticker: 'sun' },
  { id: 'want-hug', label: '要抱抱', dimension: 'need', sticker: 'heart' },
  { id: 'want-listen', label: '想被听见', dimension: 'need', sticker: 'star' },
  { id: 'want-quiet', label: '想静静', dimension: 'need', sticker: 'leaf' },
  { id: 'want-vent', label: '想倾诉', dimension: 'need', sticker: 'cloud' },
]

const DIMENSION_LABEL: Record<MoodDimension, string> = {
  emotion: '情绪',
  state: '状态',
  need: '需要',
}

export function blockIds(): string[] {
  return MOOD_BLOCKS.map((block) => block.id)
}

export function isMoodBlockId(value: unknown): value is string {
  return typeof value === 'string' && MOOD_BLOCKS.some((block) => block.id === value)
}

/** 过滤掉未知 id，保证旧数据或手改数据不会渲染出无效标签。 */
export function normalizeBlocks(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (isMoodBlockId(item) && !seen.has(item)) {
      seen.add(item)
      result.push(item)
    }
  }
  return result
}

/** 从组合里挑一个代表精灵，优先满足「需要」，其次「状态」，最后「情绪」。 */
export function representativeSticker(ids: string[]): StickerKey | undefined {
  const order: MoodDimension[] = ['need', 'state', 'emotion']
  for (const dimension of order) {
    const hit = ids
      .map((id) => MOOD_BLOCKS.find((block) => block.id === id))
      .find((block) => block?.dimension === dimension && block.sticker)
    if (hit?.sticker) return hit.sticker
  }
  return undefined
}

/** 把选中的小块拼成一条可保存、可发送给小W的「组合心情」。 */
export function composeMoodText(ids: string[], note: string): string {
  const normalized = normalizeBlocks(ids)
  const groups: string[] = []
  for (const dimension of ['emotion', 'state', 'need'] as MoodDimension[]) {
    const labels = normalized
      .map((id) => MOOD_BLOCKS.find((block) => block.id === id))
      .filter((block): block is MoodBlock => block?.dimension === dimension)
      .map((block) => block.label)
    if (labels.length > 0) groups.push(`${DIMENSION_LABEL[dimension]}：${labels.join('、')}`)
  }

  const core = groups.length > 0
    ? `组合心情｜${groups.join(' · ')}`
    : '组合心情｜随便记一笔'

  let tail = note.trim()
  if (!tail) {
    tail = normalized.includes('want-quiet') ? '想安静待一会儿。' : '此刻想被好好陪一会儿。'
  }
  const remain = Math.max(0, MAX_CONTENT_LENGTH - core.length - 1)
  return `${core}。${tail.slice(0, remain)}`
}

/** 历史回看时把小块 id 还原成可读标签。 */
export function blockLabels(ids: string[]): string[] {
  return normalizeBlocks(ids)
    .map((id) => MOOD_BLOCKS.find((block) => block.id === id)?.label)
    .filter((label): label is string => Boolean(label))
}
