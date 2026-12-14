import { useEffect, useMemo, useRef, useState } from 'react'
import type { MoodEntry, Route } from '../types'
import { formatTime, groupByDate, localDateKey, todayKey } from '../lib/date'
import { blockLabels, representativeSticker } from '../lib/moodBlocks'
import { isStickerKey, type StickerKey } from '../lib/stickers'
import { XiaoWAvatar, type XiaoWMood } from './XiaoWAvatar'
import { HistoryLockPanel } from './HistoryLockPanel'
import { MoodReceipt } from './MoodReceipt'
import { isHistoryLockEnabled, moodPatternInsight, weeklyDigest } from '../lib/wellness'
import {
  groupLabelEn,
  moodPatternInsightEn,
  monthYearEn,
  shortWeekdayEn,
  useI18n,
} from '../lib/i18n'

interface HistoryViewProps {
  entries: MoodEntry[]
  onNavigate: (route: Route) => void
  /** 「聊聊这天」：携带该条日记上下文跳转至 AI 陪伴页继续倾诉（复用既有 initialText 通道）。 */
  onTalkAbout?: (text: string) => void
  notice?: string | null
  onNoticeConsumed?: () => void
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const FULL_WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const POSITIVE = new Set<StickerKey>(['sun', 'heart', 'star'])
const SCORE: Record<StickerKey, number> = { sun: 5, heart: 5, star: 4, leaf: 3, moon: 2, cloud: 2 }

interface StickerView {
  label: string
  emoji: string
  mood: XiaoWMood
  color: string
  dot: string
}

const STICKER_VIEW: Record<StickerKey, StickerView> = {
  sun: { label: '开心', emoji: '😊', mood: 'happy', color: '#FFE7B8', dot: '#FFC93C' },
  leaf: { label: '平静', emoji: '😌', mood: 'listening', color: '#DDEFD8', dot: '#8FD19E' },
  heart: { label: '幸福', emoji: '🥰', mood: 'happy', color: '#FFDCE4', dot: '#FF9BB3' },
  moon: { label: '有点低落', emoji: '😔', mood: 'empathy', color: '#E2DDF7', dot: '#A9A6E8' },
  cloud: { label: '有点焦虑', emoji: '😟', mood: 'empathy', color: '#DDEBF8', dot: '#9FC5E8' },
  star: { label: '有期待', emoji: '🤩', mood: 'thinking', color: '#FFE9B0', dot: '#FFD166' },
}
const FALLBACK_VIEW: StickerView = {
  label: '记一笔', emoji: '📝', mood: 'idle', color: '#EFEAFB', dot: '#B9AEE8',
}

/* 情绪调色盘：日历圆点按三大情绪族柔和着色（纯展示层，不改任何统计规则）。
   开心/期待→暖黄、幸福→暖粉，平静→浅绿，低落/疲惫/焦虑→雾蓝。 */
const PALETTE_DOT: Record<StickerKey, string> = {
  sun: '#F2C46B', star: '#F2C46B', heart: '#F0B9A6',
  leaf: '#8FD19E',
  moon: '#9FC5E8', cloud: '#9FC5E8',
}

function viewFor(entry: MoodEntry): StickerView {
  const key = isStickerKey(entry.sticker)
    ? entry.sticker
    : representativeSticker(entry.blocks ?? [])
  return key ? STICKER_VIEW[key] : FALLBACK_VIEW
}

/** 日历「情绪调色盘」圆点色：仅影响日期下方指示点，纯前端展示。 */
function paletteDotFor(entry: MoodEntry): string {
  const key = isStickerKey(entry.sticker)
    ? entry.sticker
    : representativeSticker(entry.blocks ?? [])
  return key ? (PALETTE_DOT[key] ?? FALLBACK_VIEW.dot) : FALLBACK_VIEW.dot
}

function groupLabel(key: string): string {
  const [year, month, day] = key.split('-').map(Number)
  if (!year || !month || !day) return key
  return `${month}月${day}日 ${FULL_WEEKDAYS[new Date(year, month - 1, day).getDay()]}`
}

function positiveStreak(entries: MoodEntry[]): number {
  if (entries.length === 0) return 0
  const lastByDate = new Map<string, MoodEntry>()
  for (const entry of entries) {
    const prev = lastByDate.get(entry.date)
    if (!prev || entry.createdAt > prev.createdAt) lastByDate.set(entry.date, entry)
  }
  const recorded = new Set(lastByDate.keys())
  const positive = new Set(
    Array.from(lastByDate.entries())
      .filter(([, entry]) => isStickerKey(entry.sticker) && POSITIVE.has(entry.sticker))
      .map(([date]) => date),
  )

  const cursor = new Date()
  if (!recorded.has(localDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
    if (!recorded.has(localDateKey(cursor))) return 0
  }
  let streak = 0
  while (recorded.has(localDateKey(cursor)) && positive.has(localDateKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function HistoryView({ entries, onNavigate, onTalkAbout, notice, onNoticeConsumed }: HistoryViewProps) {
  const { t, lang } = useI18n()
  const peekRef = useRef<HTMLDivElement>(null)
  const glabel = (key: string) => (lang === 'en' ? groupLabelEn(key) : groupLabel(key))
  const groups = useMemo(() => groupByDate(entries), [entries])
  const now = new Date()
  const [viewYear, setViewYear] = useState(now.getFullYear())
  const [viewMonth, setViewMonth] = useState(now.getMonth())
  const [focusDate, setFocusDate] = useState<string | null>(null)
  const [detailEntry, setDetailEntry] = useState<MoodEntry | null>(null)
  // 隐私锁：开启后每次进入本页都需验证（本地 4 位数字密码）
  const [locked, setLocked] = useState<boolean>(() => isHistoryLockEnabled())
  const [lockPanelOpen, setLockPanelOpen] = useState(false)
  const [receiptOpen, setReceiptOpen] = useState(false)
  const lockEnabled = isHistoryLockEnabled()
  const digest = useMemo(() => weeklyDigest(entries), [entries])
  // 小W观察：纯本地计算，不发任何请求；记录不足或规律不稳定时整行隐藏。
  const patternNote = useMemo(
    () => (lang === 'en' ? moodPatternInsightEn(entries) : moodPatternInsight(entries)),
    [entries, lang],
  )

  const stats = useMemo(() => {
    const marked = entries.filter((entry) => isStickerKey(entry.sticker))
    const days = new Set(entries.map((entry) => entry.date)).size
    const positiveCount = marked.filter((entry) => POSITIVE.has(entry.sticker as StickerKey)).length
    return {
      days,
      rate: marked.length ? `${Math.round((positiveCount / marked.length) * 100)}%` : '—',
      score: marked.length
        ? (marked.reduce((sum, entry) => sum + SCORE[entry.sticker as StickerKey], 0) / marked.length).toFixed(1)
        : '—',
      streak: positiveStreak(entries),
    }
  }, [entries])

  const byDate = useMemo(() => {
    const map = new Map<string, MoodEntry[]>()
    for (const entry of entries) {
      const list = map.get(entry.date) ?? []
      list.push(entry)
      map.set(entry.date, list)
    }
    return map
  }, [entries])

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1).getDay()
    const days = new Date(viewYear, viewMonth + 1, 0).getDate()
    const result: (number | null)[] = Array.from({ length: first }, () => null)
    for (let day = 1; day <= days; day += 1) result.push(day)
    while (result.length % 7 !== 0) result.push(null)
    return result
  }, [viewYear, viewMonth])

  const shownGroups = focusDate ? groups.filter((group) => group.date === focusDate) : groups
  const detailView = detailEntry ? viewFor(detailEntry) : null
  const detailTags = detailEntry ? blockLabels(detailEntry.blocks ?? []) : []
  // 日历点选日的微卡数据：有记录展示当天手账卡，空过去日期展示补记引导。
  const peekEntries = focusDate ? (byDate.get(focusDate) ?? []) : []
  const peekIsPastEmpty = !!focusDate && peekEntries.length === 0 && focusDate < todayKey()

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => onNoticeConsumed?.(), 4500)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice])

  useEffect(() => {
    if (!detailEntry) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDetailEntry(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailEntry])

  // 情绪调色盘点选某天：自动平滑定位到当天手账卡/日记组（无 scrollIntoView 时静默跳过）。
  useEffect(() => {
    if (!focusDate) return
    const el = peekRef.current ?? document.querySelector('.history-day-group')
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      ;(el as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [focusDate])

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(next.getFullYear())
    setViewMonth(next.getMonth())
    setFocusDate(null)
  }

  const goToday = () => {
    const date = new Date()
    setViewYear(date.getFullYear())
    setViewMonth(date.getMonth())
    setFocusDate(localDateKey(date))
  }

  const handleUnlocked = () => {
    setLocked(false)
    setLockPanelOpen(false)
  }

  const handlePinCleared = () => {
    setLockPanelOpen(false)
  }

  return (
    <div className="view history-view">
      <header className="history-hero">
        <span className="history-hero-glow" aria-hidden="true" />
        <div className="history-hero-copy">
          <h1>{t('历史记录')}</h1>
          <p>{t('回顾每一天的心情，')}<br />{t('看见更完整的自己 ♥')}</p>
        </div>
        <div className="history-hero-buddy" aria-hidden="true">
          <XiaoWAvatar mood="happy" size={112} />
          <span className="history-hero-heart">♥</span>
        </div>
        <button
          type="button"
          className={`history-lock-toggle${lockEnabled ? ' is-on' : ''}`}
          aria-label={t(lockEnabled ? '管理隐私锁' : '开启隐私锁')}
          aria-pressed={lockEnabled}
          title={t(lockEnabled ? '隐私锁已开启' : '点击开启隐私锁')}
          onClick={() => setLockPanelOpen(true)}
        >
          <span className="history-lock-toggle-icon" aria-hidden="true">🔒</span>
          <span className="history-lock-toggle-label">{t(lockEnabled ? '已上锁' : '隐私锁')}</span>
        </button>
      </header>

      {notice && <p className="history-notice" role="status">{t(notice)}</p>}

      {/* 隐私锁：已开启且未解锁 → 拦截全部内容，仅保留头部与解锁面板 */}
      {locked ? (
        <HistoryLockPanel hasPin onUnlocked={handleUnlocked} onPinCleared={handlePinCleared} />
      ) : lockPanelOpen ? (
        <HistoryLockPanel
          hasPin={lockEnabled}
          onUnlocked={handleUnlocked}
          onPinCleared={handlePinCleared}
          onClose={() => setLockPanelOpen(false)}
        />
      ) : null}

      {!locked && (
        <>
          {/* 顶部数据概览：近 7 天小结 + 4 宫格合并为一张卡，消除重复「记录天数」 */}
          <section
            className={patternNote ? 'history-overview-card has-pattern' : 'history-overview-card'}
            aria-label={t('近 7 天心情概览')}
          >
            <div className="history-overview-head">
              <span className="history-week-title">{t('近 7 天情绪小结')}</span>
              <span className="history-week-badge">
                {digest.hasAny
                  ? (lang === 'en' ? `${digest.days} days logged` : `${digest.days} 天有记录`)
                  : t('本周尚无记录')}
              </span>
            </div>
            {digest.hasAny ? (
              <p className="history-week-cheer">{t('小W 想对你说：')}{t(digest.cheer)}</p>
            ) : (
              <p className="history-week-empty">
                {t('这周还没有记录。写下一句当下的感受，小W 就能陪你看见情绪的变化。')}
                <button type="button" className="history-week-cta" onClick={() => onNavigate('mood')}>{t('写一句今天的心情')}</button>
              </p>
            )}
            {patternNote && (
              <p className="history-pattern-note" aria-label={t('小W观察')}>
                <span aria-hidden="true">✦</span>
                <span>{t('小W观察：')}{patternNote}</span>
              </p>
            )}
            <div className="history-stats" aria-label={t('心情概览')}>
              <div className="history-stat">
                <span className="history-stat-icon history-stat-icon--days" aria-hidden="true">▦</span>
                <strong>{stats.days}</strong>
                <small>{t('记录天数')}</small>
              </div>
              <div className="history-stat">
                <span className="history-stat-icon history-stat-icon--rate" aria-hidden="true">☺</span>
                <strong>{stats.rate}</strong>
                <small>{t('积极情绪')}</small>
              </div>
              <div className="history-stat">
                <span className="history-stat-icon history-stat-icon--score" aria-hidden="true">★</span>
                <strong>{stats.score}</strong>
                <small>{t('心情评分')}</small>
              </div>
              <div className="history-stat">
                <span className="history-stat-icon history-stat-icon--streak" aria-hidden="true">♥</span>
                <strong>{stats.streak}</strong>
                <small>{t('连续好心情')}</small>
              </div>
            </div>
            <div className="history-week-foot">
              <button type="button" className="history-receipt-btn" onClick={() => setReceiptOpen(true)}>
                <span className="history-receipt-icon" aria-hidden="true">🧾</span>
                {t('打印治愈小票')}
              </button>
            </div>
          </section>

          <section className="history-calendar" aria-label={t('心情月历')}>
            <div className="history-calendar-head">
              <button type="button" className="history-month-btn" aria-label={t('上个月')} onClick={() => shiftMonth(-1)}>‹</button>
              <strong>{lang === 'en' ? monthYearEn(viewYear, viewMonth) : `${viewYear}年${viewMonth + 1}月`}</strong>
              <button type="button" className="history-month-btn" aria-label={t('下个月')} onClick={() => shiftMonth(1)}>›</button>
            </div>
            <div className="history-calendar-grid" role="grid">
              {WEEKDAYS.map((day, index) => (
                <span key={day} className="history-weekday" role="columnheader">
                  {lang === 'en' ? shortWeekdayEn(index) : day}
                </span>
              ))}
              {cells.map((day, index) => {
                if (day === null) return <span key={`blank-${index}`} className="history-cell is-blank" />
                const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const dayEntries = byDate.get(key) ?? []
                const view = dayEntries.length > 0 ? viewFor(dayEntries[dayEntries.length - 1]) : null
                const className = [
                  'history-cell',
                  key === todayKey() ? 'is-today' : '',
                  focusDate === key ? 'is-focused' : '',
                ].filter(Boolean).join(' ')
                return (
                  <button
                    key={key}
                    type="button"
                    role="gridcell"
                    className={className}
                    aria-label={lang === 'en'
                      ? `${monthYearEn(viewYear, viewMonth).split(' ')[0]} ${day}${dayEntries.length ? `, ${dayEntries.length} entries` : ''}`
                      : `${viewMonth + 1}月${day}日${dayEntries.length ? `，${dayEntries.length}条记录` : ''}`}
                    aria-pressed={focusDate === key}
                    onClick={() => setFocusDate((prev) => (prev === key ? null : key))}
                  >
                    <span className="history-cell-day">{day}</span>
                    {view && (
                      <span
                        className="history-cell-dot is-palette"
                        style={{ background: paletteDotFor(dayEntries[dayEntries.length - 1]) }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
            {/* 情绪调色盘图例：温柔解释日期下方的小圆点 */}
            <div className="history-palette-legend" aria-hidden="true">
              <span><i style={{ background: '#F2C46B' }} />{t('开心')}</span>
              <span><i style={{ background: '#8FD19E' }} />{t('平静')}</span>
              <span><i style={{ background: '#9FC5E8' }} />{t('低落')}</span>
            </div>
            <div className="history-calendar-foot">
              {focusDate && (
                <button type="button" className="history-clear-focus" onClick={() => setFocusDate(null)}>{t('查看全部记录')}</button>
              )}
              <button type="button" className="history-back-today" onClick={goToday}>{t('回到今天')}</button>
            </div>
          </section>

          {focusDate && peekEntries.length > 0 && (
            <div ref={peekRef} className="history-day-peek" role="group" aria-label={`${glabel(focusDate)}${t('的心情手账')}`}>
              <div className="history-day-peek-head">
                <span className="history-day-peek-title">{glabel(focusDate)}{t(' · 手账')}</span>
                <span className="history-day-peek-count">{peekEntries.length}{t(' 条')}</span>
              </div>
              <ul className="history-day-peek-list">
                {peekEntries.map((entry) => {
                  const view = viewFor(entry)
                  return (
                    <li key={entry.id}>
                      <span className="history-day-peek-face" style={{ background: view.color }} aria-hidden="true">
                        <XiaoWAvatar mood={view.mood} size={30} />
                      </span>
                      <span className="history-day-peek-main">
                        <strong>{t(view.label)} <span aria-hidden="true">{view.emoji}</span></strong>
                        <span className="history-day-peek-text">{entry.content}</span>
                        <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {peekIsPastEmpty && (
            <div className="history-day-peek history-day-peek--empty" role="note">
              <XiaoWAvatar mood="empathy" size={34} />
              <span>{t('这一天还没有记录，要补记一句吗？')}</span>
              <button type="button" className="history-day-peek-go" onClick={() => onNavigate('mood')}>{t('去记录 ›')}</button>
            </div>
          )}

          {focusDate && <h2 className="history-focus-title">{glabel(focusDate)}{t(' 的记录')}</h2>}

          {groups.length === 0 ? (
            <div className="history-empty">
              <XiaoWAvatar mood="empathy" size={96} />
              <p>{t('这里还空着，从今天开始写第一笔吧。')}</p>
              <button type="button" className="history-empty-btn" onClick={() => onNavigate('mood')}>
                {t('去记录今天的心情')}
              </button>
            </div>
          ) : (
            <div className="history-groups">
              <p className="history-summary">{lang === 'en' ? `${entries.length} entries in total` : `共 ${entries.length} 条记录`}</p>
              {shownGroups.map((group) => (
                <section
                  key={group.date}
                  className={focusDate && group.date === focusDate ? 'history-day-group is-focused-day' : 'history-day-group'}
                >
                  <h2>
                    {glabel(group.date)}
                    {group.date === todayKey() && <span className="history-today-badge">{t('今天')}</span>}
                  </h2>
                  <ul className="history-entry-list">
                    {group.entries.map((entry) => {
                      const view = viewFor(entry)
                      const tags = blockLabels(entry.blocks ?? [])
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            className="history-entry"
                            aria-label={lang === 'en'
                              ? `View ${glabel(group.date)} ${t(view.label)} — full entry`
                              : `查看 ${glabel(group.date)} ${view.label} 的完整记录`}
                            onClick={() => setDetailEntry(entry)}
                          >
                            <span className="history-entry-avatar" style={{ background: view.color }} aria-hidden="true">
                              <XiaoWAvatar mood={view.mood} size={44} />
                            </span>
                            <span className="history-entry-main">
                              <span className="history-entry-title">
                                {t(view.label)} <span aria-hidden="true">{view.emoji}</span>
                              </span>
                              <span className="history-entry-summary">{entry.content}</span>
                              <span className="history-entry-meta">
                                <time dateTime={entry.createdAt}>{formatTime(entry.createdAt)}</time>
                                {tags.slice(0, 2).map((tag) => (
                                  <span key={tag} className="history-entry-tag">{t(tag)}</span>
                                ))}
                              </span>
                            </span>
                            <span className="history-entry-arrow" aria-hidden="true">›</span>
                          </button>
                          {/* 「聊聊这天」：携带该条日记上下文跳转至 AI 陪伴页继续倾诉 */}
                          <button
                            type="button"
                            className="history-talk-btn"
                            aria-label={t('聊聊这天')}
                            onClick={() => onTalkAbout?.(`${t('想聊聊那天的心情：')}${entry.content}`)}
                          >
                            {t('聊聊这天')} <span aria-hidden="true">›</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
              {/* 时间轴末尾一句克制的治愈结语 */}
              <p className="history-closing">
                <span aria-hidden="true">✦</span> {t('每一天的情绪都值得被好好安放')}
              </p>
            </div>
          )}

          <button
            type="button"
            className="fab-add"
            aria-label={t('记录今天的心情')}
            onClick={() => onNavigate('mood')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </>
      )}

      {receiptOpen && !locked && (
        <MoodReceipt digest={digest} onClose={() => setReceiptOpen(false)} />
      )}

      {detailEntry && detailView && (
        <div className="history-detail-backdrop" onClick={() => setDetailEntry(null)}>
          <div
            className="history-detail"
            role="dialog"
            aria-modal="true"
            aria-label={t('完整记录')}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="history-detail-close"
              aria-label={t('关闭详情')}
              onClick={() => setDetailEntry(null)}
            >
              ×
            </button>
            <div className="history-detail-head">
              <span className="history-detail-avatar" style={{ background: detailView.color }} aria-hidden="true">
                <XiaoWAvatar mood={detailView.mood} size={56} />
              </span>
              <div>
                <h3>{t(detailView.label)} <span aria-hidden="true">{detailView.emoji}</span></h3>
                <p>{glabel(detailEntry.date)} · {formatTime(detailEntry.createdAt)}</p>
              </div>
            </div>
            <p className="history-detail-content">{detailEntry.content}</p>
            {detailTags.length > 0 && (
              <div className="history-detail-tags">
                {detailTags.map((tag) => <span key={tag}>{t(tag)}</span>)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
