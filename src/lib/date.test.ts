import { describe, expect, it } from 'vitest'
import { formatDateLabel, formatTime, groupByDate, localDateKey } from './date'
import type { MoodEntry } from '../types'

const entry = (id: string, date: string, createdAt: string): MoodEntry => ({
  id,
  date,
  content: `记录 ${id}`,
  createdAt,
})

describe('本地日期归档', () => {
  it('按本地时间生成日期键，不受 UTC 偏移影响', () => {
    expect(localDateKey(new Date(2026, 0, 2, 23, 30))).toBe('2026-01-02')
    expect(localDateKey(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31')
  })

  it('格式化日期与时间', () => {
    expect(formatDateLabel('2026-12-07')).toBe('2026年12月7日')
    expect(formatTime('2026-12-07T09:05:00.000Z')).toMatch(/^\d{2}:\d{2}$/)
  })

  it('按日期倒序分组，同一天多条独立保留并按时间倒序', () => {
    const groups = groupByDate([
      entry('a', '2026-12-06', '2026-12-06T08:00:00.000Z'),
      entry('b', '2026-12-07', '2026-12-07T09:00:00.000Z'),
      entry('c', '2026-12-07', '2026-12-07T10:00:00.000Z'),
    ])

    expect(groups.map((group) => group.date)).toEqual(['2026-12-07', '2026-12-06'])
    expect(groups[0].entries.map((item) => item.id)).toEqual(['c', 'b'])
    expect(groups[1].entries).toHaveLength(1)
  })
})
