import { useEffect, useRef, useState } from 'react'
import { XiaoWAvatar, type XiaoWMood } from './XiaoWAvatar'
import { createAutoVoiceAdapter } from '../lib/voiceAdapter'
import {
  CALL_HINT,
  CALL_STATUS,
  CLOUD_VOICE_NOTICE,
  LOCAL_VOICE_NOTICE,
  type CallState,
  type VoiceAdapter,
  type VoiceAdapterEvents,
  type VoiceSubtitle,
} from '../lib/voiceTypes'

interface VoiceCallViewProps {
  onBack: () => void
  adapterFactory?: (events: VoiceAdapterEvents) => VoiceAdapter
}

const MOOD_BY_STATE: Record<CallState, XiaoWMood> = {
  idle: 'idle',
  connecting: 'thinking',
  listening: 'listening',
  thinking: 'thinking',
  speaking: 'happy',
  muted: 'idle',
  error: 'empathy',
  ended: 'happy',
}

function activityClass(state: CallState): string {
  if (state === 'listening') return 'voice-avatar--listening'
  if (state === 'speaking') return 'voice-avatar--speaking'
  if (state === 'thinking' || state === 'connecting') return 'voice-avatar--thinking'
  if (state === 'error') return 'voice-avatar--error'
  return ''
}

export function VoiceCallView({ onBack, adapterFactory }: VoiceCallViewProps) {
  const [state, setState] = useState<CallState>('idle')
  const [detail, setDetail] = useState<string | null>(null)
  const [subtitles, setSubtitles] = useState<VoiceSubtitle[]>([])
  const [muted, setMuted] = useState(false)
  const [speakerOn, setSpeakerOn] = useState(true)
  const [captionsOn, setCaptionsOn] = useState(true)

  const eventsRef = useRef<VoiceAdapterEvents | null>(null)
  if (!eventsRef.current) {
    eventsRef.current = {
      onState: (next, info) => {
        setState(next)
        setDetail((prev) => (next === 'error' ? (info ?? prev) : null))
      },
      onSubtitle: (subtitle) => {
        setSubtitles((prev) => [...prev, subtitle].slice(-20))
      },
      onError: (message) => setDetail(message),
    }
  }

  const adapterRef = useRef<VoiceAdapter | null>(null)
  if (!adapterRef.current) {
    const factory = adapterFactory ?? ((events: VoiceAdapterEvents) => createAutoVoiceAdapter(events))
    adapterRef.current = factory(eventsRef.current)
  }

  useEffect(() => {
    return () => {
      adapterRef.current?.dispose()
      adapterRef.current = null
    }
  }, [])

  const active = state === 'connecting' || state === 'listening' || state === 'thinking' || state === 'speaking' || state === 'muted'

  const startCall = async () => {
    if (!adapterRef.current) {
      const factory = adapterFactory ?? ((events: VoiceAdapterEvents) => createAutoVoiceAdapter(events))
      adapterRef.current = factory(eventsRef.current as VoiceAdapterEvents)
    }
    setMuted(false)
    setDetail(null)
    await adapterRef.current.start()
  }

  const endCall = () => {
    adapterRef.current?.stop()
    setMuted(false)
  }

  const back = () => {
    endCall()
    onBack()
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    adapterRef.current?.setMuted(next)
  }

  const toggleSpeaker = () => {
    const next = !speakerOn
    setSpeakerOn(next)
    adapterRef.current?.setSpeakerEnabled(next)
  }

  const retry = () => {
    setSubtitles([])
    void startCall()
  }

  const latestAssistant = [...subtitles].reverse().find((item) => item.role === 'assistant')

  return (
    <div className="view voice-view" data-call-state={state}>
      <header className="voice-header">
        <button
          type="button"
          className="voice-back"
          aria-label="返回文字聊天"
          onClick={back}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14.5 5 8 12l6.5 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="voice-title">
          <h1>和小W聊一会儿</h1>
          <p>{active ? '通话进行中' : '语音陪伴'}</p>
        </div>
        <span className={active ? 'voice-live voice-live--on' : 'voice-live'} aria-hidden="true">
          <i />
        </span>
      </header>

      <section className="voice-stage" aria-label="通话状态">
        <div className="voice-glow" aria-hidden="true" />
        <div className={`voice-avatar ${activityClass(state)}`}>
          <XiaoWAvatar mood={MOOD_BY_STATE[state]} size={180} title="小W · 语音陪伴形象" />
          <div className="voice-wave" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </div>
        <p className="voice-status" role="status" aria-live="polite">{CALL_STATUS[state]}</p>
        <p className="voice-hint">{CALL_HINT[state]}</p>
        {state === 'error' && detail && (
          <p className="voice-error" role="alert">{detail}</p>
        )}
      </section>

      {captionsOn && (
      <section className="voice-subtitles" aria-label="通话字幕">
        {subtitles.length === 0 ? (
          <p className="voice-subtitle-empty">开始通话后，你说的话和小W的回复会出现在这里。</p>
        ) : (
          <ul>
            {subtitles.map((item) => (
              <li
                key={item.id}
                className={
                  item.role === 'assistant'
                    ? item === latestAssistant
                      ? 'voice-line voice-line--w voice-line--latest'
                      : 'voice-line voice-line--w'
                    : 'voice-line voice-line--me'
                }
              >
                <span className="voice-line-role">{item.role === 'user' ? '我' : '小W'}</span>
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      <div className="voice-controls" aria-label="通话控制">
        {state === 'idle' || state === 'ended' ? (
          <button type="button" className="voice-btn voice-btn--start" onClick={() => void startCall()}>
            开始通话
          </button>
        ) : state === 'error' ? (
          <button type="button" className="voice-btn voice-btn--start" onClick={retry}>
            重试通话
          </button>
        ) : (
          <>
            <button
              type="button"
              className={muted ? 'voice-btn voice-btn--round is-off' : 'voice-btn voice-btn--round'}
              aria-label={muted ? '恢复麦克风' : '静音麦克风'}
              aria-pressed={muted}
              onClick={toggleMute}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" strokeWidth="1.9" />
                <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                {muted && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
              </svg>
              <span>{muted ? '已静音' : '麦克风'}</span>
            </button>
            <button
              type="button"
              className={speakerOn ? 'voice-btn voice-btn--round' : 'voice-btn voice-btn--round is-off'}
              aria-label={speakerOn ? '关闭扬声器' : '开启扬声器'}
              aria-pressed={speakerOn}
              disabled={!adapterRef.current.capabilities.tts}
              onClick={toggleSpeaker}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                <path d="M16 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
              <span>扬声器</span>
            </button>
            <button
              type="button"
              className="voice-btn voice-btn--hangup"
              aria-label="挂断通话"
              onClick={endCall}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4.5 13.5c4-4 11-4 15 0l-1.8 3.2-3.2-.8-1-2.4a8 8 0 0 0-4 0l-1 2.4-3.2.8z" fill="currentColor" />
              </svg>
              <span>挂断</span>
            </button>
            {state === 'speaking' && adapterRef.current?.capabilities.bargeIn && (
              <button
                type="button"
                className="voice-btn voice-btn--interrupt"
                aria-label="打断小W说话"
                onClick={() => adapterRef.current?.bargeIn?.()}
              >
                打断小W
              </button>
            )}
          </>
        )}
      </div>

      <div className="voice-secondary">
        <button
          type="button"
          className="voice-text-btn"
          aria-pressed={captionsOn}
          onClick={() => setCaptionsOn((open) => !open)}
        >
          {captionsOn ? '关闭字幕' : '开启字幕'}
        </button>
        <button type="button" className="voice-text-btn" onClick={back}>
          切换文字聊天
        </button>
      </div>

      {!captionsOn && <p className="voice-caption-off" role="note">字幕已关闭</p>}
      <p className="voice-privacy-note" role="note">
        {adapterRef.current?.capabilities.realAiVoice ? CLOUD_VOICE_NOTICE : LOCAL_VOICE_NOTICE}
      </p>
    </div>
  )
}
