/**
 * Offline-first bidirectional sync between localStorage (primary) and the
 * anonymous CloudBase profile. All local reads/writes remain synchronous and
 * local-first; the network layer is best-effort, silent, and never blocks UI.
 *
 * - collectSnapshot: read the three existing localStorage stores into a versioned envelope
 * - mergeSnapshots: lossless union by id (old data is never dropped on migration)
 * - applySnapshot: write a merged snapshot back into the existing stores
 * - syncOnce: pull -> merge -> apply -> push, with timeout + offline degrade
 */

import type { MoodEntry } from '../types'
import type { WarmMoment } from './warmMoments'
import type { MemoryCapsule } from './memoryCapsule'
import { apiUrl } from './apiBase'

const ENTRIES_KEY = 'xiaow.moodEntries.v1'
const WARM_KEY = 'xiaow.warmMoments.v1'
const CAPSULE_KEY = 'xiaow:memory-capsule'
const PENDING_KEY = 'xiaow.syncPending.v1'
const SNAPSHOT_VERSION = 1
const DEFAULT_TIMEOUT_MS = 8000

export interface CloudSnapshot {
  version: 1
  deviceUid: string
  updatedAt: number
  entries: MoodEntry[]
  warmMoments: WarmMoment[]
  capsule: MemoryCapsule | null
}

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface SyncDeps {
  deviceUid: string
  fetchImpl?: typeof fetch
  reader?: Reader | null
  writer?: Writer | null
  timeoutMs?: number
  now?: () => number
  abortable?: boolean
}

export interface SyncResult {
  ok: boolean
  offline: boolean
  pulled: boolean
  pushed: boolean
  applied: boolean
  error?: string
}

function storageOrNull(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function readJson<T>(reader: Reader | null, key: string, fallback: T): T {
  try {
    const raw = reader?.getItem(key)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    return parsed == null ? fallback : (parsed as T)
  } catch {
    return fallback
  }
}

function isEntry(value: unknown): value is MoodEntry {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string'
    && typeof item.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    && typeof item.content === 'string'
    && typeof item.createdAt === 'string'
  )
}

function isMoment(value: unknown): value is WarmMoment {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string' && typeof item.content === 'string' && typeof item.createdAt === 'string'
}

function isCapsule(value: unknown): value is MemoryCapsule {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.summary === 'string' && typeof item.savedAt === 'number' && Number.isFinite(item.savedAt)
}

export function collectSnapshot(deviceUid: string, reader: Reader | null = storageOrNull(), now: () => number = Date.now): CloudSnapshot {
  const entriesRaw = readJson<unknown[]>(reader, ENTRIES_KEY, [])
  const warmRaw = readJson<unknown[]>(reader, WARM_KEY, [])
  const capsuleRaw = readJson<unknown>(reader, CAPSULE_KEY, null)
  return {
    version: SNAPSHOT_VERSION,
    deviceUid,
    updatedAt: now(),
    entries: Array.isArray(entriesRaw) ? entriesRaw.filter(isEntry) : [],
    warmMoments: Array.isArray(warmRaw) ? warmRaw.filter(isMoment) : [],
    capsule: isCapsule(capsuleRaw) ? capsuleRaw : null,
  }
}

/**
 * Lossless union merge. Deduplicate by id; for entries/warm moments, when the
 * same id exists on both sides keep the one with the later createdAt. For the
 * capsule keep the later savedAt. This guarantees upgrading an existing user
 * never loses local data, and adopting a recovery code merges - not wipes.
 */
export function mergeSnapshots(local: CloudSnapshot, remote: CloudSnapshot | null): CloudSnapshot {
  if (!remote) return { ...local }

  const byId = <T extends { id: string; createdAt: string }>(a: T[], b: T[]): T[] => {
    const map = new Map<string, T>()
    for (const item of a) {
      const prev = map.get(item.id)
      if (!prev || item.createdAt > prev.createdAt) map.set(item.id, item)
    }
    for (const item of b) {
      const prev = map.get(item.id)
      if (!prev || item.createdAt > prev.createdAt) map.set(item.id, item)
    }
    return Array.from(map.values())
  }

  const capsule = local.capsule && remote.capsule
    ? (local.capsule.savedAt >= remote.capsule.savedAt ? local.capsule : remote.capsule)
    : (local.capsule || remote.capsule)

  return {
    version: SNAPSHOT_VERSION,
    deviceUid: local.deviceUid,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt || 0),
    entries: byId(local.entries, remote.entries || []),
    warmMoments: byId(local.warmMoments, remote.warmMoments || []),
    capsule,
  }
}

/** Write a merged snapshot back into the existing localStorage stores. */
export function applySnapshot(snapshot: CloudSnapshot, writer: Writer | null = storageOrNull()): void {
  if (!writer) return
  try {
    writer.setItem(ENTRIES_KEY, JSON.stringify(snapshot.entries))
  } catch { /* silent degrade */ }
  try {
    writer.setItem(WARM_KEY, JSON.stringify(snapshot.warmMoments))
  } catch { /* silent degrade */ }
  try {
    if (snapshot.capsule) writer.setItem(CAPSULE_KEY, JSON.stringify(snapshot.capsule))
    else writer.removeItem(CAPSULE_KEY)
  } catch { /* silent degrade */ }
}

function setPending(pending: boolean, writer: Writer | null): void {
  try {
    if (pending) writer?.setItem(PENDING_KEY, '1')
    else writer?.removeItem(PENDING_KEY)
  } catch { /* silent */ }
}

export function hasPending(writer: Reader | null = storageOrNull()): boolean {
  try {
    return writer?.getItem(PENDING_KEY) === '1'
  } catch {
    return false
  }
}

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, timeoutMs: number, abortable: boolean): Promise<T> {
  if (!abortable || typeof AbortController === 'undefined') return run(new AbortController().signal)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await run(controller.signal)
  } finally {
    clearTimeout(timer)
  }
}

/** One full sync cycle. Never throws; returns a structured result. */
export async function syncOnce(deps: SyncDeps): Promise<SyncResult> {
  const reader = deps.reader === undefined ? storageOrNull() : deps.reader
  const writer: Writer | null = deps.writer !== undefined
    ? deps.writer
    : (reader as Writer | null)
  const fetchImpl = deps.fetchImpl || (typeof fetch !== 'undefined' ? fetch : undefined)
  const now = deps.now || Date.now
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS

  if (!fetchImpl) {
    setPending(true, writer)
    return { ok: false, offline: true, pulled: false, pushed: false, applied: false, error: 'no_fetch' }
  }

  const local = collectSnapshot(deps.deviceUid, reader, now)
  let remote: CloudSnapshot | null = null
  let pulled = false

  try {
    const pullUrl = `${apiUrl('/sync/pull')}?deviceUid=${encodeURIComponent(deps.deviceUid)}`
    const pullRes = await withTimeout(
      (signal) => fetchImpl(pullUrl, { method: 'GET', signal, headers: { Accept: 'application/json' } }),
      timeoutMs,
      deps.abortable !== false,
    )
    if (!pullRes.ok) throw new Error(`pull_http_${pullRes.status}`)
    const body = await pullRes.json() as { ok?: boolean; snapshot?: CloudSnapshot | null }
    const candidate = body?.snapshot
    if (candidate && candidate.version === SNAPSHOT_VERSION && Array.isArray(candidate.entries) && Array.isArray(candidate.warmMoments)) {
      remote = candidate
    }
    pulled = true
  } catch {
    setPending(true, writer)
    return { ok: false, offline: true, pulled: false, pushed: false, applied: false, error: 'pull_failed' }
  }

  const merged = mergeSnapshots(local, remote)
  if (!remote || JSON.stringify(merged) !== JSON.stringify(remote)) applySnapshot(merged, writer)

  try {
    const pushRes = await withTimeout(
      (signal) => fetchImpl(apiUrl('/sync/push'), {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceUid: deps.deviceUid, snapshot: merged }),
      }),
      timeoutMs,
      deps.abortable !== false,
    )
    if (!pushRes.ok) throw new Error(`push_http_${pushRes.status}`)
    setPending(false, writer)
    return { ok: true, offline: false, pulled, pushed: true, applied: true }
  } catch {
    setPending(true, writer)
    return { ok: false, offline: true, pulled, pushed: false, applied: true, error: 'push_failed' }
  }
}
