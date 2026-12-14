import { apiUrl } from './apiBase'
import { createMockReply } from './mockProvider'
import { parseChatStickers } from './chatStickers'
import type {
  CallState,
  VoiceAdapter,
  VoiceAdapterEvents,
  VoiceCapabilities,
} from './voiceTypes'

/**
 * Web Speech API 在 TypeScript 标准 lib.dom 中没有类型声明，
 * 这里只声明本 Adapter 实际使用到的最小接口，避免引入新依赖。
 */
interface SpeechRecognitionResultLike {
  isFinal: boolean
  length: number
  0: { transcript: string }
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: { length: number; [index: number]: SpeechRecognitionResultLike }
}

interface SpeechRecognitionErrorLike {
  error: string
}

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

type RecognitionCtor = new () => SpeechRecognitionLike

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

function subtitleId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export interface LocalVoiceAdapterOptions {
  /** 可注入回复生成器，默认使用本地 mock，不调用任何真实 AI 接口 */
  reply?: (text: string) => string
}

/**
 * 本地语音 Adapter。
 *
 * 状态来源：
 * - connecting：用户点击开始后立即发出
 * - listening：getUserMedia 成功 / SpeechRecognition onstart / 播放结束 onend
 * - thinking：SpeechRecognition 返回 final 结果
 * - speaking：SpeechSynthesisUtterance onstart
 * - muted / error / ended：由用户操作或浏览器错误事件触发
 *
 * 不使用定时器模拟"正在聆听/正在说话"。
 * 明确边界：不调用真实 ASR/TTS 服务，不读取密钥，不上传音频。
 */
export function createLocalVoiceAdapter(
  events: VoiceAdapterEvents,
  options: LocalVoiceAdapterOptions = {},
): VoiceAdapter {
  const Ctor = recognitionCtor()
  const ttsAvailable = typeof window !== 'undefined'
    && typeof window.speechSynthesis !== 'undefined'
    && typeof window.SpeechSynthesisUtterance === 'function'

  const capabilities: VoiceCapabilities = {
    asr: Ctor !== null,
    tts: ttsAvailable,
    streaming: false,
    bargeIn: false,
    realAiVoice: false,
  }

  let recognition: SpeechRecognitionLike | null = null
  let stream: MediaStream | null = null
  let utterance: SpeechSynthesisUtterance | null = null
  let muted = false
  let stopped = false
  let disposed = false
  let endingTurn = false

  const reply = options.reply ?? createMockReply

  const releaseStream = () => {
    if (!stream) return
    for (const track of stream.getTracks()) track.stop()
    stream = null
  }

  const restartRecognition = () => {
    if (stopped || disposed || muted || !recognition) return
    endingTurn = false
    try {
      recognition.start()
    } catch {
      // 浏览器可能拒绝重复 start，忽略；下一轮事件会再次尝试
    }
  }

  const speak = (rawText: string) => {
    // 去掉小W人格里的表情标签，避免字幕出现 `[sticker:*]`、TTS 念出标签
    const text = parseChatStickers(rawText).text.trim()
    events.onSubtitle({ id: subtitleId('a'), role: 'assistant', text, final: true })
    if (!ttsAvailable || muted || disposed) {
      if (!stopped) restartRecognition()
      return
    }

    utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.02
    utterance.onstart = () => {
      if (!stopped && !disposed) events.onState('speaking')
    }
    utterance.onend = () => {
      utterance = null
      if (!stopped && !disposed) {
        events.onState('listening')
        restartRecognition()
      }
    }
    utterance.onerror = () => {
      utterance = null
      if (!stopped && !disposed) {
        events.onState('listening')
        restartRecognition()
      }
    }

    try {
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utterance)
    } catch {
      utterance = null
      if (!stopped && !disposed) {
        events.onState('listening')
        restartRecognition()
      }
    }
  }

  const handleResult = (event: SpeechRecognitionEventLike) => {
    if (stopped || disposed || muted) return
    let text = ''
    let final = false
    const results = event.results
    for (let index = event.resultIndex; index < results.length; index += 1) {
      const result = results[index]
      text += result?.[0]?.transcript ?? ''
      if (result?.isFinal) final = true
    }
    const transcript = text.trim()
    if (!transcript) return

    events.onSubtitle({
      id: subtitleId('u'),
      role: 'user',
      text: transcript,
      final,
    })
    if (!final) return

    endingTurn = true
    try {
      recognition?.stop()
    } catch {
      // ignore
    }
    events.onState('thinking')
    speak(reply(transcript))
  }

  const clearRecognitionHandlers = () => {
    if (!recognition) return
    recognition.onstart = null
    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null
  }

  return {
    capabilities,

    async start() {
      if (stopped || disposed) return
      events.onState('connecting')

      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        }
      } catch (error) {
        const denied = error instanceof DOMException
          && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
        events.onError(denied
          ? '麦克风权限被拒绝。你可以在浏览器设置里允许后重试，或切换回文字聊天。'
          : '无法打开麦克风，请检查设备后重试。')
        events.onState('error')
        return
      }

      if (stopped || disposed) {
        releaseStream()
        return
      }
      if (muted) {
        events.onState('muted')
        return
      }

      if (!Ctor) {
        // 麦克风已真实打开，但浏览器没有语音识别能力
        events.onState('listening')
        return
      }

      recognition = new Ctor()
      recognition.lang = 'zh-CN'
      recognition.continuous = false
      recognition.interimResults = true
      recognition.onstart = () => {
        if (!stopped && !disposed && !muted) events.onState('listening')
      }
      recognition.onresult = handleResult
      recognition.onerror = (error) => {
        if (stopped || disposed || endingTurn) return
        const denied = error?.error === 'not-allowed' || error?.error === 'service-not-allowed'
        events.onError(denied
          ? '麦克风权限被拒绝。你可以在浏览器设置里允许后重试，或切换回文字聊天。'
          : '语音识别暂时不可用，请重试或切换回文字聊天。')
        events.onState('error')
      }
      recognition.onend = () => {
        if (stopped || disposed || muted || endingTurn) return
        // 浏览器说完一句后会自动结束本轮识别，这里继续下一轮聆听
        restartRecognition()
      }

      try {
        recognition.start()
      } catch {
        events.onState('listening')
      }
    },

    stop() {
      if (stopped) return
      stopped = true
      endingTurn = true
      clearRecognitionHandlers()
      try {
        recognition?.abort()
      } catch {
        // ignore
      }
      recognition = null
      if (ttsAvailable) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
      }
      utterance = null
      releaseStream()
      events.onState('ended')
    },

    setMuted(next: boolean) {
      if (stopped || disposed) return
      muted = next
      if (stream) {
        for (const track of stream.getAudioTracks()) track.enabled = !next
      }
      if (next) {
        endingTurn = true
        try {
          recognition?.abort()
        } catch {
          // ignore
        }
        if (ttsAvailable) {
          try {
            window.speechSynthesis.cancel()
          } catch {
            // ignore
          }
        }
        utterance = null
        events.onState('muted')
      } else {
        events.onState('listening')
        restartRecognition()
      }
    },

    setSpeakerEnabled(enabled: boolean) {
      if (stopped || disposed || !ttsAvailable) return
      if (!enabled) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
        utterance = null
      }
    },

    dispose() {
      if (disposed) return
      disposed = true
      if (stopped) return
      stopped = true
      endingTurn = true
      clearRecognitionHandlers()
      try {
        recognition?.abort()
      } catch {
        // ignore
      }
      recognition = null
      if (ttsAvailable) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // ignore
        }
      }
      utterance = null
      releaseStream()
    },
  }
}

/* ────────────────────────────────────────────────────────────────
 * 真实云端语音 Adapter（ASR + LLM + TTS 全部走服务端代理）
 * 密钥只在服务端，前端只调用同源 /api/speech/* 与 /api/chat。
 * ──────────────────────────────────────────────────────────────── */

export interface CloudVoiceAdapterOptions {
  healthUrl?: string
  sttUrl?: string
  chatUrl?: string
  ttsUrl?: string
  voice?: string
  rate?: number
  sessionId?: string
  fetchImpl?: typeof fetch
  /** 云端 TTS 失败时是否回退到浏览器原生朗读（默认 true） */
  nativeFallback?: boolean
}

const CLOUD_ENDPOINTS = {
  health: apiUrl('/health'),
  stt: apiUrl('/speech/stt'),
  chat: apiUrl('/chat'),
  tts: apiUrl('/speech/tts'),
}

function randomId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function audioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null
  const scope = window as unknown as {
    AudioContext?: new () => AudioContext
    webkitAudioContext?: new () => AudioContext
  }
  return scope.AudioContext ?? scope.webkitAudioContext ?? null
}

/**
 * 把 TTS 响应解码成可直接播放的音频 Blob。
 *
 * CloudBase HTTP 网关在部分部署形态下不会解码云函数的 isBase64Encoded，
 * 会把 base64 文本当作 audio/mpeg 原样返回（首字节 `SUQz` = "ID3" 的 base64）。
 * 直接把这段文本塞进 <audio> 会 onerror → 降级浏览器机械音，CosyVoice 音色失效。
 * 这里做兼容解码：识别二进制 MP3 / base64 文本 / data URI 三种形态，
 * 已是真二进制则原样返回，零副作用。
 */
export function decodeTtsResponse(buffer: ArrayBuffer, contentType = ''): Blob {
  const bytes = new Uint8Array(buffer)
  const mimeType = contentType || 'audio/mpeg'
  // 真二进制 MP3：ID3 头 或 MPEG 帧同步 0xFF 0xEx。
  if (bytes.length >= 2 && (bytes[0] === 0x49 && bytes[1] === 0x44 || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
    return new Blob([buffer], { type: mimeType })
  }
  // 可能是 base64 文本（网关未解码）或 data URI。
  let text = ''
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
  } catch {
    return new Blob([buffer], { type: mimeType })
  }
  const comma = text.indexOf(',')
  const base64 = text.startsWith('data:') && comma >= 0 ? text.slice(comma + 1) : text
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return new Blob([buffer], { type: mimeType })
  }
  try {
    const binary = atob(base64)
    const out = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index)
    return new Blob([out], { type: mimeType })
  } catch {
    return new Blob([buffer], { type: mimeType })
  }
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('读取录音失败'))
    reader.readAsDataURL(blob)
  })
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index))
  }
}

/** 把解码后的 PCM 编码为 16bit 单声道 WAV，供云端 ASR 使用。 */
function audioBufferToWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(buffer.numberOfChannels, 1)
  const bytesPerSample = 2
  const dataSize = buffer.length * channels * bytesPerSample
  const arrayBuffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(arrayBuffer)
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, buffer.sampleRate, true)
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true)
  view.setUint16(32, channels * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  const samples = buffer.getChannelData(0)
  let offset = 44
  for (let index = 0; index < buffer.length; index += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[index]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += bytesPerSample
  }
  return new Blob([arrayBuffer], { type: 'audio/wav' })
}

const VAD = {
  intervalMs: 100,
  threshold: 0.035,
  startFrames: 2,
  endFrames: 8,
  bargeInThreshold: 0.06,
}

/**
 * 云端 Adapter：
 * - listening：MediaRecorder 真正采集 + Web Audio RMS 检测说话起止
 * - thinking：ASR 完成后发出，直到 LLM 返回
 * - speaking：TTS 音频真实播放期间
 * - 中断/挂断：立即停止 Audio、取消全部请求、释放麦克风与 AudioContext
 * 不持久化任何原始录音；blob 只在内存里转成 Data URI 后立即丢弃。
 */
export function createCloudVoiceAdapter(
  events: VoiceAdapterEvents,
  options: CloudVoiceAdapterOptions = {},
): VoiceAdapter {
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const sessionId = options.sessionId ?? randomId('voice')
  const nativeFallback = options.nativeFallback !== false
  // 当前音色可变：setVoice() 后下一次合成即使用新音色，无需重建 adapter。
  let currentVoice = options.voice
  const ttsAvailable = typeof window !== 'undefined'
    && typeof window.speechSynthesis !== 'undefined'
    && typeof window.SpeechSynthesisUtterance === 'function'
  const AcCtor = audioContextCtor()

  const capabilities: VoiceCapabilities = {
    asr: true,
    tts: true,
    streaming: false,
    bargeIn: true,
    realAiVoice: true,
  }

  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  let audioContext: AudioContext | null = null
  let sourceNode: MediaStreamAudioSourceNode | null = null
  let analyser: AnalyserNode | null = null
  let vadTimer: ReturnType<typeof setInterval> | null = null
  let currentAudio: HTMLAudioElement | null = null
  let chunks: Blob[] = []
  const controllers = new Set<AbortController>()
  let stopped = false
  let disposed = false
  let muted = false
  let speakerOn = true
  let busy = false
  let speakingDetected = false
  let loudFrames = 0
  let quietFrames = 0
  let phase: CallState = 'idle'
  let history: Array<{ role: 'user' | 'assistant'; content: string }> = []

  const emitState = (next: CallState) => {
    phase = next
    events.onState(next)
  }

  const newController = () => {
    const controller = new AbortController()
    controllers.add(controller)
    return controller
  }
  const dropController = (controller: AbortController) => {
    controllers.delete(controller)
  }
  const abortAll = () => {
    for (const controller of controllers) {
      try { controller.abort() } catch { /* ignore */ }
    }
    controllers.clear()
  }
  const stopAudio = () => {
    if (currentAudio) {
      try { currentAudio.pause() } catch { /* ignore */ }
      try { currentAudio.src = '' } catch { /* ignore */ }
      currentAudio = null
    }
    if (ttsAvailable) {
      try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    }
  }
  const releaseAudio = () => {
    if (vadTimer !== null) {
      clearInterval(vadTimer)
      vadTimer = null
    }
    try { sourceNode?.disconnect() } catch { /* ignore */ }
    sourceNode = null
    analyser = null
    if (audioContext) {
      try { void audioContext.close() } catch { /* ignore */ }
      audioContext = null
    }
    try { recorder?.stop() } catch { /* ignore */ }
    recorder = null
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
    }
    stream = null
    chunks = []
  }

  const playAudio = (blob: Blob): Promise<void> => new Promise((resolve, reject) => {
    if (!speakerOn) {
      resolve()
      return
    }
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    currentAudio = audio
    const cleanup = () => {
      try { URL.revokeObjectURL(url) } catch { /* ignore */ }
      if (currentAudio === audio) currentAudio = null
    }
    audio.onended = () => {
      cleanup()
      resolve()
    }
    audio.onerror = () => {
      cleanup()
      reject(new Error('音频播放失败'))
    }
    audio.play().catch((error: unknown) => {
      cleanup()
      reject(error)
    })
  })

  const speakNative = (text: string) => {
    if (!ttsAvailable || !speakerOn || stopped || disposed) {
      beginListening()
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = options.rate ?? 1
    utterance.onstart = () => {
      if (!stopped && !disposed) emitState('speaking')
    }
    utterance.onend = () => {
      if (!stopped && !disposed) beginListening()
    }
    utterance.onerror = () => {
      if (!stopped && !disposed) beginListening()
    }
    try {
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utterance)
    } catch {
      beginListening()
    }
  }

  const speak = async (text: string) => {
    emitState('speaking')
    const controller = newController()
    try {
      const response = await fetchImpl(options.ttsUrl ?? CLOUD_ENDPOINTS.tts, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Id': sessionId,
        },
        body: JSON.stringify({ text, voice: currentVoice, rate: options.rate }),
        signal: controller.signal,
      })
      dropController(controller)
      if (!response.ok) throw new Error(`TTS ${response.status}`)
      const buffer = await response.arrayBuffer()
      const blob = decodeTtsResponse(buffer, response.headers?.get?.('content-type') ?? '')
      await playAudio(blob)
      if (!stopped && !disposed) beginListening()
    } catch {
      dropController(controller)
      if (stopped || disposed) return
      if (nativeFallback && ttsAvailable) {
        events.onError('云端语音播放暂不可用，已切换为浏览器朗读；字幕仍可正常阅读。')
        speakNative(text)
      } else {
        events.onError('语音播放暂不可用，已保留文字字幕，你可以继续听或切换文字聊天。')
        beginListening()
      }
    }
  }

  const respond = async (text: string) => {
    history.push({ role: 'user', content: text })
    history = history.slice(-10)
    const controller = newController()
    let reply = ''
    try {
      const response = await fetchImpl(options.chatUrl ?? CLOUD_ENDPOINTS.chat, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-Id': sessionId,
        },
        body: JSON.stringify({ messages: history, mode: 'voice' }),
        signal: controller.signal,
      })
      dropController(controller)
      if (!response.ok) throw new Error(`CHAT ${response.status}`)
      const data = await response.json() as { reply?: string }
      reply = parseChatStickers(String(data?.reply ?? '')).text.trim()
      if (!reply) throw new Error('空回复')
    } catch {
      dropController(controller)
      if (stopped || disposed) return
      events.onError('小W 暂时没能回应，可以重试，也可以切换文字聊天。')
      emitState('error')
      return
    }
    history.push({ role: 'assistant', content: reply })
    history = history.slice(-10)
    events.onSubtitle({ id: subtitleId('a'), role: 'assistant', text: reply, final: true })
    await speak(reply)
  }

  const toWav = async (blob: Blob): Promise<Blob> => {
    if (!AcCtor) return blob
    try {
      if (!audioContext) audioContext = new AcCtor()
      const decoded = await audioContext.decodeAudioData(await blob.arrayBuffer())
      return audioBufferToWav(decoded)
    } catch {
      return blob
    }
  }

  const finishUtterance = async () => {
    if (busy || stopped || disposed || muted) return
    busy = true
    try {
      // 必须先 stop 才会触发 ondataavailable 收齐最后一段录音。
      try { recorder?.stop() } catch { /* ignore */ }
      await new Promise((resolve) => setTimeout(resolve, 80))
      const mime = recorder?.mimeType ?? 'audio/webm'
      const blob = new Blob(chunks, { type: mime })
      chunks = []
      if (blob.size < 1200) {
        beginListening()
        return
      }

      emitState('thinking')
      const dataUri = await blobToDataUri(await toWav(blob))
      const controller = newController()
      let text = ''
      try {
        const response = await fetchImpl(options.sttUrl ?? CLOUD_ENDPOINTS.stt, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Session-Id': sessionId,
          },
          body: JSON.stringify({ audio: dataUri, language: 'zh' }),
          signal: controller.signal,
        })
        dropController(controller)
        if (!response.ok) throw new Error(`STT ${response.status}`)
        const data = await response.json() as { text?: string }
        text = String(data?.text ?? '').trim()
        if (!text) throw new Error('空转写')
      } catch {
        dropController(controller)
        if (stopped || disposed) return
        events.onError('这次没听清楚，请再试一次，或切换文字聊天。')
        emitState('error')
        return
      }

      events.onSubtitle({ id: subtitleId('u'), role: 'user', text, final: true })
      await respond(text)
    } finally {
      busy = false
    }
  }

  const startRecording = () => {
    if (!stream || stopped || disposed) return
    chunks = []
    const preferred = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
      .find((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type))
    try {
      recorder = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined)
    } catch {
      recorder = null
    }
    if (!recorder) {
      events.onError('当前浏览器不支持录音，请切换文字聊天。')
      emitState('error')
      return
    }
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunks.push(event.data)
    }
    recorder.onstop = () => {
      void finishUtterance()
    }
    try {
      recorder.start()
    } catch {
      // 忽略重复 start
    }
  }

  const beginListening = () => {
    if (stopped || disposed || muted) return
    stopAudio()
    abortAll()
    if (recorder) {
      // 清除 onstop，避免"切换聆听态"被误判为用户说完一句话。
      recorder.onstop = null
      try { recorder.stop() } catch { /* ignore */ }
    }
    recorder = null
    chunks = []
    speakingDetected = false
    loudFrames = 0
    quietFrames = 0
    startRecording()
    emitState('listening')
  }

  const doBargeIn = () => {
    stopAudio()
    abortAll()
    busy = false
    beginListening()
  }

  const tickVad = () => {
    if (stopped || disposed || muted || !analyser) return
    const data = new Uint8Array(analyser.fftSize)
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let index = 0; index < data.length; index += 1) {
      const value = (data[index] - 128) / 128
      sum += value * value
    }
    const rms = Math.sqrt(sum / data.length)

    if (phase === 'speaking' && rms > VAD.bargeInThreshold) {
      doBargeIn()
      return
    }
    if (phase !== 'listening' || busy) return

    if (rms > VAD.threshold) {
      loudFrames += 1
      quietFrames = 0
      if (loudFrames >= VAD.startFrames) speakingDetected = true
    } else {
      quietFrames += 1
      loudFrames = 0
      if (speakingDetected && quietFrames >= VAD.endFrames) {
        speakingDetected = false
        void finishUtterance()
      }
    }
  }

  return {
    capabilities,

    async start() {
      if (stopped || disposed) return
      emitState('connecting')
      try {
        if (!navigator?.mediaDevices?.getUserMedia) throw new Error('不支持录音')
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      } catch (error) {
        const denied = error instanceof DOMException
          && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')
        events.onError(denied
          ? '麦克风权限被拒绝。你可以在浏览器设置里允许后重试，或切换回文字聊天。'
          : '无法打开麦克风，请检查设备后重试。')
        emitState('error')
        return
      }
      if (stopped || disposed) {
        releaseAudio()
        return
      }
      if (muted) {
        emitState('muted')
        return
      }

      if (AcCtor) {
        try {
          audioContext = new AcCtor()
          sourceNode = audioContext.createMediaStreamSource(stream)
          analyser = audioContext.createAnalyser()
          analyser.fftSize = 1024
          sourceNode.connect(analyser)
          vadTimer = setInterval(tickVad, VAD.intervalMs)
        } catch {
          analyser = null
        }
      }
      beginListening()
      if (!analyser) {
        events.onError('当前浏览器不支持语音活动检测，请点击「我说完了」提交录音。')
      }
    },

    stop() {
      if (stopped) return
      stopped = true
      abortAll()
      stopAudio()
      releaseAudio()
      emitState('ended')
    },

    setMuted(next: boolean) {
      if (stopped || disposed) return
      muted = next
      if (stream) {
        for (const track of stream.getAudioTracks()) track.enabled = !next
      }
      if (next) {
        abortAll()
        stopAudio()
        try { recorder?.stop() } catch { /* ignore */ }
        emitState('muted')
      } else {
        beginListening()
      }
    },

    setSpeakerEnabled(enabled: boolean) {
      speakerOn = enabled
      if (!enabled) stopAudio()
    },

    setVoice(voice: string) {
      // 只接受非空字符串；白名单校验在服务端 validateTtsPayload 也有兜底。
      if (typeof voice === 'string' && voice.trim()) currentVoice = voice.trim()
    },

    bargeIn() {
      if (!stopped && !disposed) doBargeIn()
    },

    dispose() {
      if (disposed) return
      disposed = true
      if (stopped) return
      stopped = true
      abortAll()
      stopAudio()
      releaseAudio()
    },
  }
}

/**
 * 自动选择：/health.voiceReady=true 走真实云端链路，否则走本地演示 Adapter。
 * 首次 start() 时才探测能力，避免入口点击时产生网络请求。
 */
export function createAutoVoiceAdapter(
  events: VoiceAdapterEvents,
  options: CloudVoiceAdapterOptions = {},
): VoiceAdapter {
  let inner: VoiceAdapter | null = null
  let pending: Promise<VoiceAdapter> | null = null

  const ensure = async (): Promise<VoiceAdapter> => {
    if (inner) return inner
    if (!pending) {
      pending = (async () => {
        const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 3000)
        try {
          const response = await fetchImpl(options.healthUrl ?? CLOUD_ENDPOINTS.health, {
            signal: controller.signal,
          })
          clearTimeout(timer)
          if (!response.ok) return createLocalVoiceAdapter(events)
          const data = await response.json() as { voiceReady?: boolean }
          return data?.voiceReady
            ? createCloudVoiceAdapter(events, options)
            : createLocalVoiceAdapter(events)
        } catch {
          clearTimeout(timer)
          return createLocalVoiceAdapter(events)
        }
      })()
    }
    inner = await pending
    return inner
  }

  // 未探测前保守声明为本地演示，避免误报"真实云端"；start() 后按实际链路更新。
  const optimisticCapabilities: VoiceCapabilities = {
    asr: true,
    tts: true,
    streaming: false,
    bargeIn: false,
    realAiVoice: false,
  }

  return {
    get capabilities() {
      return inner?.capabilities ?? optimisticCapabilities
    },
    async start() {
      const adapter = await ensure()
      await adapter.start()
    },
    stop() {
      inner?.stop()
    },
    setMuted(muted: boolean) {
      inner?.setMuted(muted)
    },
    setSpeakerEnabled(enabled: boolean) {
      inner?.setSpeakerEnabled(enabled)
    },
    setVoice(voice: string) {
      // 通话未开始前 inner 可能为 null：把音色暂存到 options，start() 创建 inner 时自然带上。
      options.voice = voice
      inner?.setVoice?.(voice)
    },
    bargeIn() {
      inner?.bargeIn?.()
    },
    dispose() {
      inner?.dispose()
      inner = null
      pending = null
    },
  }
}
