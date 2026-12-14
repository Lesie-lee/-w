import { describe, expect, it } from 'vitest'
import {
  ANALYTICS_MAX_QUEUE,
  ANALYTICS_OPTOUT_KEY,
  ANALYTICS_QUEUE_KEY,
  drainQueue,
  isOptedOut,
  pendingCount,
  setOptOut,
  track,
} from './analytics'

function makeStorage() {
  const store = new Map<string, string>()
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v) },
    removeItem: (k: string) => { store.delete(k) },
  }
  return { store, storage }
}

describe('最小埋点 / analytics (FR1-T1)', () => {
  it('queues a typed event with a captured timestamp', () => {
    const { store, storage } = makeStorage()
    const ok = track(
      { name: 'chat_send', props: { mode: 'care', len: 12, has_context: true } },
      storage,
      storage,
      () => 1000,
    )
    expect(ok).toBe(true)
    const queued = JSON.parse(store.get(ANALYTICS_QUEUE_KEY) || '[]')
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatchObject({
      name: 'chat_send',
      props: { mode: 'care', len: 12, has_context: true },
      ts: 1000,
    })
  })

  it('appends multiple events in order', () => {
    const { store, storage } = makeStorage()
    let t = 0
    track({ name: 'app_open', props: { source: 'direct', is_recall: false } }, storage, storage, () => ++t)
    track({ name: 'capsule_click', props: {} }, storage, storage, () => ++t)
    const queued = JSON.parse(store.get(ANALYTICS_QUEUE_KEY) || '[]')
    expect(queued.map((e: { name: string }) => e.name)).toEqual(['app_open', 'capsule_click'])
  })

  it('is a no-op when opted out and clears any pending queue', () => {
    const { store, storage } = makeStorage()
    track({ name: 'mood_record', props: { mood_type: 'calm', has_note: false } }, storage, storage)
    expect(pendingCount(storage)).toBe(1)

    setOptOut(true, storage)
    expect(isOptedOut(storage)).toBe(true)
    expect(store.has(ANALYTICS_QUEUE_KEY)).toBe(false)

    const ok = track({ name: 'mood_record', props: { mood_type: 'sad', has_note: true } }, storage, storage)
    expect(ok).toBe(false)
    expect(pendingCount(storage)).toBe(0)
  })

  it('re-enables after opt-out', () => {
    const { storage } = makeStorage()
    setOptOut(true, storage)
    setOptOut(false, storage)
    expect(isOptedOut(storage)).toBe(false)
    const ok = track({ name: 'capsule_click', props: {} }, storage, storage)
    expect(ok).toBe(true)
  })

  it('never queues nested objects or arrays (no free-text leakage)', () => {
    const { storage } = makeStorage()
    const bad = { name: 'chat_send', props: { note: { text: '我很低落' } } } as unknown as Parameters<typeof track>[0]
    expect(track(bad, storage, storage)).toBe(false)
    expect(pendingCount(storage)).toBe(0)
  })

  it('caps the queue at ANALYTICS_MAX_QUEUE, keeping the newest', () => {
    const { storage } = makeStorage()
    let t = 0
    for (let i = 0; i < ANALYTICS_MAX_QUEUE + 10; i += 1) {
      track({ name: 'chat_send', props: { mode: 'm', len: i, has_context: false } }, storage, storage, () => ++t)
    }
    const events = drainQueue(storage, storage)
    expect(events).toHaveLength(ANALYTICS_MAX_QUEUE)
    expect(events[events.length - 1].props.len).toBe(ANALYTICS_MAX_QUEUE + 9)
  })

  it('drains all events and clears storage', () => {
    const { store, storage } = makeStorage()
    track({ name: 'letter_send', props: { len: 20 } }, storage, storage, () => 1)
    track({ name: 'letter_open', props: { latency_hours: 3, is_first: true } }, storage, storage, () => 2)
    const drained = drainQueue(storage, storage)
    expect(drained).toHaveLength(2)
    expect(store.has(ANALYTICS_QUEUE_KEY)).toBe(false)
    expect(pendingCount(storage)).toBe(0)
  })

  it('degrades silently when storage throws', () => {
    const throwing = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    }
    expect(isOptedOut(throwing)).toBe(false)
    expect(track({ name: 'capsule_click', props: {} }, throwing, throwing)).toBe(false)
    expect(drainQueue(throwing, throwing)).toEqual([])
    expect(() => setOptOut(true, throwing)).not.toThrow()
  })

  it('drain while opted out returns nothing and clears queue', () => {
    const { store, storage } = makeStorage()
    store.set(ANALYTICS_OPTOUT_KEY, '1')
    store.set(ANALYTICS_QUEUE_KEY, JSON.stringify([{ name: 'old', props: {}, ts: 1 }]))
    expect(drainQueue(storage, storage)).toEqual([])
    expect(store.has(ANALYTICS_QUEUE_KEY)).toBe(false)
  })
})
