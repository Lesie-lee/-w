import { useState, type FormEvent } from 'react'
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

function Seedling() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" className="recent-seedling">
      <path d="M16 28 V17" stroke="#8bbf87" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 19 C8 19 5 14 6 9 C12 9 16 13 16 19 Z" fill="#a9d1a4" />
      <path d="M16 21 C24 21 27 16 26 11 C20 11 16 15 16 21 Z" fill="#8bbf87" />
    </svg>
  )
}

export function MoodView({ entries, onSave, onNavigate }: MoodViewProps) {
  const [content, setContent] = useState('')
  const [sticker, setSticker] = useState<StickerKey | null>(null)
  const [feedback, setFeedback] = useState<SaveResult | null>(null)
  const [supportOpen, setSupportOpen] = useState(false)
  const [supportLine, setSupportLine] = useState('')
  const today = todayKey()
  const weekday = WEEKDAYS[new Date().getDay()]
  const todayEntries = entries
    .filter((entry) => entry.date === today)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const recentDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    const key = localDateKey(date)
    const dayEntries = entries
      .filter((entry) => entry.date === key)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return {
      key,
      monthDay: `${date.getMonth() + 1}/${date.getDate()}`,
      weekday: WEEKDAYS[date.getDay()],
      hasEntry: dayEntries.length > 0,
      sticker: dayEntries[0]?.sticker ?? null,
    }
  })

  const submitMood = () => {
    const result = onSave(content, sticker ?? undefined)
    if (!result.ok) {
      setFeedback(result)
      return
    }
    setFeedback(null)
    setContent('')
    setSticker(null)
    // 偏负向情绪：完成记录后在本页平滑弹出情绪疏导卡片（不跳转）。
    // 正向情绪保持原有反馈：直接进入历史页。
    if (isNegativeMood(sticker ?? undefined)) {
      setSupportLine(supportLineText(sticker ?? undefined))
      setSupportOpen(true)
      return
    }
    setSupportOpen(false)
    onNavigate('history')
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
          <h1 className="home-heading">今天，也要<br />好好照顾自己。</h1>
          <p className="home-date">{formatDateLabel(today)} · {weekday}</p>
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
          <h2 id="pick-title"><span className="head-icon">❤</span> 今天的心情怎么样？</h2>
          <p>选一个最接近你现在感受的表情吧</p>
        </div>
        <div className="mood-pick-grid" role="group" aria-label="今日心情选择">
          {HOME_MOODS.map((item) => {
            const active = sticker === item.key
            return (
              <button
                key={item.key}
                type="button"
                className={active ? 'pick-option is-selected' : 'pick-option'}
                aria-label={item.aria}
                aria-pressed={active}
                onClick={() => setSticker(active ? null : (item.key as StickerKey))}
              >
                <span className="pick-face"><YellowFace kind={item.face} /></span>
                <span className="pick-label">{item.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="home-card mood-write" aria-labelledby="write-title">
        <div className="home-card-head">
          <h2 id="write-title"><span className="head-icon">✏</span> 写下今天的心情</h2>
          <p>有什么事情让你产生了这样的感受？</p>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="mood-content" className="sr-only">今天的心情</label>
          <textarea
            id="mood-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="今天发生了什么？此刻有什么想法？…"
            rows={3}
            maxLength={MAX_CONTENT_LENGTH}
          />
          <div className="mood-write-foot">
            <span className="count">{content.trim().length} / {MAX_CONTENT_LENGTH}</span>
            <span className="write-note">记录只属于你的今天 ♡</span>
          </div>
        </form>
      </section>

      <section className="home-buddy-card" aria-label="小W陪伴">
        <div className="home-buddy-illustration" aria-hidden="true">
          <XiaoWAvatar mood="happy" size={104} className="home-buddy--hug" />
          <span className="hug-heart">♥</span>
        </div>
        <div className="home-buddy-copy">
          <p>不管今天怎么样，<br />你都值得被好好对待。</p>
          <small>小W一直愿意听你说说 ♡</small>
        </div>
        <button type="button" className="home-save-btn" aria-label="保存今天的心情" onClick={submitMood}>
          保存今日心情
        </button>
      </section>
      {feedback && (
        <p className={feedback.ok ? 'feedback ok' : 'feedback error'} role="status">
          {feedback.message}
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

      <WorryShredder />

      <section className="home-card recent-card" aria-labelledby="recent-title">
        <div className="home-card-head home-card-head--row">
          <h2 id="recent-title"><span className="head-icon">📊</span> 回顾最近的心情</h2>
          <a href="#/history" className="recent-more">最近7天 ›</a>
        </div>
        <div className="recent-grid">
          {recentDays.map((day) => {
            const isToday = day.key === today
            const face = HOME_MOODS.find((item) => item.key === day.sticker)
            return (
              <div className="recent-day" key={day.key}>
                <span className="recent-face">
                  {face
                    ? <YellowFace kind={face.face} size={30} />
                    : day.hasEntry
                      ? <YellowFace kind="calm" size={30} />
                      : isToday ? <Seedling /> : <span className="recent-empty">·</span>}
                </span>
                <span className="recent-date">{day.monthDay}</span>
                <span className="recent-weekday">{day.weekday}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className="today-list" aria-label="今天的小收集">
        <h3>今天的小收集 · {todayEntries.length}</h3>
        {todayEntries.length === 0 ? (
          <p className="empty">今天还没有记录。挑一个喜欢的表情，写下第一句话就好。</p>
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
                        <span key={label}>{label}</span>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
