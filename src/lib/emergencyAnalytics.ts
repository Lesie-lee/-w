/**
 * 情绪急救工具 · 独立埋点模块（P1 / PRD FR-09）
 *
 * 设计约束（来自 PRD v1.0）：
 *  - 不触碰 analytics.ts（12 项保护文件之一，其 AnalyticsEvent 为封闭联合类型）。
 *  - 沿用 privacy-first：只记录类型/时长/布尔，绝不记录自由文本情绪内容。
 *  - 尊重 analytics.ts 的 opt-out 开关（读取同一 key，但只读不改）。
 *  - 本地队列优先、静默降级：埋点失败绝不阻塞陪伴体验。
 *  - 不主动上报：与现有 analytics 约定一致，由宿主统一 drain（本期仅入队）。
 */

export const EMERGENCY_QUEUE_KEY = 'xiaow.emergency.analytics.queue.v1'
export const EMERGENCY_MAX_QUEUE = 200
/** 与 analytics.ts 共用 opt-out 键（只读），保持一致的用户选择。 */
const OPTOUT_KEY = 'xiaow.analytics.optout.v1'

export type EmergencyToolId = 'butterfly' | 'breath' | 'brake'

export type EmergencyEvent =
  | { name: 'emergency_entry_show'; props: { mood_type: string; source: string } }
  | { name: 'emergency_tool_start'; props: { tool_id: EmergencyToolId } }
  | { name: 'emergency_tool_complete'; props: { tool_id: EmergencyToolId; duration_sec: number } }
  | { name: 'emergency_tool_exit'; props: { tool_id: EmergencyToolId; at_step: number } }
  | { name: 'emergency_crisis_referral'; props: { channel: string } }

export type EmergencyEventName = EmergencyEvent['name']

export interface EmergencyQueuedEvent {
  name: EmergencyEventName
  props: Record<string, string | number | boolean>
  ts: number
}

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storageOrNull(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isOptedOut(reader: Reader | null): boolean {
  try {
    return reader?.getItem(OPTOUT_KEY) === '1'
  } catch {
    return false
  }
}

function isPrimitiveProps(props: unknown): props is Record<string, string | number | boolean> {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return false
  return Object.values(props).every(
    (value) => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean',
  )
}

function readQueue(reader: Reader | null): EmergencyQueuedEvent[] {
  try {
    const raw = reader?.getItem(EMERGENCY_QUEUE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is EmergencyQueuedEvent =>
        !!item &&
        typeof item === 'object' &&
        typeof (item as EmergencyQueuedEvent).name === 'string' &&
        typeof (item as EmergencyQueuedEvent).ts === 'number' &&
        !!isPrimitiveProps((item as EmergencyQueuedEvent).props),
    ).slice(-EMERGENCY_MAX_QUEUE)
  } catch {
    return []
  }
}

/**
 * 入队一个急救埋点事件。opt-out 或 props 含自由文本时为 no-op。
 * 返回是否真的入队（便于测试与诊断）。
 */
export function trackEmergency(
  event: EmergencyEvent,
  reader: Reader | null = storageOrNull(),
  writer: Writer | null = storageOrNull(),
  now: () => number = Date.now,
): boolean {
  if (isOptedOut(reader)) return false
  if (!isPrimitiveProps(event.props)) return false
  const queue = readQueue(reader)
  queue.push({
    name: event.name,
    props: event.props as Record<string, string | number | boolean>,
    ts: now(),
  })
  try {
    writer?.setItem(
      EMERGENCY_QUEUE_KEY,
      JSON.stringify(queue.slice(-EMERGENCY_MAX_QUEUE)),
    )
    return true
  } catch {
    return false
  }
}

/** 批量取出并清空队列；供宿主统一上报，失败方可重新入队。 */
export function drainEmergencyQueue(
  reader: Reader | null = storageOrNull(),
  writer: Writer | null = storageOrNull(),
): EmergencyQueuedEvent[] {
  if (isOptedOut(reader)) {
    try {
      writer?.removeItem(EMERGENCY_QUEUE_KEY)
    } catch {
      // Silent.
    }
    return []
  }
  const queue = readQueue(reader)
  try {
    writer?.removeItem(EMERGENCY_QUEUE_KEY)
  } catch {
    // Silent.
  }
  return queue
}

/** 查看队列长度（诊断用）。 */
export function emergencyPendingCount(reader: Reader | null = storageOrNull()): number {
  return readQueue(reader).length
}
