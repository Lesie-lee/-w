export interface MoodEntry {
  id: string
  date: string
  content: string
  createdAt: string
  sticker?: string
  blocks?: string[]
}

export interface DayGroup {
  date: string
  entries: MoodEntry[]
}

export type Route = 'mood' | 'history' | 'companion' | 'voice' | 'author' | 'author-admin' | 'privacy'

export interface SaveResult {
  ok: boolean
  message: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  source?: 'mock' | 'http'
  /** 用户发出的小表情贴纸：带真实 Emoji 视觉的轻气泡（可选，向后兼容） */
  sticker?: { key: string; emoji: string; label: string }
  /** 小W接纳回应的呼应 Emoji（可选，向后兼容） */
  echoEmoji?: string
}
