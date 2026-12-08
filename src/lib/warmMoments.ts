export interface WarmMoment {
  id: string
  content: string
  createdAt: string
}

const STORAGE_KEY = 'xiaow.warmMoments.v1'

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem'>

function isMoment(value: unknown): value is WarmMoment {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.content === 'string' &&
    typeof item.createdAt === 'string'
  )
}

export function loadWarmMoments(storage: Reader = window.localStorage): WarmMoment[] {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isMoment)
  } catch {
    return []
  }
}

function persist(moments: WarmMoment[], storage: Writer): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(moments))
}

/** 收藏 / 取消收藏，返回切换后的收藏状态。 */
export function toggleWarmMoment(
  moment: WarmMoment,
  storage: Writer = window.localStorage,
): boolean {
  const moments = loadWarmMoments(storage)
  const exists = moments.some((item) => item.id === moment.id)
  const next = exists
    ? moments.filter((item) => item.id !== moment.id)
    : [...moments, { id: moment.id, content: moment.content, createdAt: moment.createdAt }]
  persist(next, storage)
  return !exists
}
