import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VOICE_ID,
  VOICE_OPTIONS,
  VOICE_PREF_KEY,
  VOICE_RATE,
  isSupportedVoice,
  loadVoiceId,
  persistVoiceId,
  voiceLabelZh,
} from './voicePreference'

function memoryStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed))
  return {
    getItem: (key: string) => (data.has(key) ? data.get(key)! : null),
    setItem: (key: string, value: string) => { data.set(key, value) },
    get data() { return data },
  }
}

describe('音色偏好（CosyVoice 治愈音色）', () => {
  it('默认音色为龙小夏，语速为舒缓的 0.92 倍', () => {
    expect(DEFAULT_VOICE_ID).toBe('longxiaoxia_v3')
    expect(VOICE_RATE).toBe(0.92)
    expect(VOICE_OPTIONS[0].id).toBe('longxiaoxia_v3')
  })

  it('仅提供 v3-flash 合法音色：一小夏 + 一女声 + 一男声', () => {
    expect(VOICE_OPTIONS).toHaveLength(3)
    expect(VOICE_OPTIONS.map((o) => o.id)).toEqual([
      'longxiaoxia_v3',
      'longyingling_v3',
      'longanyang',
    ])
    for (const option of VOICE_OPTIONS) {
      expect(isSupportedVoice(option.id)).toBe(true)
    }
  })

  it('拒绝会触发降级机械音的旧字面名', () => {
    expect(isSupportedVoice('longxiaoxia')).toBe(false)
    expect(isSupportedVoice('longwan')).toBe(false)
    expect(isSupportedVoice('longxiaochun')).toBe(false)
    expect(isSupportedVoice('')).toBe(false)
    expect(isSupportedVoice(undefined)).toBe(false)
  })

  it('无存储记录时返回默认音色', () => {
    expect(loadVoiceId(memoryStorage())).toBe(DEFAULT_VOICE_ID)
    expect(loadVoiceId(null)).toBe(DEFAULT_VOICE_ID)
  })

  it('持久化合法音色后可跨会话读回', () => {
    const storage = memoryStorage()
    persistVoiceId('longanyang', storage)
    expect(storage.getItem(VOICE_PREF_KEY)).toBe('longanyang')
    expect(loadVoiceId(storage)).toBe('longanyang')
  })

  it('持久化非法音色被归一化为默认，避免污染接口', () => {
    const storage = memoryStorage()
    persistVoiceId('longxiaoxia', storage)
    expect(loadVoiceId(storage)).toBe(DEFAULT_VOICE_ID)
  })

  it('损坏的存储值静默回退默认', () => {
    const storage = memoryStorage({ [VOICE_PREF_KEY]: 'not-a-voice' })
    expect(loadVoiceId(storage)).toBe(DEFAULT_VOICE_ID)
  })

  it('存储抛错时依然静默降级，不阻塞通话', () => {
    const broken = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    }
    expect(loadVoiceId(broken)).toBe(DEFAULT_VOICE_ID)
    expect(() => persistVoiceId('longyingling_v3', broken)).not.toThrow()
  })

  it('音色中文名可用于展示与 i18n 键', () => {
    expect(voiceLabelZh('longxiaoxia_v3')).toBe('龙小夏')
    expect(voiceLabelZh('longanyang')).toBe('龙安洋')
    expect(voiceLabelZh('unknown')).toBe('龙小夏')
  })
})
