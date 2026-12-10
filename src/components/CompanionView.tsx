import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ChatMessage } from '../types'
import { fetchProviderHealth, getProviderName, sendChat, type ProviderHealth } from '../lib/aiProvider'
import { createMockReply } from '../lib/mockProvider'
import { parseChatStickers } from '../lib/chatStickers'
import { classifyBuddyAction, type BuddyAction } from '../lib/buddyActions'
import { loadWarmMoments, toggleWarmMoment, type WarmMoment } from '../lib/warmMoments'
import { CompanionBuddy } from './CompanionBuddy'
import { ChatSticker } from './ChatSticker'
import { BreathingCard } from './BreathingCard'
import { WMonster } from './WMonster'
import { VoiceCallView } from './VoiceCallView'
import { ChatModeSwitch } from './ChatModeSwitch'
import { SafetyCareCard } from './SafetyCareCard'
import { StickerBubble } from './StickerBubble'
import { QUICK_STICKERS, type QuickSticker } from '../lib/quickStickers'
import { DEFAULT_CHAT_MODE, type ChatMode } from '../lib/chatModes'
import { detectHighRisk, isLateNight, shouldHintAfterTurns } from '../lib/safetyCare'
import {
  clearCapsule,
  greetingWithMemory,
  loadCapsule,
  saveCapsule,
  type MemoryCapsule,
} from '../lib/memoryCapsule'

const WELCOME: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: '嗨，今天过得怎么样？',
  createdAt: new Date(0).toISOString(),
}

const QUICK_MOODS = [
  { label: '有点累', text: '今天有点累，想跟你说说……' },
  { label: '求抱抱', text: '想求个抱抱，可以吗？' },
  { label: '想吐槽', text: '想吐槽一下今天的事……' },
  { label: '小确幸', text: '想分享一个小确幸：' },
] as const

function timeGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 5) return '夜深了，还醒着呀。要不要和我说说话？'
  if (hour < 9) return '早上好，新的一天我们慢慢来。'
  if (hour < 12) return '上午好，今天过得怎么样？'
  if (hour < 14) return '中午好，记得给自己喘口气。'
  if (hour < 18) return '下午好，辛苦啦。'
  if (hour < 22) return '晚上好，今天想聊点什么？'
  return '夜深了，把今天轻轻放下来吧。'
}

type Mode = 'checking' | 'mock' | 'ready' | 'unavailable'

interface CompanionViewProps {
  initialText?: string | null
  onInitialTextConsumed?: () => void
  voiceActive?: boolean
  onVoiceEnter?: () => void
  onVoiceExit?: () => void
}

function localId(): string {
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function CompanionView({ initialText, onInitialTextConsumed, voiceActive, onVoiceEnter, onVoiceExit }: CompanionViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { ...WELCOME, content: greetingWithMemory(loadCapsule()) ?? timeGreeting() },
  ])
  const [input, setInput] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [mode, setMode] = useState<Mode>(() => (getProviderName() === 'http' ? 'checking' : 'mock'))
  const [health, setHealth] = useState<ProviderHealth | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [empathyActive, setEmpathyActive] = useState(false)
  const [buddyAction, setBuddyAction] = useState<BuddyAction>('none')
  const [stickerPanelOpen, setStickerPanelOpen] = useState(false)
  const [warmMoments, setWarmMoments] = useState<WarmMoment[]>(() => loadWarmMoments())
  const [showWarm, setShowWarm] = useState(false)
  const [hugHintFor, setHugHintFor] = useState<string | null>(null)
  const [chatMode, setChatMode] = useState<ChatMode>(DEFAULT_CHAT_MODE)
  const [safetyCardOpen, setSafetyCardOpen] = useState(false)
  const [restHintOpen, setRestHintOpen] = useState(false)
  const [memoryCapsule, setMemoryCapsule] = useState<MemoryCapsule | null>(() => loadCapsule())
  const abortRef = useRef<AbortController | null>(null)
  const empathyTimer = useRef<number | null>(null)
  const actionTimer = useRef<number | null>(null)
  const hugTimer = useRef<number | null>(null)
  const sentInitial = useRef<string | null>(null)
  const restHintShown = useRef(false)
  const stickerReplyTimer = useRef<number | null>(null)

  const buddyState = waiting
    ? 'thinking'
    : input.trim()
      ? 'listening'
      : empathyActive
        ? 'empathy'
        : 'idle'

  useEffect(() => {
    if (getProviderName() !== 'http') return
    const controller = new AbortController()
    fetchProviderHealth(controller.signal)
      .then((result) => {
        setHealth(result)
        setMode(result.providerReady ? 'ready' : 'unavailable')
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        setMode('unavailable')
      })
    return () => controller.abort()
  }, [])

  // 深夜进入陪伴时给一次温和作息提醒（可关闭，不打断使用）
  useEffect(() => {
    if (isLateNight()) {
      setRestHintOpen(true)
      restHintShown.current = true
    }
  }, [])

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      for (const timer of [empathyTimer, actionTimer, hugTimer, stickerReplyTimer]) {
        if (timer.current !== null) window.clearTimeout(timer.current)
      }
    }
  }, [])

  const showEmpathy = () => {
    setEmpathyActive(true)
    if (empathyTimer.current !== null) window.clearTimeout(empathyTimer.current)
    empathyTimer.current = window.setTimeout(() => setEmpathyActive(false), 3200)
  }

  const triggerBuddyAction = (action: BuddyAction) => {
    if (action === 'none') return
    setBuddyAction(action)
    if (actionTimer.current !== null) window.clearTimeout(actionTimer.current)
    actionTimer.current = window.setTimeout(() => setBuddyAction('none'), 3000)
  }

  const reactToReply = (reply: string, userText: string) => {
    const parsed = parseChatStickers(reply)
    triggerBuddyAction(classifyBuddyAction(userText, parsed.stickers[0] ?? null))
  }

  // ≥2 轮有效对话后写入本地记忆胶囊（纯 localStorage，失败静默降级）
  const rememberIfDue = (all: ChatMessage[]) => {
    const userTexts = all.filter((item) => item.role === 'user').map((item) => item.content)
    if (userTexts.length < 2) return
    const saved = saveCapsule(userTexts)
    if (saved) setMemoryCapsule(saved)
  }

  const sendText = async (text: string) => {
    if (!text || waiting) return

    // 本地轻量检测：命中高危表达时在对话区呈现关怀资源，不阻断发送。
    if (detectHighRisk(text)) setSafetyCardOpen(true)

    const userMessage: ChatMessage = {
      id: localId(),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setWaiting(true)
    setError(null)
    setEmpathyActive(false)

    if (!restHintShown.current &&
        shouldHintAfterTurns([...messages, userMessage].filter((m) => m.role === 'user').length)) {
      restHintShown.current = true
      setRestHintOpen(true)
    }

    if (mode === 'mock' || mode === 'unavailable') {
      const reply = createMockReply(text)
      const replyMessage: ChatMessage = {
        id: localId(),
        role: 'assistant',
        content: reply,
        createdAt: new Date().toISOString(),
        source: 'mock',
      }
      setMessages((prev) => [...prev, replyMessage])
      setWaiting(false)
      showEmpathy()
      reactToReply(reply, text)
      rememberIfDue([...messages, userMessage, replyMessage])
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    try {
      const result = await sendChat([...messages, userMessage], controller.signal, chatMode)
      const replyMessage: ChatMessage = {
        id: localId(),
        role: 'assistant',
        content: result.reply,
        createdAt: new Date().toISOString(),
        source: result.source,
      }
      setMessages((prev) => [...prev, replyMessage])
      showEmpathy()
      reactToReply(result.reply, text)
      rememberIfDue([...messages, userMessage, replyMessage])
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : '发送失败，请稍后再试。')
      setEmpathyActive(false)
    } finally {
      abortRef.current = null
      setWaiting(false)
    }
  }

  useEffect(() => {
    if (!initialText || mode === 'checking') return
    if (sentInitial.current === initialText) return
    sentInitial.current = initialText
    onInitialTextConsumed?.()
    void sendText(initialText)
  }, [initialText, mode, onInitialTextConsumed, sendText])

  const handleSend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void sendText(input.trim())
  }

  // 发个小表情：独立贴纸通道，不触碰 sendText 文字主流程 / AI / 记忆胶囊 / 安全检测。
  const sendQuickSticker = (sticker: QuickSticker) => {
    if (waiting) return
    setStickerPanelOpen(false)
    const userSticker: ChatMessage = {
      id: localId(),
      role: 'user',
      content: sticker.text,
      createdAt: new Date().toISOString(),
      sticker: { key: sticker.key, emoji: sticker.emoji, label: sticker.label },
    }
    setMessages((prev) => [...prev, userSticker])
    triggerBuddyAction(sticker.key === 'hug' || sticker.key === 'thanks' ? 'hug' : 'pat')

    if (stickerReplyTimer.current !== null) window.clearTimeout(stickerReplyTimer.current)
    stickerReplyTimer.current = window.setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: localId(),
          role: 'assistant',
          content: sticker.reply,
          createdAt: new Date().toISOString(),
          echoEmoji: sticker.emoji,
        },
      ])
      showEmpathy()
      stickerReplyTimer.current = null
    }, 420)
  }

  const toggleWarm = (moment: { id: string; content: string; createdAt: string }) => {
    toggleWarmMoment(moment)
    setWarmMoments(loadWarmMoments())
  }

  const hugAgain = (id: string) => {
    triggerBuddyAction('hug')
    setHugHintFor(id)
    if (hugTimer.current !== null) window.clearTimeout(hugTimer.current)
    hugTimer.current = window.setTimeout(() => setHugHintFor(null), 2600)
  }

  const notice = {
    checking: {
      title: '正在检查陪伴服务',
      text: '稍等片刻，确认当前用的是演示回复还是真实模型。',
    },
    mock: {
      title: '演示模式',
      text: '当前回复为模拟生成，未连接任何真实 AI 服务。小W 不是心理医生，不能替代专业心理治疗。',
    },
    ready: {
      title: '已连接真实 AI',
      text: `由 ${health?.model ?? 'DashScope 模型'} 提供回复，对话内容会发送至阿里云百炼。小W 不是心理医生，不能替代专业心理治疗。`,
    },
    unavailable: {
      title: '演示模式（服务暂不可用）',
      text: '真实 AI 服务暂不可用，当前回复为模拟生成，未连接任何真实 AI 服务。小W 不是心理医生，不能替代专业心理治疗。',
    },
  }[mode]

  if (voiceActive) {
    return <VoiceCallView onBack={() => onVoiceExit?.()} />
  }

  return (
    <div className="view companion-view companion-chat">
      <div className={mode === 'ready' ? 'demo-notice chat-notice is-ready' : 'demo-notice chat-notice'} role="note">
        <strong>{notice.title}</strong>
        <span>{notice.text}</span>
      </div>

      <div className="buddy-strip" aria-label="小W 陪伴状态">
        <CompanionBuddy state={buddyState} action={buddyAction} />
      </div>

      <section className="chat chat-immersive" aria-label="对话记录">
        <ul className="message-list">
          {messages.map((message) => {
            const parsed = message.role === 'assistant'
              ? parseChatStickers(message.content)
              : { text: message.content, stickers: [] }
            const soothing = message.role === 'assistant' && (
              parsed.stickers.some((key) => key !== 'sun') ||
              /抱抱|陪|听见|难过|委屈|累|焦虑|辛苦|安慰/.test(parsed.text)
            )
            const bubbleClass = [
              'message',
              message.role,
              message.role === 'assistant' ? (soothing ? 'bubble--soothing' : 'bubble--daily') : '',
            ].filter(Boolean).join(' ')
            const isWarm = warmMoments.some((item) => item.id === message.id)
            const avatarMood = buddyAction === 'hug' || buddyAction === 'pat' || empathyActive
              ? 'happy'
              : buddyState
            return (
              <li key={message.id} className={bubbleClass}>
                {message.role === 'assistant' && (
                  <span className="message-avatar" aria-hidden="true">
                    <WMonster mood={avatarMood} size={38} />
                  </span>
                )}
                <div className="message-body">
                  <span className="message-role">{message.role === 'user' ? '我' : '小W'}</span>
                  {message.sticker ? (
                    <StickerBubble
                      emoji={message.sticker.emoji}
                      label={message.sticker.label}
                      text={parsed.text}
                    />
                  ) : (
                    <p>
                      {message.id === 'welcome' ? (
                        <button
                          type="button"
                          className="message-link"
                          onClick={() => setInput(QUICK_MOODS[0].text)}
                        >
                          {parsed.text}
                        </button>
                      ) : (
                        <>
                          {message.echoEmoji && (
                            <span className="sticker-echo" aria-hidden="true">{message.echoEmoji}</span>
                          )}
                          {parsed.text}
                        </>
                      )}
                    </p>
                  )}
                  {message.id === 'welcome' && (
                    <div className="suggest-chips">
                      {QUICK_MOODS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          className="suggest-chip"
                          onClick={() => setInput(item.text)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {message.id === 'welcome' && memoryCapsule && (
                    <div className="memory-capsule-note">
                      <span>小W 记得你上次的心事</span>
                      <button
                        type="button"
                        className="memory-clear-btn"
                        onClick={() => {
                          clearCapsule()
                          setMemoryCapsule(null)
                        }}
                      >
                        清除记忆
                      </button>
                    </div>
                  )}
                  {parsed.stickers.length > 0 && (
                    <div className="message-stickers">
                      {parsed.stickers.map((key) => (
                        <div key={key} className="sticker-with-action">
                          <ChatSticker kind={key} />
                          {key === 'hug' && message.role === 'assistant' && (
                            <button
                              type="button"
                              className="hug-again"
                              aria-label="再抱一次"
                              onClick={() => hugAgain(message.id)}
                            >
                              再抱一次
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {hugHintFor === message.id && <span className="hug-hint">小W 又抱紧了一点</span>}
                  {message.role === 'assistant' && message.id !== 'welcome' && (
                    <button
                      type="button"
                      className="warm-toggle"
                      aria-label={isWarm ? '取消收藏温暖瞬间' : '收藏温暖瞬间'}
                      aria-pressed={isWarm}
                      onClick={() => toggleWarm(message)}
                    >
                      {isWarm ? '已收藏' : '收藏'}
                    </button>
                  )}
                  {message.source === 'mock' && <span className="mock-badge">模拟回复</span>}
                </div>
              </li>
            )
          })}
        </ul>
        <SafetyCareCard open={safetyCardOpen} onClose={() => setSafetyCardOpen(false)} />
        {restHintOpen && (
          <div className="rest-hint" role="note">
            <span>已经聊了好一会儿啦。若不是紧急的事，今晚先让自己好好睡一觉，明天我还在。</span>
            <button type="button" onClick={() => setRestHintOpen(false)}>知道了</button>
          </div>
        )}
        {waiting && <p className="typing" aria-live="polite">小W 正在认真听……</p>}
        {error && <p className="chat-error" role="alert">{error}</p>}

        <div className="warm-panel">
          <button
            type="button"
            className="warm-panel-toggle"
            aria-expanded={showWarm}
            onClick={() => setShowWarm((open) => !open)}
          >
            收藏的温暖瞬间 · {warmMoments.length}
          </button>
          {showWarm && (
            <div className="warm-panel-body">
              {warmMoments.length === 0 ? (
                <p className="empty">还没有收藏。遇到想留住的话，点一下「收藏」。</p>
              ) : (
                <ul>
                  {warmMoments.map((moment) => (
                    <li key={moment.id}>
                      <p>{moment.content}</p>
                      <button
                        type="button"
                        aria-label="移除收藏"
                        onClick={() => toggleWarm(moment)}
                      >
                        移除
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      <form className="chat-form chat-form--immersive" onSubmit={handleSend}>
        <ChatModeSwitch value={chatMode} onChange={setChatMode} disabled={waiting} />
        <div className="chat-tools">
          <button
            type="button"
            className="voice-entry"
            aria-label="语音陪伴"
            onClick={() => onVoiceEnter?.()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6.6 3.5 9.3 8.8 7.4 10.7a12 12 0 0 0 5.9 5.9l1.9-1.9 5.3 2.7-1 3.2c-.2.7-.9 1.2-1.7 1.2A16.8 16.8 0 0 1 3.6 6.2c0-.8.5-1.5 1.2-1.7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            <span>语音陪伴</span>
          </button>
          <BreathingCard />
          <div className="sticker-send">
            <button
              type="button"
              className="sticker-send-toggle"
              aria-label="发个小表情"
              aria-expanded={stickerPanelOpen}
              onClick={() => setStickerPanelOpen((open) => !open)}
            >
              发个小表情
            </button>
            {stickerPanelOpen && (
              <div className="sticker-send-panel" role="group" aria-label="小表情面板">
                {QUICK_STICKERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="sticker-choice"
                    aria-label={`发送表情：${item.label}`}
                    disabled={waiting}
                    onClick={() => sendQuickSticker(item)}
                  >
                    <span className="sticker-choice__emoji" aria-hidden="true">{item.emoji}</span>
                    <span className="sticker-choice__label">{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <label htmlFor="chat-input" className="sr-only">写下想说的话</label>
        <div className="chat-controls">
          <input
            id="chat-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="此刻你在想什么？"
            autoComplete="off"
          />
          <button type="submit" className="primary-btn" disabled={waiting || !input.trim()}>
            发送
          </button>
        </div>
      </form>
    </div>
  )
}
