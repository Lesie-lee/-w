export type StickerKey = 'cloud' | 'sun' | 'star' | 'leaf' | 'heart' | 'moon'

export interface Sticker {
  key: StickerKey
  label: string
  hint: string
}

export const STICKERS: Sticker[] = [
  { key: 'cloud', label: '有点累', hint: '想歇一会儿' },
  { key: 'sun', label: '小确幸', hint: '有一点开心' },
  { key: 'star', label: '有期待', hint: '心里亮亮的' },
  { key: 'leaf', label: '很平静', hint: '慢慢呼吸' },
  { key: 'heart', label: '想抱抱', hint: '需要一点安慰' },
  { key: 'moon', label: '有点低落', hint: '安静待着也好' },
]

export function isStickerKey(value: unknown): value is StickerKey {
  return STICKERS.some((item) => item.key === value)
}

export function stickerLabel(value: unknown): string | null {
  return isStickerKey(value) ? STICKERS.find((item) => item.key === value)?.label ?? null : null
}
