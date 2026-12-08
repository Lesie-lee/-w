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
}
