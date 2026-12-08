import { describe, expect, it } from 'vitest'
import { parseChatStickers } from './chatStickers'

describe('陪伴表情包协议', () => {
  it('剥离标签并保留正文', () => {
    const parsed = parseChatStickers('我听到了，先抱一下。 [sticker:hug]')
    expect(parsed.text).toBe('我听到了，先抱一下。')
    expect(parsed.stickers).toEqual(['hug'])
  })

  it('支持大小写、多个标签与标签内空格', () => {
    const parsed = parseChatStickers('辛苦啦 [Sticker: tea] 还有 [sticker:SUN]')
    expect(parsed.text).toBe('辛苦啦 还有')
    expect(parsed.stickers).toEqual(['tea', 'sun'])
  })

  it('无有效标签时返回空列表，正文为空时使用兜底短句', () => {
    const parsed = parseChatStickers('[sticker:unknown]')
    expect(parsed.stickers).toEqual([])
    expect(parsed.text).not.toContain('[sticker:')
    expect(parsed.text.length).toBeGreaterThan(0)
  })
})
