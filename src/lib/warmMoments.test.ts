import { describe, expect, it } from 'vitest'
import { loadWarmMoments, toggleWarmMoment } from './warmMoments'

const moment = { id: 'm1', content: '今天也被好好接住了。', createdAt: '2026-12-07T10:00:00.000Z' }

describe('温暖瞬间收藏', () => {
  it('收藏与取消收藏可持久化', () => {
    expect(toggleWarmMoment(moment)).toBe(true)
    expect(loadWarmMoments()).toEqual([moment])
    expect(toggleWarmMoment(moment)).toBe(false)
    expect(loadWarmMoments()).toEqual([])
  })

  it('损坏数据安全降级', () => {
    localStorage.setItem('xiaow.warmMoments.v1', '{ broken')
    expect(loadWarmMoments()).toEqual([])
    localStorage.setItem('xiaow.warmMoments.v1', JSON.stringify([{ id: 'x' }]))
    expect(loadWarmMoments()).toEqual([])
  })
})
