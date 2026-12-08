/**
 * 陪伴对话中的治愈表情包协议。
 * 服务端/模拟回复可在文本末尾附带 [sticker:xxx] 标签，前端解析后隐藏原始标签并渲染表情卡。
 */

export type ChatStickerKey = 'hug' | 'pat' | 'tea' | 'sun'

export interface ChatStickerMeta {
  key: ChatStickerKey
  label: string
}

export const CHAT_STICKERS: Record<ChatStickerKey, ChatStickerMeta> = {
  hug: { key: 'hug', label: '给你大抱抱' },
  pat: { key: 'pat', label: '摸摸头' },
  tea: { key: 'tea', label: '捧杯热茶' },
  sun: { key: 'sun', label: '小太阳' },
}

const STICKER_PATTERN = /\[sticker:\s*([a-z0-9_-]+)\s*\]/gi

export interface ParsedChatContent {
  text: string
  stickers: ChatStickerKey[]
}

/**
 * 剥离文本中的表情标签，返回干净正文与表情列表。
 * 容错：大小写、标签内空格、多标签均可解析；若正文被剥离为空则用兜底短句，避免气泡空白或暴露原始标签。
 */
export function parseChatStickers(content: string): ParsedChatContent {
  const stickers: ChatStickerKey[] = []
  const stripped = content.replace(STICKER_PATTERN, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase() as ChatStickerKey
    if (CHAT_STICKERS[key]) stickers.push(key)
    return ''
  })
  const text = stripped.replace(/[ \t]+/g, ' ').trim()
  return {
    text: text || '嗯，我在这里陪你。',
    stickers,
  }
}
