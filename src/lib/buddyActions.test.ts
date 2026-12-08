import { describe, expect, it } from 'vitest'
import { classifyBuddyAction } from './buddyActions'

describe('小W 安抚动作分类', () => {
  it('表情标签优先映射为对应动作', () => {
    expect(classifyBuddyAction('嗯', 'hug')).toBe('hug')
    expect(classifyBuddyAction('嗯', 'pat')).toBe('pat')
    expect(classifyBuddyAction('嗯', 'tea')).toBe('tea')
    expect(classifyBuddyAction('嗯', 'sun')).toBe('comfort')
  })

  it('没有标签时按语气判断', () => {
    expect(classifyBuddyAction('想求个抱抱')).toBe('hug')
    expect(classifyBuddyAction('有点委屈')).toBe('pat')
    expect(classifyBuddyAction('今天很累')).toBe('tea')
    expect(classifyBuddyAction('有点焦虑')).toBe('comfort')
    expect(classifyBuddyAction('随便说点什么')).toBe('none')
  })

  it('高风险情绪不触发可爱动作', () => {
    expect(classifyBuddyAction('我不想活了', 'hug')).toBe('none')
  })
})
