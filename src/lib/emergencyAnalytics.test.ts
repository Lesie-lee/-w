import { describe, it, expect, beforeEach } from 'vitest'
import {
  EMERGENCY_QUEUE_KEY,
  trackEmergency,
  drainEmergencyQueue,
  emergencyPendingCount,
} from './emergencyAnalytics'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() { return map.size },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k) },
    setItem: (k: string, v: string) => { map.set(k, v) },
  }
}

describe('emergencyAnalytics (PRD FR-09)', () => {
  let storage: Storage
  beforeEach(() => { storage = memoryStorage() })

  it('入队一个 start 事件并可读到数量', () => {
    trackEmergency(
      { name: 'emergency_tool_start', props: { tool_id: 'butterfly' } },
      storage, storage, () => 1000,
    )
    expect(emergencyPendingCount(storage)).toBe(1)
    const q = drainEmergencyQueue(storage, storage)
    expect(q[0]).toEqual({
      name: 'emergency_tool_start',
      props: { tool_id: 'butterfly' },
      ts: 1000,
    })
  })

  it('完成后队列被清空', () => {
    trackEmergency(
      { name: 'emergency_tool_complete', props: { tool_id: 'brake', duration_sec: 42 } },
      storage, storage,
    )
    expect(emergencyPendingCount(storage)).toBe(1)
    drainEmergencyQueue(storage, storage)
    expect(storage.getItem(EMERGENCY_QUEUE_KEY)).toBeNull()
  })

  it('opt-out 时为 no-op 并清空队列', () => {
    storage.setItem('xiaow.analytics.optout.v1', '1')
    trackEmergency(
      { name: 'emergency_tool_start', props: { tool_id: 'breath' } },
      storage, storage,
    )
    expect(emergencyPendingCount(storage)).toBe(0)
    expect(drainEmergencyQueue(storage, storage)).toEqual([])
  })

  it('拒绝嵌套对象/数组 props（privacy-first：只接受原始值，杜绝塞入整段情绪内容）', () => {
    const queued = trackEmergency(
      { name: 'emergency_entry_show', props: { mood_type: '低落', source: { text: '整段自由文本' } } } as never,
      storage, storage,
    )
    expect(queued).toBe(false)
    expect(emergencyPendingCount(storage)).toBe(0)
  })

  it('mood_type 只接受受控枚举，不记录整段心事', () => {
    trackEmergency(
      { name: 'emergency_entry_show', props: { mood_type: 'moon', source: 'mood' } },
      storage, storage,
    )
    const [event] = drainEmergencyQueue(storage, storage)
    expect(event.props.mood_type).toBe('moon')
    expect(JSON.stringify(event.props)).not.toContain('痛苦')
  })

  it('存储异常时静默降级，不抛出', () => {
    const throwing = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
      removeItem: () => { throw new Error('blocked') },
    } as unknown as Storage
    expect(() => trackEmergency(
      { name: 'emergency_tool_start', props: { tool_id: 'butterfly' } },
      throwing, throwing,
    )).not.toThrow()
    expect(() => drainEmergencyQueue(throwing, throwing)).not.toThrow()
  })
})
