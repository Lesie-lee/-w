import { describe, expect, it, vi } from 'vitest'
import {
  applySnapshot,
  collectSnapshot,
  hasPending,
  mergeSnapshots,
  syncOnce,
  type CloudSnapshot,
} from './cloudSync'

const UID = 'dw_000102030405060708090a0b0c0d0e0f'

function memoryStorage(seed: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(seed))
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
  }
}

function snap(overrides: Partial<CloudSnapshot> = {}): CloudSnapshot {
  return {
    version: 1,
    deviceUid: UID,
    updatedAt: 1000,
    entries: [],
    warmMoments: [],
    capsule: null,
    ...overrides,
  }
}

const entry = (id: string, createdAt: string, content: string) => ({
  id,
  date: createdAt.slice(0, 10),
  content,
  createdAt,
})
const moment = (id: string, createdAt: string, content: string) => ({ id, content, createdAt })

function jsonResponse(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as unknown as Response
}

describe('双向同步 / cloudSync', () => {
  it('collectSnapshot reads the three existing localStorage stores', () => {
    const s = memoryStorage({
      'xiaow.moodEntries.v1': JSON.stringify([entry('e1', '2026-12-14T08:00:00.000Z', '今天还不错')]),
      'xiaow.warmMoments.v1': JSON.stringify([moment('w1', '2026-12-14T08:00:00.000Z', '一句话')]),
      'xiaow:memory-capsule': JSON.stringify({ summary: '有些疲惫', savedAt: 999 }),
    })
    const snapshot = collectSnapshot(UID, s, () => 1234)
    expect(snapshot.version).toBe(1)
    expect(snapshot.entries).toHaveLength(1)
    expect(snapshot.warmMoments).toHaveLength(1)
    expect(snapshot.capsule?.summary).toBe('有些疲惫')
    expect(snapshot.updatedAt).toBe(1234)
  })

  it('mergeSnapshots is a lossless union by id (no old data dropped)', () => {
    const local = snap({
      entries: [entry('a', '2026-12-13T08:00:00.000Z', 'local a'), entry('b', '2026-12-13T09:00:00.000Z', 'local b')],
      warmMoments: [moment('w1', '2026-12-13T08:00:00.000Z', 'local w1')],
      capsule: { summary: 'local', savedAt: 500 },
    })
    const remote = snap({
      entries: [entry('a', '2026-12-12T08:00:00.000Z', 'older a'), entry('c', '2026-12-14T08:00:00.000Z', 'remote c')],
      warmMoments: [moment('w2', '2026-12-14T08:00:00.000Z', 'remote w2')],
      capsule: { summary: 'remote newer', savedAt: 800 },
      updatedAt: 900,
    })
    const merged = mergeSnapshots(local, remote)
    expect(merged.entries.map((e) => e.id).sort()).toEqual(['a', 'b', 'c'])
    // Same id keeps later createdAt -> local a (2026-12-13) wins over older remote a
    expect(merged.entries.find((e) => e.id === 'a')?.content).toBe('local a')
    expect(merged.warmMoments.map((w) => w.id).sort()).toEqual(['w1', 'w2'])
    expect(merged.capsule?.summary).toBe('remote newer')
    expect(merged.updatedAt).toBe(1000)
  })

  it('mergeSnapshots with null remote returns the local snapshot', () => {
    const local = snap({ entries: [entry('a', '2026-12-13T08:00:00.000Z', 'x')] })
    expect(mergeSnapshots(local, null)).toEqual(local)
  })

  it('applySnapshot writes merged data back so remote records become visible locally', () => {
    const s = memoryStorage()
    applySnapshot(snap({
      entries: [entry('r1', '2026-12-14T08:00:00.000Z', 'remote')],
      warmMoments: [moment('w1', '2026-12-14T08:00:00.000Z', 'remote w')],
      capsule: { summary: 'remote cap', savedAt: 700 },
    }), s)
    expect(JSON.parse(s.getItem('xiaow.moodEntries.v1') ?? '[]')).toHaveLength(1)
    expect(JSON.parse(s.getItem('xiaow.warmMoments.v1') ?? '[]')).toHaveLength(1)
    expect(JSON.parse(s.getItem('xiaow:memory-capsule') ?? 'null').summary).toBe('remote cap')
  })

  it('syncOnce pulls remote, merges and pushes the converged snapshot', async () => {
    const s = memoryStorage({
      'xiaow.moodEntries.v1': JSON.stringify([entry('local', '2026-12-13T08:00:00.000Z', 'local')]),
    })
    const remoteSnap = snap({
      entries: [entry('remote', '2026-12-14T08:00:00.000Z', 'remote')],
      updatedAt: 500,
    })
    const pushedBodies: unknown[] = []
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/sync/pull')) return jsonResponse({ ok: true, snapshot: remoteSnap })
      if (String(url).includes('/sync/push')) {
        pushedBodies.push(JSON.parse(String(init?.body)))
        return jsonResponse({ ok: true })
      }
      return jsonResponse({}, false, 404)
    }) as unknown as typeof fetch

    const result = await syncOnce({ deviceUid: UID, reader: s, writer: s, fetchImpl })
    expect(result.ok).toBe(true)
    expect(result.pulled).toBe(true)
    expect(result.pushed).toBe(true)
    expect(result.applied).toBe(true)
    // Local now contains both records
    const localNow = JSON.parse(s.getItem('xiaow.moodEntries.v1') ?? '[]')
    expect(localNow.map((e: { id: string }) => e.id).sort()).toEqual(['local', 'remote'])
    // Pushed body wraps the snapshot: { deviceUid, snapshot }
    const pushed = pushedBodies[0] as { deviceUid: string; snapshot: CloudSnapshot }
    expect(pushed.deviceUid).toBe(UID)
    expect(pushed.snapshot.entries.map((e) => e.id).sort()).toEqual(['local', 'remote'])
    expect(hasPending(s)).toBe(false)
  })

  it('offline degrade: pull failure keeps local data, marks pending, never throws', async () => {
    const s = memoryStorage({
      'xiaow.moodEntries.v1': JSON.stringify([entry('keep', '2026-12-13T08:00:00.000Z', 'keep me')]),
    })
    const fetchImpl = vi.fn(async () => { throw new Error('network down') }) as unknown as typeof fetch
    const result = await syncOnce({ deviceUid: UID, reader: s, writer: s, fetchImpl })
    expect(result.ok).toBe(false)
    expect(result.offline).toBe(true)
    expect(result.error).toBe('pull_failed')
    // Local data intact
    expect(JSON.parse(s.getItem('xiaow.moodEntries.v1') ?? '[]')).toHaveLength(1)
    expect(hasPending(s)).toBe(true)
  })

  it('offline degrade: push failure still applies merged remote data and marks pending', async () => {
    const s = memoryStorage()
    const fetchImpl = vi.fn(async (url: string) => {
      if (String(url).includes('/sync/pull')) return jsonResponse({ ok: true, snapshot: null })
      return jsonResponse({}, false, 500)
    }) as unknown as typeof fetch
    const result = await syncOnce({ deviceUid: UID, reader: s, writer: s, fetchImpl })
    expect(result.ok).toBe(false)
    expect(result.error).toBe('push_failed')
    expect(result.applied).toBe(true)
    expect(hasPending(s)).toBe(true)
  })

  it('recovery补传: after a failed push, a later successful sync clears pending', async () => {
    const s = memoryStorage()
    let online = false
    const fetchImpl = vi.fn(async (url: string) => {
      if (!online) throw new Error('offline')
      if (String(url).includes('/sync/pull')) return jsonResponse({ ok: true, snapshot: null })
      return jsonResponse({ ok: true })
    }) as unknown as typeof fetch
    await syncOnce({ deviceUid: UID, reader: s, writer: s, fetchImpl })
    expect(hasPending(s)).toBe(true)
    online = true
    const result = await syncOnce({ deviceUid: UID, reader: s, writer: s, fetchImpl })
    expect(result.ok).toBe(true)
    expect(hasPending(s)).toBe(false)
  })
})
