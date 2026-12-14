import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { ChatMessage, MoodEntry, SaveResult } from '../types'
import { loadEntries } from '../lib/storage'
import { todayKey } from '../lib/date'
import { isNegativeMood } from '../lib/wellness'
import { fetchProviderHealth, getProviderName, sendChat, type ProviderHealth } from '../lib/aiProvider'
import { createMockReply } from '../lib/mockProvider'
import { parseChatStickers } from '../lib/chatStickers'
import { classifyBuddyAction, type BuddyAction } from '../lib/buddyActions'
import { loadWarmMoments, toggleWarmMoment, type WarmMoment } from '../lib/warmMoments'
import { CompanionBuddy } from './CompanionBuddy'
import { ChatSticker } from './ChatSticker'
import { BreathingCard } from './BreathingCard'
import { XiaoWAvatar } from './XiaoWAvatar'
import { VoiceCallView } from './VoiceCallView'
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
import {
  greetingFromMoodEn,
  greetingWithMemoryEn,
  timeGreetingEn,
  useI18n,
} from '../lib/i18n'

const WELCOME: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content: '嗨，今天过得怎么样？',
  createdAt: new Date(0).toISOString(),
}

/* 输入框上方单行轻量胶囊栏：所有快捷倾诉意图统一收敛于此。
   mode 类只切换对话模式（沿用 sendText 的 chatMode），text 类只填入输入框，
   不触碰大模型对话逻辑 / 心情上下文记忆 / 安全熔断 / 45 秒轮询。 */
const QUICK_INTENTS = [
  { label: '聊聊刚才记下的心情', kind: 'text', text: '想和你说说刚才记下的心情' },
  { label: '只想被抱抱', kind: 'mode', mode: 'hug' },
  { label: '帮我理理头绪', kind: 'mode', mode: 'sort' },
  { label: '有点累', kind: 'text', text: '今天有点累，想跟你说说……' },
  { label: '小确幸', kind: 'text', text: '想分享一个小确幸：' },
] as const

/* ── AI-Native 上下文闭环（纯前端：localStorage + 本地规则，零 API/轮询改动） ── */
const STICKER_LABEL: Record<string, string> = {
  sun: '开心', leaf: '平静', heart: '幸福', star: '有期待', moon: '有点低落', cloud: '有点焦虑',
}

/** 取最近一条心情（跨天也可，按 createdAt 倒序）；无记录返回 null。 */
function recentMoodEntry(entries: MoodEntry[]): MoodEntry | null {
  if (!entries.length) return null
  return [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
}

/**
 * 带记忆温度的个性化开场白：读取最近心情标签 + 简短上下文。
 * 今日已记录才启用；否则返回 null，由调用方沿用原有欢迎语。
 */
function greetingFromMood(entry: MoodEntry | null): string | null {
  if (!entry || entry.date !== todayKey()) return null
  const label = (entry.sticker && STICKER_LABEL[entry.sticker]) || '此刻的感受'
  const clean = entry.content.trim().replace(/\s+/g, ' ')
  const chars = Array.from(clean)
  const quote = chars.length > 18 ? `${chars.slice(0, 18).join('')}…` : clean
  const context = quote ? `你写的是「${label}」——「${quote}」。` : `你今天记录了「${label}」。`
  return isNegativeMood(entry.sticker, entry.blocks)
    ? `${context}若愿意，和我说说就好，小W一直在这里陪着你。`
    : `${context}这份心情真好，要不要多说一点，让我也替你高兴一会儿？`
}

/**
 * 断网/超时兜底：复用本地模拟回复生成器，补一句不打断陪伴的温柔说明。
 * 纯本地生成，不触发任何网络请求，也不修改 API 请求体。
 */
function localCareReply(text: string): string {
  const base = createMockReply(text)
  return `${base} 这会儿网络有点小状况，小W 先把这句话放在这里陪你。`
}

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

/**
 * 真实时段节律氛围提示：返回中文原文作为 t() 的 key，
 * 英文态由 i18n 字典映射，纯前端按本地时间计算，零网络请求。
 */
function timeAmbienceKey(): string {
  const hour = new Date().getHours()
  if (hour < 5) return '夜还很长，我陪你安静待会儿'
  if (hour < 9) return '清晨好，新的一天慢慢来'
  if (hour < 12) return '上午好，愿你此刻安稳'
  if (hour < 14) return '中午好，记得给自己喘口气'
  if (hour < 18) return '午后好，辛苦了，歇一歇'
  if (hour < 22) return '晚上好，今天想聊点什么？'
  return '夜深了，把今天轻轻放下来'
}

type Mode = 'checking' | 'mock' | 'ready' | 'unavailable'

interface CompanionViewProps {
  initialText?: string | null
  onInitialTextConsumed?: () => void
  voiceActive?: boolean
  onVoiceEnter?: () => void
  onVoiceExit?: () => void
  /** 本地心情记录，用于跨页上下文感知（纯前端读取，不触发任何后端调用） */
  entries?: MoodEntry[]
  /** 复用 App 现有保存通道，把 AI 回复沉淀进本地「今日收集」 */
  onSaveMood?: (content: string, sticker?: string, blocks?: string[]) => SaveResult
}

function localId(): string {
  return `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function CompanionView({ initialText, onInitialTextConsumed, voiceActive, onVoiceEnter, onVoiceExit, entries, onSaveMood }: CompanionViewProps) {
  const { t, lang } = useI18n()
  const moodEntries = entries ?? loadEntries()
  const moodEntry = recentMoodEntry(moodEntries)
  // 跨模块情绪情境：仅当今天已记录心情时才显示带入话题胶囊（纯本地判断）。
  const hasTodayMood = moodEntries.some((entry) => entry.date === todayKey())
  const [messages, setMessages] = useState<ChatMessage[]>([
    { ...WELCOME, content: greetingFromMood(moodEntry) ?? greetingWithMemory(loadCapsule()) ?? timeGreeting() },
  ])
  const [input, setInput] = useState('')
  const [moodSavedIds, setMoodSavedIds] = useState<Set<string>>(() => new Set())
  const [moodSavedHint, setMoodSavedHint] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [waitLong, setWaitLong] = useState(false)
  const [fallbackText, setFallbackText] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(() => (getProviderName() === 'http' ? 'checking' : 'mock'))
  const [, setHealth] = useState<ProviderHealth | null>(null)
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
  const inputRef = useRef<HTMLInputElement>(null)
  const moodHintTimer = useRef<number | null>(null)
  const waitPhaseTimer = useRef<number | null>(null)
  const requestTimeoutTimer = useRef<number | null>(null)
  const timedOutRef = useRef(false)

  const clearWaitTimers = () => {
    if (waitPhaseTimer.current !== null) window.clearTimeout(waitPhaseTimer.current)
    if (requestTimeoutTimer.current !== null) window.clearTimeout(requestTimeoutTimer.current)
    waitPhaseTimer.current = null
    requestTimeoutTimer.current = null
    timedOutRef.current = false
  }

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
      clearWaitTimers()
      for (const timer of [empathyTimer, actionTimer, hugTimer, stickerReplyTimer, moodHintTimer]) {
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
    setWaitLong(false)
    setFallbackText(null)
    setEmpathyActive(false)
    clearWaitTimers()
    waitPhaseTimer.current = window.setTimeout(() => setWaitLong(true), 1500)

    if (!restHintShown.current &&
        shouldHintAfterTurns([...messages, userMessage].filter((m) => m.role === 'user').length)) {
      restHintShown.current = true
      setRestHintOpen(true)
    }

    if (mode === 'mock' || mode === 'unavailable') {
      const reply = lang === 'en'
        ? 'Thank you for sharing. I am here with you — tell me more whenever you are ready.'
        : createMockReply(text)
      const replyMessage: ChatMessage = {
        id: localId(),
        role: 'assistant',
        content: reply,
        createdAt: new Date().toISOString(),
        source: 'mock',
      }
      setMessages((prev) => [...prev, replyMessage])
      clearWaitTimers()
      setWaiting(false)
      showEmpathy()
      reactToReply(reply, text)
      rememberIfDue([...messages, userMessage, replyMessage])
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    timedOutRef.current = false
    // 前端主动超时：超时后走本地治愈兜底，不修改任何后端/API 请求体。
    requestTimeoutTimer.current = window.setTimeout(() => {
      timedOutRef.current = true
      controller.abort()
    }, 30000)
    try {
      const result = await sendChat([...messages, userMessage], controller.signal, chatMode, lang)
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
      // 主动取消（如切页）保持静默；超时与网络异常走温柔兜底，不展示技术报错。
      if (reason instanceof DOMException && reason.name === 'AbortError' && !timedOutRef.current) return
      const reply = lang === 'en'
        ? t('这会儿网络有点小状况，小W 先把这句话放在这里陪你。')
        : localCareReply(text)
      const replyMessage: ChatMessage = {
        id: localId(),
        role: 'assistant',
        content: reply,
        createdAt: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, replyMessage])
      setFallbackText(text)
      showEmpathy()
      reactToReply(reply, text)
      rememberIfDue([...messages, userMessage, replyMessage])
    } finally {
      clearWaitTimers()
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
          content: lang === 'en' ? t(sticker.reply) : sticker.reply,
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

  const flashMoodHint = (id: string) => {
    setMoodSavedHint(id)
    if (moodHintTimer.current !== null) window.clearTimeout(moodHintTimer.current)
    moodHintTimer.current = window.setTimeout(() => setMoodSavedHint(null), 2200)
  }

  /** AI 回复一键沉淀为本地「今日收集摘录」：复用 App 保存通道，按内容去重，失败静默不影响陪伴。 */
  const saveReplyToMood = (message: ChatMessage) => {
    if (moodSavedIds.has(message.id)) {
      flashMoodHint(message.id)
      return
    }
    const plain = parseChatStickers(message.content).text.replace(/\s+/g, ' ').trim()
    if (!plain) return
    const chars = Array.from(plain)
    const excerpt = chars.length > 60 ? `${chars.slice(0, 60).join('')}…` : plain
    const content = `小W陪伴摘录：${excerpt}`
    const duplicated = loadEntries().some((entry) => entry.content === content)
    if (!duplicated) {
      const result = onSaveMood?.(content)
      if (!result?.ok) return
    }
    setMoodSavedIds((prev) => new Set(prev).add(message.id))
    flashMoodHint(message.id)
  }

  const hugAgain = (id: string) => {
    triggerBuddyAction('hug')
    setHugHintFor(id)
    if (hugTimer.current !== null) window.clearTimeout(hugTimer.current)
    hugTimer.current = window.setTimeout(() => setHugHintFor(null), 2600)
  }

  const notice = {
    checking: {
      title: '小W 正在靠近',
      text: '稍等一下，我们慢慢开始。小W 不是心理医生，不能替代专业心理治疗。',
    },
    mock: {
      title: '小W 在这里',
      text: '慢慢说，我在听。小W 不是心理医生，不能替代专业心理治疗。',
    },
    ready: {
      title: '小W 在这里',
      text: '想说什么都可以慢慢讲。小W 不是心理医生，不能替代专业心理治疗。',
    },
    unavailable: {
      title: '小W 在这里',
      text: '服务稍微歇一会儿，陪伴还在。小W 不是心理医生，不能替代专业心理治疗。',
    },
  }[mode]

  // 多条对话后平滑折叠顶部欢迎区（仅 UI 状态，不触碰消息 / 轮询 / 记忆逻辑）。
  const welcomeCollapsed = messages.length > 2

  if (voiceActive) {
    return <VoiceCallView onBack={() => onVoiceExit?.()} />
  }

  return (
    <div className={`view companion-view companion-chat${welcomeCollapsed ? ' is-conversation-open' : ''}`}>
      <div className="buddy-strip" aria-label={t('小W 陪伴状态')}>
        <CompanionBuddy state={buddyState} action={buddyAction} />
      </div>

      {/* 真实时段节律氛围：柔和一行提示，不抢占对话主视觉，中英随语言切换 */}
      <p className="time-ambience" aria-live="off">
        <span className="time-ambience__glyph" aria-hidden="true">✦</span>
        {t(timeAmbienceKey())}
      </p>

      <section className="chat chat-immersive" aria-label={t('对话记录')}>
        {/* 紧急安全守护卡：命中高危词后常驻对话区顶部，不阻断发送 */}
        <SafetyCareCard open={safetyCardOpen} onClose={() => setSafetyCardOpen(false)} />
        {/* 收藏入口收拢至聊天流顶部：仅在确有收藏时以克制胶囊呈现，
            无收藏不再渲染占位的「收藏的温暖瞬间 · 0」独立卡片。 */}
        {warmMoments.length > 0 && (
          <div className="warm-panel warm-panel--compact">
            <button
              type="button"
              className="warm-panel-toggle"
              aria-expanded={showWarm}
              onClick={() => setShowWarm((open) => !open)}
            >
              {t('收藏的温暖瞬间 · ')}{warmMoments.length}
            </button>
            {showWarm && (
              <div className="warm-panel-body">
                <ul>
                  {warmMoments.map((moment) => (
                    <li key={moment.id}>
                      <p>{moment.content}</p>
                      <button
                        type="button"
                        aria-label={t('移除收藏')}
                        onClick={() => toggleWarm(moment)}
                      >
                        {t('移除')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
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
                    <XiaoWAvatar mood={avatarMood} size={38} />
                  </span>
                )}
                <div className="message-body">
                  <span className="message-role">{t(message.role === 'user' ? '我' : '小W')}</span>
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
                          onClick={() => setInput(t('今天有点累，想跟你说说……'))}
                        >
                          {lang === 'en'
                            ? (greetingFromMoodEn(moodEntry) ?? greetingWithMemoryEn(memoryCapsule) ?? timeGreetingEn())
                            : parsed.text}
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
                  {/* 顶部声明改为首条欢迎消息下方克制的浅灰小字（原独立横幅已移除） */}
                  {message.id === 'welcome' && (
                    <p className="chat-disclaimer">{t(notice.text)}</p>
                  )}
                  {message.id === 'welcome' && memoryCapsule && (
                    <div className="memory-capsule-note">
                      <span>{t('小W 记得你上次的心事')}</span>
                      <button
                        type="button"
                        className="memory-clear-btn"
                        onClick={() => {
                          clearCapsule()
                          setMemoryCapsule(null)
                        }}
                      >
                        {t('清除记忆')}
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
                              aria-label={t('再抱一次')}
                              onClick={() => hugAgain(message.id)}
                            >
                              {t('再抱一次')}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {hugHintFor === message.id && <span className="hug-hint">{t('小W 又抱紧了一点')}</span>}
                  {message.role === 'assistant' && message.id !== 'welcome' && (
                    <button
                      type="button"
                      className="warm-toggle"
                      aria-label={t(isWarm ? '取消收藏温暖瞬间' : '收藏温暖瞬间')}
                      aria-pressed={isWarm}
                      onClick={() => toggleWarm(message)}
                    >
                      {t(isWarm ? '已收藏' : '收藏')}
                    </button>
                  )}
                  {message.role === 'assistant' && message.id !== 'welcome' && (
                    <div className="mood-save-row">
                      <button
                        type="button"
                        className="mood-save-chip"
                        aria-label={t('收藏进今日心情')}
                        aria-pressed={moodSavedIds.has(message.id)}
                        onClick={() => saveReplyToMood(message)}
                      >
                        {t(moodSavedIds.has(message.id) ? '已收入 ♡' : '♡ 收藏进今日心情')}
                      </button>
                      {moodSavedHint === message.id && (
                        <span className="mood-save-hint" role="status">{t('已收入今日小收集 ♡')}</span>
                      )}
                    </div>
                  )}
                  {message.source === 'mock' && <span className="mock-badge">{t('模拟回复')}</span>}
                </div>
              </li>
            )
          })}
        </ul>
        {restHintOpen && (
          <div className="rest-hint" role="note">
            <span>{t('已经聊了好一会儿啦。若不是紧急的事，今晚先让自己好好睡一觉，明天我还在。')}</span>
            <button type="button" onClick={() => setRestHintOpen(false)}>{t('知道了')}</button>
          </div>
        )}
        {waiting && (
          <p className="typing" aria-live="polite">
            <span className="typing-orb" aria-hidden="true"><i /><i /><i /></span>
            <span className="typing-caption">{t(waitLong ? '小W正在为你整理温暖的回应…' : '小W正在认真倾听，慢慢把话组织好…')}</span>
          </p>
        )}
        {fallbackText && (
          <div className="chat-care-fallback" role="status">
            <span>{t('网络这会儿有点小状况，小W 先把话留在这里陪你。')}</span>
            <button
              type="button"
              className="chat-care-retry"
              onClick={() => {
                const retry = fallbackText
                setFallbackText(null)
                void sendText(retry)
              }}
            >
              {t('再试一次')}
            </button>
          </div>
        )}

      </section>

      <form className="chat-form chat-form--immersive" onSubmit={handleSend}>
        {/* 快捷倾诉意图统一收敛为输入框上方单行横向滚动的轻量胶囊栏 */}
        <div className="ai-prompt-chips" role="group" aria-label={t('快捷倾诉')}>
          {QUICK_INTENTS.map((intent) => {
            const active = intent.kind === 'mode' && chatMode === intent.mode
            const isContext = intent.label === '聊聊刚才记下的心情' && hasTodayMood
            return (
              <button
                key={intent.label}
                type="button"
                className={[
                  'ai-prompt-chip',
                  active ? 'is-active' : '',
                  isContext ? 'is-context' : '',
                ].filter(Boolean).join(' ')}
                aria-pressed={intent.kind === 'mode' ? active : undefined}
                disabled={waiting}
                onClick={() => {
                  if (intent.kind === 'mode') setChatMode(intent.mode)
                  else {
                    setInput(t(intent.text))
                    inputRef.current?.focus()
                  }
                }}
              >
                {t(intent.label)}
              </button>
            )
          })}
        </div>
        <div className="chat-tools">
          <button
            type="button"
            className="voice-entry"
            aria-label={t('语音陪伴')}
            onClick={() => onVoiceEnter?.()}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6.6 3.5 9.3 8.8 7.4 10.7a12 12 0 0 0 5.9 5.9l1.9-1.9 5.3 2.7-1 3.2c-.2.7-.9 1.2-1.7 1.2A16.8 16.8 0 0 1 3.6 6.2c0-.8.5-1.5 1.2-1.7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
            <span>{t('语音陪伴')}</span>
          </button>
          <BreathingCard />
          <div className="sticker-send">
            <button
              type="button"
              className="sticker-send-toggle"
              aria-label={t('发个小表情')}
              aria-expanded={stickerPanelOpen}
              onClick={() => setStickerPanelOpen((open) => !open)}
            >
              {t('发个小表情')}
            </button>
            {stickerPanelOpen && (
              <div className="sticker-send-panel" role="group" aria-label={t('小表情面板')}>
                {QUICK_STICKERS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="sticker-choice"
                    aria-label={`${t('发送表情：')}${t(item.label)}`}
                    disabled={waiting}
                    onClick={() => sendQuickSticker(item)}
                  >
                    <span className="sticker-choice__emoji" aria-hidden="true">{item.emoji}</span>
                    <span className="sticker-choice__label">{t(item.label)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <label htmlFor="chat-input" className="sr-only">{t('写下想说的话')}</label>
        <div className="chat-controls">
          <input
            id="chat-input"
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={t('此刻你在想什么？')}
            autoComplete="off"
          />
          <button type="submit" className="primary-btn" disabled={waiting || !input.trim()}>
            {t('发送')}
          </button>
        </div>
      </form>
    </div>
  )
}
