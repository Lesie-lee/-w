import { describe, expect, it } from 'vitest'
import {
  MOOD_BLOCKS,
  blockLabels,
  composeMoodText,
  normalizeBlocks,
  representativeSticker,
} from './moodBlocks'
import { MAX_CONTENT_LENGTH } from './constants'

describe('组合心情小块', () => {
  it('小块标签与已有精灵/快捷胶囊不重名', () => {
    const reserved = ['有点累', '小确幸', '有期待', '很平静', '想抱抱', '有点低落', '求抱抱', '想吐槽', '电量耗尽']
    expect(MOOD_BLOCKS.some((block) => reserved.includes(block.label))).toBe(false)
  })

  it('可按三维拼成一条组合心情', () => {
    const text = composeMoodText(['tired', 'empty-battery', 'want-hug'], '')
    expect(text).toContain('组合心情')
    expect(text).toContain('情绪：疲惫')
    expect(text).toContain('状态：快没电了')
    expect(text).toContain('需要：要抱抱')
  })

  it('过滤未知与重复 id，并保留用户补充的话', () => {
    expect(normalizeBlocks(['tired', 'tired', 'unknown', 42])).toEqual(['tired'])
    const text = composeMoodText(['tired'], '今天开完会就撑不住了')
    expect(text).toContain('今天开完会就撑不住了')
    expect(blockLabels(['wronged', 'bad'])).toEqual(['委屈'])
  })

  it('组合文案不超过存储上限，代表精灵按需求优先', () => {
    const text = composeMoodText(['tired'], '好'.repeat(MAX_CONTENT_LENGTH + 100))
    expect(text.length).toBeLessThanOrEqual(MAX_CONTENT_LENGTH)
    expect(representativeSticker(['tired', 'want-hug'])).toBe('heart')
    expect(representativeSticker([])).toBeUndefined()
  })
})
