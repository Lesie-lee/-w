import type { DayGroup, MoodEntry } from '../types'

const pad2 = (value: number) => String(value).padStart(2, '0')

/** 使用浏览器本地日期，而不是 UTC，避免跨时区归档到前一天。 */
export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function todayKey(): string {
  return localDateKey(new Date())
}

export function formatDateLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return `${year}年${month}月${day}日`
}

export function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function groupByDate(entries: MoodEntry[]): DayGroup[] {
  const buckets = new Map<string, MoodEntry[]>()
  for (const entry of entries) {
    const list = buckets.get(entry.date) ?? []
    list.push(entry)
    buckets.set(entry.date, list)
  }
  return Array.from(buckets.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, list]) => ({
      date,
      entries: [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }))
}
