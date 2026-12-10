import { describe, expect, it } from 'vitest'
import {
  clearCapsule,
  extractSummary,
  greetingWithMemory,
  isDueForRecall,
  loadCapsule,
  saveCapsule,
  type MemoryCapsule,
} from './memoryCapsule'

function fakeStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
    removeItem: (key: string) => { map.delete(key) },
  }
}

describe('跨天记忆胶囊', () => {
  it('摘要不超过 25 字并提取主题', () => {
    const summary = extractSummary(['今天工作压力好大', '真的好累，睡不着'])
    expect(summary.length).toBeLessThanOrEqual(26)
    expect(summary).toContain('压力')
  })

  it('少于 2 轮对话不写入', () => {
    const store = fakeStorage()
    expect(saveCapsule(['有点难过'], 1000, store)).toBeNull()
    expect(loadCapsule(store)).toBeNull()
  })

  it('≥2 轮写入、读取与清除', () => {
    const store = fakeStorage()
    const saved = saveCapsule(['有点焦虑', '睡不着', '还是很担心'], 1000, store)
    expect(saved).not.toBeNull()
    expect(loadCapsule(store)?.summary).toBe(saved?.summary)
    clearCapsule(store)
    expect(loadCapsule(store)).toBeNull()
  })

  it('超过 6 小时或跨天才带出，且开场白含摘要', () => {
    const capsule: MemoryCapsule = { summary: '有些焦虑和压力', savedAt: new Date(2026, 0, 1, 20, 0).getTime() }
    expect(isDueForRecall(capsule, new Date(2026, 0, 2, 1, 0).getTime())).toBe(true)
    expect(isDueForRecall(capsule, new Date(2026, 0, 1, 21, 0).getTime())).toBe(false)
    const greeting = greetingWithMemory(capsule, new Date(2026, 0, 2, 9, 0).getTime())
    expect(greeting).toContain('有些焦虑和压力')
  })
})
