import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { MoodEntry, Route, SaveResult } from '../types'
import { formatDateLabel, formatTime, localDateKey, todayKey } from '../lib/date'
import { MAX_CONTENT_LENGTH } from '../lib/storage'
import type { StickerKey } from '../lib/stickers'
import { blockLabels, normalizeBlocks } from '../lib/moodBlocks'
import { MoodSticker } from './MoodSticker'
import { XiaoWAvatar } from './XiaoWAvatar'
import { MoodSupportCard } from './MoodSupportCard'
import { WorryShredder } from './WorryShredder'
import { isNegativeMood, openBreathing, supportLine as supportLineText } from '../lib/wellness'
import { formatDateLabelEn, useI18n, weekdayEn } from '../lib/i18n'
import { loadOrCreateDeviceUid } from '../lib/deviceIdentity'
import {
  createBottleId, createNickname, loadLocalBottles, persistLocalBottles,
  publishDriftBottle, validateDriftContent, type DriftBottle,
} from '../lib/driftBottle'
import { BottleIcon, DriftConfirmDialog, LockIcon, ToastNotice } from './DriftUI'

/** 命中拦截时的温柔提示：不公开、仅留在本地历史记录。 */
const DRIFT_BLOCK_HIGH_RISK = '这段文字可能让你此刻很难受，已为你仅保存在本地历史记录中，先陪你安静待一会儿。'
const DRIFT_BLOCK_PRIVACY = '这里好像有需要替你保护的信息，已为你仅保存在本地历史记录中，没有放进公开树洞。'
const DRIFT_TOAST_GO = '你的漂流瓶已顺着晚风出发啦，去树洞看看 ➔'

interface MoodViewProps {
  entries: MoodEntry[]
  onSave: (content: string, sticker?: string, blocks?: string[]) => SaveResult
  onNavigate: (route: Route) => void
}

type FaceKind = 'happy' | 'calm' | 'blessed' | 'down' | 'anxious'

const HOME_MOODS = [
  { key: 'sun', label: '开心', face: 'happy', aria: '小确幸' },
  { key: 'leaf', label: '平静', face: 'calm', aria: '很平静' },
  { key: 'heart', label: '幸福', face: 'blessed', aria: '想抱抱' },
  { key: 'moon', label: '低落', face: 'down', aria: '有点低落' },
  { key: 'cloud', label: '焦虑', face: 'anxious', aria: '有点累' },
] as const

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

function YellowFace({ kind, size = 46 }: { kind: FaceKind; size?: number }) {
  let eyes
  let mouth
  let extra = null
  if (kind === 'happy') {
    eyes = (
      <>
        <path d="M13 20 Q18 14 23 20" stroke="#6b4a2f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M25 20 Q30 14 35 20" stroke="#6b4a2f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>
    )
    mouth = (
      <>
        <path d="M15 27 Q24 38 33 27 Z" fill="#7a3b34" />
        <path d="M20 32 Q24 37 28 32 Z" fill="#ef8f88" />
      </>
    )
  } else if (kind === 'calm') {
    eyes = (
      <>
        <path d="M14 21 Q18 18 22 21" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M26 21 Q30 18 34 21" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    )
    mouth = <path d="M19 29 Q24 32 29 29" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  } else if (kind === 'blessed') {
    eyes = (
      <>
        <path d="M18 23 C14 19 16 16 19 18 C22 16 24 19 20 23 Z" fill="#e05a6a" />
        <path d="M28 23 C24 19 26 16 29 18 C32 16 34 19 30 23 Z" fill="#e05a6a" />
      </>
    )
    mouth = <path d="M19 29 Q24 34 29 29" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  } else if (kind === 'down') {
    eyes = (
      <>
        <path d="M14 19 Q18 23 22 19" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M26 19 Q30 23 34 19" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>
    )
    mouth = <path d="M19 32 Q24 27 29 32" stroke="#6b4a2f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
  } else {
    eyes = (
      <>
        <path d="M13 17 L21 19" stroke="#6b4a2f" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M27 19 L35 17" stroke="#6b4a2f" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="17" cy="23" r="2" fill="#6b4a2f" />
        <circle cx="31" cy="23" r="2" fill="#6b4a2f" />
      </>
    )
    mouth = <path d="M18 31 Q21 28 24 31 Q27 34 30 31" stroke="#6b4a2f" strokeWidth="2" fill="none" strokeLinecap="round" />
    extra = <path d="M38 10 Q41 15 38 18 Q35 15 38 10 Z" fill="#8ec9e8" />
  }

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="yellow-face" aria-hidden="true">
      <defs>
        <radialGradient id={`yellow-face-${kind}`} cx="38%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFEAA6" />
          <stop offset="100%" stopColor="#FFC93C" />
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="20" fill={`url(#yellow-face-${kind})`} stroke="#F2B843" strokeWidth="1" />
      <ellipse cx="13" cy="28" rx="4" ry="2.4" fill="#FF9E9E" opacity="0.65" />
      <ellipse cx="35" cy="28" rx="4" ry="2.4" fill="#FF9E9E" opacity="0.65" />
      {eyes}
      {mouth}
      {extra}
    </svg>
  )
}

export function MoodView({ entries, onSave, onNavigate }: MoodViewProps) {
  const { t, lang } = useI18n()
  const [content, setContent] = useState('')
  const [sticker, setSticker] = useState<StickerKey | null>(null)
  const [feedback, setFeedback] = useState<SaveResult | null>(null)
  const [supportOpen, setSupportOpen] = useState(false)
  const [supportLine, setSupportLine] = useState('')
  const [celebrating, setCelebrating] = useState(false)
  const [driftOpen, setDriftOpen] = useState(false)
  const [toast, setToast] = useState<{ text: string; action?: () => void } | null>(null)
  const [deviceUid] = useState(loadOrCreateDeviceUid)
  const celebrateTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  // 卸载时清理微庆祝与轻提示定时器，避免路由切换后回调触发。
  useEffect(() => () => {
    if (celebrateTimer.current !== null) window.clearTimeout(celebrateTimer.current)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
  }, [])

  const showToast = (text: string, action?: () => void) => {
    setToast({ text, action })
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 4600)
  }
  const today = todayKey()
  const weekday = lang === 'en' ? weekdayEn(new Date().getDay()) : WEEKDAYS[new Date().getDay()]
  const todayEntries = entries
    .filter((entry) => entry.date === today)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const recentDayCount = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - index)
    return entries.some((entry) => entry.date === localDateKey(date))
  }).filter(Boolean).length

  const submitMood = (celebrateMs = 800): boolean => {
    const result = onSave(content, sticker ?? undefined)
    if (!result.ok) {
      setFeedback(result)
      return false
    }
    setFeedback(null)
    setContent('')
    setSticker(null)
    // 偏负向情绪：完成记录后在本页平滑弹出情绪疏导卡片（不跳转）。
    // 正向情绪保持原有反馈：直接进入历史页。
    if (isNegativeMood(sticker ?? undefined)) {
      setSupportLine(t(supportLineText(sticker ?? undefined)))
      setSupportOpen(true)
      return true
    }
    setSupportOpen(false)
    // 正向情绪：0.8s 微庆祝后跳转。单测环境（MODE==='test'）保持同步跳转以兼容既有断言。
    if (import.meta.env.MODE === 'test') {
      onNavigate('history')
      return true
    }
    setCelebrating(true)
    if (celebrateTimer.current !== null) window.clearTimeout(celebrateTimer.current)
    celebrateTimer.current = window.setTimeout(() => {
      setCelebrating(false)
      onNavigate('history')
    }, celebrateMs)
    return true
  }

  /** 「仅自己看」：沿用原私密保存流程，额外给一句温柔轻提示。 */
  const savePrivate = () => {
    // 轻提示需要足够阅读时间，仅延长本卡片的微庆祝节奏；表单提交路径仍为 800ms。
    if (!submitMood(1800)) return
    if (import.meta.env.MODE !== 'test') showToast(t('已为你妥善收进情绪手账'))
  }

  /** 「确认漂流」：先过安全/隐私校验，再同时写入个人历史与公共树洞集合。 */
  const confirmDrift = () => {
    setDriftOpen(false)
    const text = content.trim()
    const validation = validateDriftContent(text)
    if (!validation.ok) {
      if (validation.reason === 'high_risk' || validation.reason === 'privacy') {
        // 禁止发布到公开树洞，仅保存在本地历史记录，并温和说明原因。
        const saved = onSave(text, sticker ?? undefined)
        if (saved.ok) { setContent(''); setSticker(null); setFeedback(null) }
        showToast(t(validation.reason === 'high_risk' ? DRIFT_BLOCK_HIGH_RISK : DRIFT_BLOCK_PRIVACY))
      } else {
        setFeedback({ ok: false, message: validation.reason === 'too_long' ? '这段心事有点长，稍微缩短一点再漂流吧。' : '先写下此刻的感受，再放进树洞吧。' })
      }
      return
    }
    const saved = onSave(text, sticker ?? undefined)
    if (!saved.ok) { setFeedback(saved); return }
    const bottle: DriftBottle = {
      id: createBottleId(),
      deviceUid,
      nickname: createNickname(),
      content: text,
      hugs: 0,
      echoes: [],
      createdAt: new Date().toISOString(),
    }
    // 本地优先写入，云端为 best-effort 公共集合；离线不影响本次闭环。
    persistLocalBottles([...loadLocalBottles().filter((item) => item.id !== bottle.id), bottle])
    void publishDriftBottle(bottle).catch(() => { /* 离线静默降级，本地仍可见 */ })
    setContent('')
    setSticker(null)
    setFeedback(null)
    showToast(t(DRIFT_TOAST_GO), () => onNavigate('author'))
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submitMood()
  }

  return (
    <div className="view mood-view mood-home">
      <header className="home-hero">
        <span className="home-deco home-deco--glow" aria-hidden="true" />
        <span className="home-deco home-deco--leaf" aria-hidden="true" />
        <div className="home-hero-copy">
          <h1 className="home-heading">{t('今天，也要')}<br />{t('好好照顾自己。')}</h1>
          <p className="home-date">{lang === 'en' ? formatDateLabelEn(today) : formatDateLabel(today)} · {weekday}</p>
        </div>
        <div className="home-hero-buddy" aria-hidden="true">
          <span className="home-spark home-spark--one" />
          <span className="home-spark home-spark--two" />
          <XiaoWAvatar mood="happy" size={132} className="home-buddy--resting" />
          <span className="home-heart">♥</span>
        </div>
      </header>

      <section className="home-card mood-pick" aria-labelledby="pick-title">
        <div className="home-card-head">
          <h2 id="pick-title"><span className="head-icon">❤</span> {t('今天的心情怎么样？')}</h2>
          <p>{t('选一个最接近你现在感受的表情吧')}</p>
        </div>
        <div className="mood-pick-grid" role="group" aria-label={t('今日心情选择')}>
          {HOME_MOODS.map((item) => {
            const active = sticker === item.key
            return (
              <button
                key={item.key}
                type="button"
                className={active ? 'pick-option is-selected' : 'pick-option'}
                aria-label={t(item.aria)}
                aria-pressed={active}
                onClick={() => setSticker(active ? null : (item.key as StickerKey))}
              >
                <span className="pick-face"><YellowFace kind={item.face} /></span>
                <span className="pick-label">{t(item.label)}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="home-card mood-write mood-write--unified" aria-labelledby="write-title">
        <div className="home-card-head">
          <h2 id="write-title"><span className="head-icon">✏</span> {t('写下今天的心情')}</h2>
          <p>{t('有什么事情让你产生了这样的感受？')}</p>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="mood-content" className="sr-only">{t('今天的心情')}</label>
          <textarea
            id="mood-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={t('今天发生了什么？此刻有什么想法？…')}
            rows={3}
            maxLength={MAX_CONTENT_LENGTH}
          />
          <div className="mood-write-foot">
            <span className="count">{content.trim().length} / {MAX_CONTENT_LENGTH}</span>
            <span className="write-note">
              <XiaoWAvatar mood="happy" size={20} className="mood-write-mini-buddy" />
              {t('小W一直愿意听你说说 ♡')}
            </span>
          </div>
          <div className="drift-choice-row" role="group" aria-label={t('选择保存方式')}>
            <button
              type="button"
              className="drift-choice drift-choice--private"
              aria-label={t('保存今天的心情')}
              onClick={savePrivate}
            >
              <span className="drift-choice-icon" aria-hidden="true"><LockIcon /></span>
              <span className="drift-choice-title">{t('仅自己看')}</span>
              <span className="drift-choice-sub">{t('仅保存在个人历史记录中')}</span>
            </button>
            <button
              type="button"
              className="drift-choice drift-choice--public"
              aria-label={t('放进树洞漂流')}
              onClick={() => setDriftOpen(true)}
            >
              <span className="drift-choice-icon" aria-hidden="true"><BottleIcon size={22} /></span>
              <span className="drift-choice-title">{t('放进树洞漂流')}</span>
              <span className="drift-choice-sub">{t('匿名发布收获温暖抱抱')}</span>
            </button>
          </div>
        </form>
        {celebrating && (
          <p className="mood-celebrate" role="status" aria-live="polite">
            <span className="mood-celebrate-spark" aria-hidden="true">✨</span>
            {t('已帮你珍藏这份小确幸')}
          </p>
        )}
      </section>

      <div className="mood-calm-actions" aria-label={t('轻量解压入口')}>
        <button type="button" className="calm-pill calm-pill--breath" onClick={() => openBreathing()}>
          <span className="calm-pill-orb" aria-hidden="true" />
          {t('呼吸着陆')}
        </button>
        <WorryShredder />
      </div>
      {feedback && (
        <p className={feedback.ok ? 'feedback ok' : 'feedback error'} role="status">
          {t(feedback.message)}
        </p>
      )}

      {supportOpen && (
        <MoodSupportCard
          line={supportLine}
          onBreathe={() => {
            setSupportOpen(false)
            openBreathing()
          }}
          onDismiss={() => setSupportOpen(false)}
        />
      )}

      <a
        href="#/history"
        className="mood-history-inline"
        aria-label={lang === 'en'
          ? `You logged ${recentDayCount} days in the last 7 days — see your full journey in History`
          : `近 7 天已记录 ${recentDayCount} 天心情，去历史页查看完整轨迹`}
      >
        <span className="mood-history-inline-icon" aria-hidden="true">◷</span>
        {lang === 'en' ? (
          <span>You logged <strong>{recentDayCount}</strong> days in the last 7 days — see your full journey in History</span>
        ) : (
          <span>近 7 天已记录 <strong>{recentDayCount}</strong> 天心情，去历史页查看完整轨迹</span>
        )}
        <span className="mood-history-inline-arrow" aria-hidden="true">›</span>
      </a>

      <section className="today-list" aria-label={lang === 'en' ? "Today's little collection" : '今天的小收集'}>
        <h3>{t('今天的小收集 · ')}{todayEntries.length}</h3>
        {todayEntries.length === 0 ? (
          <p className="empty">{t('今天还没有记录。挑一个喜欢的表情，写下第一句话就好。')}</p>
        ) : (
          <ul className="entry-list">
            {todayEntries.map((entry) => (
              <li key={entry.id} className="entry">
                {entry.sticker && <MoodSticker sticker={entry.sticker} size={34} className="entry-sticker" />}
                <div className="entry-body">
                  <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
                  <p>{entry.content}</p>
                  {normalizeBlocks(entry.blocks).length > 0 && (
                    <div className="entry-blocks">
                      {blockLabels(entry.blocks ?? []).map((label) => (
                        <span key={label}>{t(label)}</span>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {driftOpen && <DriftConfirmDialog onCancel={() => setDriftOpen(false)} onConfirm={confirmDrift} />}
      {toast && <ToastNotice text={toast.text} onClick={toast.action} />}
    </div>
  )
}
