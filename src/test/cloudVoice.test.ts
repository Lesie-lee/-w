import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutoVoiceAdapter, createCloudVoiceAdapter, decodeTtsResponse } from '../lib/voiceAdapter'
import type { CallState, VoiceAdapterEvents } from '../lib/voiceTypes'

interface Events {
  states: CallState[]
  texts: string[]
  errors: string[]
  events: VoiceAdapterEvents
}

function makeEvents(): Events {
  const record: Events = {
    states: [],
    texts: [],
    errors: [],
    events: {
      onState: (state) => record.states.push(state),
      onSubtitle: (subtitle) => record.texts.push(subtitle.text),
      onError: (message) => record.errors.push(message),
    },
  }
  return record
}

let stopTrack = vi.fn()
let rmsLevel = 0
let playCalls = 0

class FakeAnalyser {
  fftSize = 1024
  getByteTimeDomainData(array: Uint8Array): void {
    const amplitude = rmsLevel > 0 ? 100 : 0
    for (let index = 0; index < array.length; index += 1) {
      array[index] = 128 + (index % 2 === 0 ? amplitude : -amplitude)
    }
  }
}

class FakeAudioContext {
  createMediaStreamSource(): { connect: () => void; disconnect: () => void } {
    return { connect: () => undefined, disconnect: () => undefined }
  }
  createAnalyser(): FakeAnalyser {
    return new FakeAnalyser()
  }
  close(): Promise<void> {
    return Promise.resolve()
  }
}

class FakeMediaRecorder {
  static isTypeSupported(): boolean { return true }
  static emitData = false
  mimeType = 'audio/webm'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onstop: (() => void) | null = null
  start(): void { /* 由测试控制 */ }
  stop(): void {
    if (FakeMediaRecorder.emitData) {
      FakeMediaRecorder.emitData = false
      this.ondataavailable?.({ data: new Blob([new Uint8Array(2000)]) })
    }
    this.onstop?.()
  }
}

class FakeAudio {
  src = ''
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  play(): Promise<void> {
    playCalls += 1
    this.onended?.()
    return Promise.resolve()
  }
  pause(): void { /* noop */ }
}

function makeFetch(overrides: Record<string, unknown> = {}) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const payload = overrides[url]
    if (payload !== undefined) return payload as Response
    if (url.includes('/health')) {
      return new Response(JSON.stringify({ voiceReady: true }), { status: 200 })
    }
    if (url.includes('/api/speech/stt')) {
      return new Response(JSON.stringify({ text: '今天有点累' }), { status: 200 })
    }
    if (url.includes('/api/chat')) {
      const body = JSON.parse(String(init?.body ?? '{}'))
      expect(body.mode).toBe('voice')
      return new Response(JSON.stringify({ reply: '我在呢，先歇一会儿。' }), { status: 200 })
    }
    if (url.includes('/api/speech/tts')) {
      return new Response(new Blob(['fake-audio']), { status: 200 })
    }
    throw new Error(`unexpected fetch: ${url}`)
  }) as unknown as typeof fetch
}

beforeEach(() => {
  stopTrack = vi.fn()
  rmsLevel = 0
  playCalls = 0
  FakeMediaRecorder.emitData = false
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => ({
        getTracks: () => [{ stop: stopTrack }],
        getAudioTracks: () => [{ stop: stopTrack, enabled: true }],
      })),
    },
  })
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:fake' })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined })
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder)
  vi.stubGlobal('Audio', FakeAudio)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('TTS 响应解码（网关 base64 兼容，修复机械音根因）', () => {
  const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
  const readBlob = (blob: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsArrayBuffer(blob)
  })

  it('base64 文本（SUQz=ID3）被解码成真 MP3 二进制', async () => {
    // 真实 MP3 头 ID3 的 base64 前缀即 "SUQz"
    const rawMp3 = Uint8Array.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0d])
    const base64 = toBase64(rawMp3)
    expect(base64.startsWith('SUQz')).toBe(true)
    const bytes = new TextEncoder().encode(base64)
    const blob = decodeTtsResponse(bytes.buffer, 'audio/mpeg')
    expect(Array.from(await readBlob(blob))).toEqual(Array.from(rawMp3))
  })

  it('已是二进制 MP3 时原样返回，不二次解码', async () => {
    const rawMp3 = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0xff, 0xfb])
    const blob = decodeTtsResponse(rawMp3.buffer, 'audio/mpeg')
    expect(Array.from(await readBlob(blob))).toEqual(Array.from(rawMp3))
  })

  it('MPEG 帧同步头（无 ID3）也被识别为二进制', async () => {
    const rawMp3 = Uint8Array.from([0xff, 0xfb, 0x90, 0x64])
    const blob = decodeTtsResponse(rawMp3.buffer, 'audio/mpeg')
    expect(Array.from(await readBlob(blob))).toEqual(Array.from(rawMp3))
  })

  it('data URI 形态的 base64 音频也能解码', async () => {
    const rawMp3 = Uint8Array.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00])
    const dataUri = `data:audio/mpeg;base64,${toBase64(rawMp3)}`
    const blob = decodeTtsResponse(new TextEncoder().encode(dataUri).buffer, 'audio/mpeg')
    expect(Array.from(await readBlob(blob))).toEqual(Array.from(rawMp3))
  })
})

describe('真实云端语音 Adapter', () => {
  it('health.voiceReady=true 时选择真实云端链路，false 时降级本地', async () => {
    const readyEvents = makeEvents()
    const readyAdapter = createAutoVoiceAdapter(readyEvents.events, {
      fetchImpl: makeFetch(),
      nativeFallback: false,
    })
    expect(readyAdapter.capabilities.realAiVoice).toBe(false)
    await readyAdapter.start()
    expect(readyAdapter.capabilities.realAiVoice).toBe(true)
    expect(readyEvents.states).toContain('listening')
    readyAdapter.stop()

    const fallbackEvents = makeEvents()
    const fallbackAdapter = createAutoVoiceAdapter(fallbackEvents.events, {
      fetchImpl: makeFetch({ '/health': new Response(JSON.stringify({ voiceReady: false }), { status: 200 }) }),
    })
    await fallbackAdapter.start()
    expect(fallbackAdapter.capabilities.realAiVoice).toBe(false)
    fallbackAdapter.stop()
  })

  it('真实链路按 ASR → LLM → TTS 顺序执行并输出字幕', async () => {
    const record = makeEvents()
    const fetchImpl = makeFetch()
    const adapter = createCloudVoiceAdapter(record.events, {
      fetchImpl,
      nativeFallback: false,
    })
    await adapter.start()

    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    const urls = (fetchImpl as unknown as { mock: { calls: Array<[string]> } }).mock.calls
      .map((call) => String(call[0]))
    expect(urls.some((url) => url.includes('/api/speech/stt'))).toBe(true)
    expect(urls.some((url) => url.includes('/api/chat'))).toBe(true)
    expect(urls.some((url) => url.includes('/api/speech/tts'))).toBe(true)
    expect(record.texts).toContain('今天有点累')
    expect(record.texts).toContain('我在呢，先歇一会儿。')
    expect(record.states).toContain('thinking')
    expect(record.states).toContain('speaking')
    expect(playCalls).toBe(1)
    adapter.stop()
  })

  it('TTS 请求携带指定音色与 0.92 舒缓语速', async () => {
    const record = makeEvents()
    const captured: { body: Record<string, unknown> | null } = { body: null }
    const baseFetch = makeFetch()
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/speech/tts')) {
        captured.body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      }
      return baseFetch(input, init)
    }) as unknown as typeof fetch
    const adapter = createCloudVoiceAdapter(record.events, {
      fetchImpl,
      voice: 'longxiaoxia_v3',
      rate: 0.92,
      nativeFallback: false,
    })
    await adapter.start()

    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    expect(captured.body).not.toBeNull()
    expect(captured.body?.voice).toBe('longxiaoxia_v3')
    expect(captured.body?.rate).toBe(0.92)
    adapter.stop()
  })

  it('setVoice 运行时切换音色，下一次合成即使用新音色', async () => {
    const record = makeEvents()
    const ttsVoices: string[] = []
    const baseFetch = makeFetch()
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/speech/tts')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        ttsVoices.push(String(body.voice))
      }
      return baseFetch(input, init)
    }) as unknown as typeof fetch
    const adapter = createCloudVoiceAdapter(record.events, {
      fetchImpl,
      voice: 'longxiaoxia_v3',
      nativeFallback: false,
    })
    await adapter.start()

    // 第一轮：默认小夏
    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    // 切换到男声后再说一轮
    adapter.setVoice?.('longanyang')
    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    expect(ttsVoices.length).toBeGreaterThanOrEqual(2)
    expect(ttsVoices[0]).toBe('longxiaoxia_v3')
    expect(ttsVoices.at(-1)).toBe('longanyang')
    adapter.stop()
  })

  it('auto adapter 在 start 前 setVoice 也能带入音色', async () => {
    const record = makeEvents()
    let ttsVoice = ''
    const baseFetch = makeFetch()
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('/api/speech/tts')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        ttsVoice = String(body.voice)
      }
      return baseFetch(input, init)
    }) as unknown as typeof fetch
    const adapter = createAutoVoiceAdapter(record.events, {
      fetchImpl,
      voice: 'longxiaoxia_v3',
      nativeFallback: false,
    })
    // 通话开始前切换——此时 inner 尚未创建
    adapter.setVoice?.('longyingling_v3')
    await adapter.start()

    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    expect(ttsVoice).toBe('longyingling_v3')
    adapter.stop()
  })

  it('云端 TTS 失败时给出清晰提示并保留字幕', async () => {
    const record = makeEvents()
    const fetchImpl = makeFetch({
      '/api/speech/tts': new Response('failed', { status: 500 }),
    })
    const adapter = createCloudVoiceAdapter(record.events, {
      fetchImpl,
      nativeFallback: false,
    })
    await adapter.start()

    FakeMediaRecorder.emitData = true
    rmsLevel = 1
    await new Promise((resolve) => setTimeout(resolve, 260))
    rmsLevel = 0
    await new Promise((resolve) => setTimeout(resolve, 1300))

    expect(record.errors.some((message) => message.includes('语音播放暂不可用'))).toBe(true)
    expect(record.texts).toContain('我在呢，先歇一会儿。')
    adapter.stop()
  })

  it('打断与挂断立即释放音频和麦克风资源', async () => {
    const record = makeEvents()
    const adapter = createCloudVoiceAdapter(record.events, {
      fetchImpl: makeFetch(),
      nativeFallback: false,
    })
    await adapter.start()
    expect(stopTrack).not.toHaveBeenCalled()

    adapter.bargeIn?.()
    expect(record.states.at(-1)).toBe('listening')

    adapter.stop()
    expect(stopTrack).toHaveBeenCalled()
    expect(record.states.at(-1)).toBe('ended')
  })
})
