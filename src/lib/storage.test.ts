import { describe, expect, it } from 'vitest'
import { loadEntries, MAX_CONTENT_LENGTH, saveEntry, STORAGE_KEY } from './storage'

describe('本地心情记录仓库', () => {
  it('同一天多次保存是追加，不覆盖旧记录', () => {
    const now = new Date(2026, 11, 7, 10, 0)
    saveEntry('第一条感受', now)
    saveEntry('第二条感受', now)

    const entries = loadEntries()
    expect(entries).toHaveLength(2)
    expect(entries.map((item) => item.content)).toEqual(['第一条感受', '第二条感受'])
    expect(entries[0].id).not.toBe(entries[1].id)
    expect(entries.every((item) => item.date === '2026-12-07')).toBe(true)
  })

  it('写入后可从存储重新读取，实现刷新持久化', () => {
    saveEntry('刷新后仍然存在', new Date(2026, 11, 7, 11, 30))
    expect(loadEntries().map((item) => item.content)).toEqual(['刷新后仍然存在'])
  })

  it('拒绝空内容与超长内容，并去除首尾空白', () => {
    expect(() => saveEntry('   ')).toThrow()
    expect(() => saveEntry('x'.repeat(MAX_CONTENT_LENGTH + 1))).toThrow()
    expect(saveEntry('  有边界的感受  ').content).toBe('有边界的感受')
  })

  it('贴纸作为可选字段保存，旧记录无贴纸仍可读取', () => {
    const now = new Date(2026, 11, 7, 12, 0)
    const entry = saveEntry('带小精灵的记录', now, undefined, 'cloud')
    expect(entry.sticker).toBe('cloud')

    localStorage.setItem(STORAGE_KEY, JSON.stringify([
      { id: 'legacy', date: '2026-12-06', content: '旧记录', createdAt: '2026-12-06T10:00:00.000Z' },
    ]))
    const legacy = loadEntries()
    expect(legacy).toHaveLength(1)
    expect(legacy[0].sticker).toBeUndefined()
  })

  it('组合小块作为可选字段保存，旧记录仍可读取', () => {
    const now = new Date(2026, 11, 7, 13, 0)
    const entry = saveEntry('拼出来的心情', now, undefined, 'heart', ['tired', 'want-hug', 'bad'])
    expect(entry.blocks).toEqual(['tired', 'want-hug'])
    expect(loadEntries()[0].blocks).toEqual(['tired', 'want-hug'])
  })

  it('遇到损坏数据时安全降级为空列表', () => {
    localStorage.setItem(STORAGE_KEY, '{ not json')
    expect(loadEntries()).toEqual([])
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ id: 'x' }]))
    expect(loadEntries()).toEqual([])
  })
})
