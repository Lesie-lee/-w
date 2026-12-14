/**
 * 语音陪伴通话状态与 Adapter 契约。
 * 注意：本模块只定义接口与状态，不包含任何真实语音 API 调用。
 */

export type CallState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'muted'
  | 'error'
  | 'ended'

export interface VoiceSubtitle {
  id: string
  role: 'user' | 'assistant'
  text: string
  final: boolean
}

export interface VoiceCapabilities {
  /** 是否具备语音转文字能力 */
  asr: boolean
  /** 是否具备语音播放能力 */
  tts: boolean
  /** 是否具备流式传输能力 */
  streaming: boolean
  /** 是否支持用户打断 AI 语音 */
  bargeIn: boolean
  /** 是否为真实 AI 语音（本地 Adapter 永远为 false） */
  realAiVoice: boolean
}

export interface VoiceAdapterEvents {
  onState: (state: CallState, detail?: string) => void
  onSubtitle: (subtitle: VoiceSubtitle) => void
  onError: (message: string) => void
}

/**
 * 语音服务适配器。真实语音服务（ASR/LLM/TTS）后续按此接口实现即可替换本地版，
 * 页面状态机与 UI 不需要改动。
 */
export interface VoiceAdapter {
  readonly capabilities: VoiceCapabilities
  /** 由用户点击「开始通话」后调用，此后才申请麦克风权限 */
  start(): Promise<void>
  /** 结束通话：停止采集、停止播放、释放资源 */
  stop(): void
  setMuted(muted: boolean): void
  setSpeakerEnabled(enabled: boolean): void
  /**
   * 运行时切换云端 TTS 音色（CosyVoice）。可选：本地 Adapter 与测试替身无需实现。
   * 仅改变下一次合成使用的音色，不影响当前播放与通话状态。
   */
  setVoice?(voice: string): void
  /** 打断当前 AI 语音播放（Barge-in）。不支持的实现可留空。 */
  bargeIn?(): void
  dispose(): void
}

export const CALL_STATUS: Record<CallState, string> = {
  idle: '准备好了吗？我们聊一会儿吧',
  connecting: '正在连接小W……',
  listening: '我在听',
  thinking: '让我想一想……',
  speaking: '小W正在说话',
  muted: '麦克风已关闭',
  error: '连接出了点问题',
  ended: '今天聊得怎么样？想说的话，随时可以再来找我',
}

export const CALL_HINT: Record<CallState, string> = {
  idle: '点击开始通话后，才会申请麦克风权限',
  connecting: '正在准备麦克风与语音识别',
  listening: '小W 在认真听，说完停顿一下就好',
  thinking: '正在组织一句更适合说出来的话',
  speaking: '你可以打断小W说话，也可以随时挂断',
  muted: '点一下麦克风图标就能继续说话',
  error: '可以重试，也可以切换回文字聊天',
  ended: '想继续聊的时候，随时可以再开始',
}

/** 仅为本地验证用；明确不是真实 AI 语音服务 */
export const LOCAL_VOICE_NOTICE =
  '本地演示：语音识别与播放使用浏览器能力，回复由本地模拟生成，未连接真实 AI 语音服务。浏览器可能把语音送往其服务商处理，请勿说出真实个人内容。'

/** 真实云端语音路径的数据处理说明 */
export const CLOUD_VOICE_NOTICE =
  '真实语音陪伴：录音仅在本次请求内转写，不会保存原始音频；转写文本会经服务端发送给模型生成回复，回复由云端语音合成播放。语音服务按用量计费，请留意通话时长。'
