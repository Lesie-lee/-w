/**
 * Minimal, privacy-first analytics for 小W.
 *
 * Design rules (from PRD FR-1):
 *  - Events are enqueued locally first; a separate host flushes them in batch.
 *  - NO free-text emotional content is ever recorded — only types, lengths,
 *    booleans and timings. This keeps the queue safe to store and transmit.
 *  - Users can opt out; when opted out, track() is a no-op and the queue is
 *    cleared so nothing lingers on disk.
 *  - All storage failures degrade silently: analytics must never block the
 *    companion experience.
 */

export const ANALYTICS_QUEUE_KEY = 'xiaow.analytics.queue.v1'
export const ANALYTICS_OPTOUT_KEY = 'xiaow.analytics.optout.v1'
export const ANALYTICS_MAX_QUEUE = 500

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** The minimal event set from PRD §11. */
export type AnalyticsEvent =
  | { name: 'app_open'; props: { source: string; is_recall: boolean } }
  | { name: 'mood_record'; props: { mood_type: string; has_note: boolean } }
  | { name: 'chat_send'; props: { mode: string; len: number; has_context: boolean } }
  | { name: 'chat_reply'; props: { latency_ms: number; source: string } }
  | { name: 'capsule_click'; props: Record<string, never> }
  | { name: 'letter_send'; props: { len: number } }
  | { name: 'letter_open'; props: { latency_hours: number; is_first: boolean } }
  | { name: 'recall_shown'; props: { channel: string; type: string } }
  | { name: 'recall_click'; props: { channel: string; type: string } }
  | { name: 'monthly_letter_open'; props: { month: string } }
  | { name: 'sync_result'; props: { ok: boolean; pending_count: number } }

export type AnalyticsEventName = AnalyticsEvent['name']

export interface QueuedEvent {
  /** Event name, e.g. "chat_send". */
  name: AnalyticsEventName
  /** Sanitised props — no free text. */
  props: Record<string, string | number | boolean>
  /** Client timestamp (ms) captured at track() time. */
  ts: number
}

function storageOrNull(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readQueue(reader: Reader | null): QueuedEvent[] {
  if (!reader) return []
  try {
    const raw = reader.getItem(ANALYTICS_QUEUE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isQueuedEvent).slice(-ANALYTICS_MAX_QUEUE)
  } catch {
    return []
  }
}

function isQueuedEvent(value: unknown): value is QueuedEvent {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.ts === 'number' &&
    !!candidate.props &&
    typeof candidate.props === 'object'
  )
}

export function isOptedOut(reader: Reader | null = storageOrNull()): boolean {
  try {
    return reader?.getItem(ANALYTICS_OPTOUT_KEY) === '1'
  } catch {
    return false
  }
}

/** Enable/disable analytics. Disabling also clears the pending queue. */
export function setOptOut(
  optedOut: boolean,
  writer: Writer | null = storageOrNull(),
): void {
  try {
    if (optedOut) {
      writer?.setItem(ANALYTICS_OPTOUT_KEY, '1')
      writer?.removeItem(ANALYTICS_QUEUE_KEY)
    } else {
      writer?.setItem(ANALYTICS_OPTOUT_KEY, '0')
    }
  } catch {
    // Silent.
  }
}

/**
 * Enqueue an event. No-op when opted out or when props contain free text.
 * Returns true when the event was actually queued.
 */
export function track(
  event: AnalyticsEvent,
  reader: Reader | null = storageOrNull(),
  writer: Writer | null = storageOrNull(),
  now: () => number = Date.now,
): boolean {
  if (isOptedOut(reader)) return false
  if (!isPrimitiveProps(event.props)) return false

  const queued: QueuedEvent = {
    name: event.name,
    props: event.props as Record<string, string | number | boolean>,
    ts: now(),
  }
  const queue = readQueue(reader)
  queue.push(queued)
  const trimmed = queue.slice(-ANALYTICS_MAX_QUEUE)
  try {
    writer?.setItem(ANALYTICS_QUEUE_KEY, JSON.stringify(trimmed))
    return true
  } catch {
    return false
  }
}

/** Only string/number/boolean prop values are allowed — never nested objects or arrays. */
function isPrimitiveProps(props: unknown): props is Record<string, string | number | boolean> {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return false
  return Object.values(props).every(
    (value) =>
      typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean',
  )
}

/**
 * Drain the queue for transmission: returns all events and clears storage.
 * The caller is responsible for retry on failure (re-track if needed).
 */
export function drainQueue(
  reader: Reader | null = storageOrNull(),
  writer: Writer | null = storageOrNull(),
): QueuedEvent[] {
  if (isOptedOut(reader)) {
    try {
      writer?.removeItem(ANALYTICS_QUEUE_KEY)
    } catch {
      // Silent.
    }
    return []
  }
  const queue = readQueue(reader)
  try {
    writer?.removeItem(ANALYTICS_QUEUE_KEY)
  } catch {
    // Silent.
  }
  return queue
}

/** Peek the queue length without draining (for hosts / diagnostics). */
export function pendingCount(reader: Reader | null = storageOrNull()): number {
  return readQueue(reader).length
}
