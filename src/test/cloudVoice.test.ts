import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAutoVoiceAdapter, createCloudVoiceAdapter } from '../lib/voiceAdapter'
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
