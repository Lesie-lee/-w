import { isStickerKey, type StickerKey } from './stickers'
import { normalizeBlocks } from './moodBlocks'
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

/* ── 4. 全局呼吸安抚浮层触发 ─────────────────────────────── */
export const BREATH_OPEN_EVENT = 'xiaow:breathing-open'

/** 从任意页面打开沉浸式呼吸安抚浮层（纯前端 CustomEvent，不依赖路由）。 */
export function openBreathing(): void {
  try {
    window.dispatchEvent(new CustomEvent(BREATH_OPEN_EVENT))
  } catch { /* 极端环境降级 */ }
}
