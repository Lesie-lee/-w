import { useEffect, useMemo, useState } from 'react'
import type { MoodEntry } from '../types'
import { useI18n } from '../lib/i18n'
import { loadOrCreateDeviceUid } from '../lib/deviceIdentity'
import {
  WARM_PHRASES, createBottleId, createNickname, fetchDriftBottles, findUndriftedEntry,
  isMyBottle, loadLocalBottles, loadRecalledIds, mergeBottles, persistLocalBottles,
  persistRecalledIds, publishDriftBottle, recallDriftBottle, sendWarmth, splitNickname,
  validateDriftContent, type DriftBottle,
} from '../lib/driftBottle'
import { BottleIcon, SoftDialog, ToastNotice } from './DriftUI'

type Filter = 'all' | 'mine'

const BLOCK_HIGH_RISK = '这段文字可能让你此刻很难受，先不把它放进公开树洞，陪你安静待一会儿。'
const BLOCK_PRIVACY = '这里好像有需要替你保护的信息，先不把它放进公开树洞哦。'
const PUBLISHED = '你的漂流瓶已顺着晚风出发啦'

function driftTime(value: string, lang: 'zh' | 'en'): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(date)
}

export function TreeHoleView({ entries }: { entries: MoodEntry[] }) {
  const { t, lang } = useI18n()
  const [deviceUid] = useState(loadOrCreateDeviceUid)
  const [local, setLocal] = useState<DriftBottle[]>(loadLocalBottles)
  const [cloud, setCloud] = useState<DriftBottle[]>([])
  const [recalled, setRecalled] = useState<string[]>(loadRecalledIds)
  const [filter, setFilter] = useState<Filter>('all')
  const [composeOpen, setComposeOpen] = useState(false)
  const [composeText, setComposeText] = useState('')
  const [warmFor, setWarmFor] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // 抱抱/回响的乐观增量：种子卡片与离线态也能即时反馈。
  const [hugDelta, setHugDelta] = useState<Record<string, number>>({})
  const [extraEchoes, setExtraEchoes] = useState<Record<string, string[]>>({})

  useEffect(() => {
    let alive = true
    void fetchDriftBottles()
      .then((bottles) => { if (alive) setCloud(bottles) })
      .catch(() => { /* 离线静默降级，本地与预置示例仍完整可用 */ })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const bottles = useMemo(() => mergeBottles(cloud, local, recalled), [cloud, local, recalled])
  const mine = useMemo(() => bottles.filter((bottle) => isMyBottle(bottle, deviceUid)), [bottles, deviceUid])
  const shown = filter === 'mine' ? mine : bottles
  const undrifted = useMemo(() => findUndriftedEntry(entries, bottles), [entries, bottles])

  const displayNick = (nickname: string) => {
    if (lang !== 'en') return nickname
    const parts = splitNickname(nickname)
    return parts ? `${t(parts[0])} ${t(parts[1])}` : (t(nickname))
  }

  /** 统一的匿名投出：先过安全/隐私校验，本地优先 + 云端 best-effort。 */
  const doPublish = (text: string): boolean => {
    const validation = validateDriftContent(text)
    if (!validation.ok) {
      setToast(t(validation.reason === 'high_risk' ? BLOCK_HIGH_RISK
        : validation.reason === 'privacy' ? BLOCK_PRIVACY
          : validation.reason === 'too_long' ? '这段心事有点长，稍微缩短一点再漂流吧。'
            : '先写下一句心事，再放进树洞吧。'))
      return false
    }
    const bottle: DriftBottle = {
      id: createBottleId(), deviceUid, nickname: createNickname(),
      content: text.trim(), hugs: 0, echoes: [], createdAt: new Date().toISOString(),
    }
    const next = [...local.filter((item) => item.id !== bottle.id), bottle]
    setLocal(next)
    persistLocalBottles(next)
    setComposeText('')
    setComposeOpen(false)
    setFilter('all')
    setToast(t(PUBLISHED))
    void publishDriftBottle(bottle)
      .then((saved) => setCloud((prev) => [...prev.filter((item) => item.id !== saved.id), saved]))
      .catch(() => { /* 离线静默降级，本地仍可见 */ })
    return true
  }

  const doRecall = (bottle: DriftBottle) => {
    const next = local.filter((item) => item.id !== bottle.id)
    setLocal(next)
    persistLocalBottles(next)
    const ids = [...recalled, bottle.id]
    setRecalled(ids)
    persistRecalledIds(ids)
    setCloud((prev) => prev.filter((item) => item.id !== bottle.id))
    void recallDriftBottle(bottle.id, deviceUid).catch(() => { /* 本地已撤回 */ })
    setToast(t('瓶子已收回，这段心情仍完整留在你的历史记录里'))
  }

  const doHug = (bottle: DriftBottle) => {
    setHugDelta((prev) => ({ ...prev, [bottle.id]: (prev[bottle.id] ?? 0) + 1 }))
    void sendWarmth(bottle.id, '')
      .then((saved) => {
        if (saved) {
          setCloud((prev) => [...prev.filter((item) => item.id !== saved.id), saved])
          setHugDelta((prev) => { const next = { ...prev }; delete next[bottle.id]; return next })
        }
      })
      .catch(() => { /* 离线保留乐观计数 */ })
  }

  const doWarm = (bottle: DriftBottle, phrase: string) => {
    setWarmFor(null)
    setHugDelta((prev) => ({ ...prev, [bottle.id]: (prev[bottle.id] ?? 0) + 1 }))
    setExtraEchoes((prev) => ({ ...prev, [bottle.id]: [...(prev[bottle.id] ?? []), phrase].slice(-8) }))
    setToast(t('已替你把这句温暖送出去 ✨'))
    void sendWarmth(bottle.id, phrase)
      .then((saved) => {
        if (saved) {
          setCloud((prev) => [...prev.filter((item) => item.id !== saved.id), saved])
          setHugDelta((prev) => { const next = { ...prev }; delete next[bottle.id]; return next })
        }
      })
      .catch(() => { /* 离线保留乐观回响 */ })
  }

  return (
    <div className="view treehole-view">
      <header className="treehole-hero">
        <span className="treehole-hero-icon" aria-hidden="true"><BottleIcon size={40} /></span>
        <div>
          <h2>{t('树洞漂流瓶')}</h2>
          <p>{t('把心事交给晚风，也接住别人轻轻递来的温暖')}</p>
        </div>
      </header>

      <div className="treehole-toolbar">
        <div className="treehole-filters" role="group" aria-label={t('漂流瓶筛选')}>
          <button
            type="button"
            className={filter === 'all' ? 'treehole-filter is-active' : 'treehole-filter'}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >{t('全部漂流瓶')}</button>
          <button
            type="button"
            className={filter === 'mine' ? 'treehole-filter is-active' : 'treehole-filter'}
            aria-pressed={filter === 'mine'}
            onClick={() => setFilter('mine')}
          >{t('我放进的瓶子')}</button>
        </div>
        <button type="button" className="treehole-compose-entry" onClick={() => setComposeOpen(true)}>
          {t('+ 投递心事')}
        </button>
      </div>

      {filter === 'mine' && (
        <p className="treehole-mine-note">{t('这里收着你投出的每一只瓶子，抱抱与回响都留在这里')}</p>
      )}

      {shown.length === 0 ? (
        <div className="treehole-empty">
          <span aria-hidden="true"><BottleIcon size={38} /></span>
          <p>{t(filter === 'mine' ? '还没有放进树洞的瓶子，随时可以投递一句心事' : '树洞安安静静的，等着第一只瓶子')}</p>
        </div>
      ) : (
        <ul className="drift-list">
          {shown.map((bottle) => {
            const own = isMyBottle(bottle, deviceUid)
            const hugs = bottle.hugs + (hugDelta[bottle.id] ?? 0)
            const echoes = [...bottle.echoes, ...(extraEchoes[bottle.id] ?? [])]
            return (
              <li key={bottle.id} className={own ? 'drift-card is-mine' : 'drift-card'}>
                <div className="drift-card-head">
                  <span className="drift-card-nick">{displayNick(bottle.nickname)}</span>
                  <time dateTime={bottle.createdAt}>{driftTime(bottle.createdAt, lang)}</time>
                  {own && <span className="drift-mine-tag">{t('我的瓶子')}</span>}
                </div>
                <p className="drift-card-content">{t(bottle.content)}</p>
                {echoes.length > 0 && (
                  <div className="drift-echoes" aria-label={t('温暖回响')}>
                    {echoes.slice(-3).map((phrase, index) => (
                      <span key={`${bottle.id}-echo-${index}`} className="drift-echo">「{t(phrase)}」</span>
                    ))}
                  </div>
                )}
                <div className="drift-card-foot">
                  <button type="button" className="drift-hug-btn" onClick={() => doHug(bottle)}>
                    🫂 {t('抱抱')} · {hugs}
                  </button>
                  <button type="button" className="drift-warm-btn" onClick={() => setWarmFor(bottle.id)}>
                    ✨ {t('送一句温暖')}
                  </button>
                  {own && (
                    <button type="button" className="drift-recall-btn" onClick={() => doRecall(bottle)}>
                      {t('撤回漂流')}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {composeOpen && (
        <SoftDialog title={t('投递心事')} onClose={() => setComposeOpen(false)} className="drift-compose">
          <span className="drift-dialog-icon" aria-hidden="true"><BottleIcon size={46} /></span>
          <h3 className="soft-dialog-title">{t('投递心事')}</h3>
          <p className="soft-dialog-copy">{t('写一句此刻的心事，匿名放进树洞')}</p>
          <label htmlFor="drift-compose-input" className="sr-only">{t('写一句心事')}</label>
          <textarea
            id="drift-compose-input"
            value={composeText}
            onChange={(event) => setComposeText(event.target.value)}
            rows={3}
            maxLength={200}
            placeholder={t('想说点什么？轻轻写一句就好…')}
          />
          {undrifted && (
            <button
              type="button"
              className="drift-compose-quick"
              onClick={() => doPublish(undrifted.content)}
            >
              <span aria-hidden="true">✦</span>
              {t('一键投递最近一条今日心情')}
              <small>{undrifted.content.slice(0, 18)}{undrifted.content.length > 18 ? '…' : ''}</small>
            </button>
          )}
          <div className="soft-dialog-actions">
            <button type="button" className="soft-btn soft-btn--ghost" onClick={() => setComposeOpen(false)}>{t('取消')}</button>
            <button type="button" className="soft-btn soft-btn--primary" onClick={() => doPublish(composeText)}>{t('确认投递')}</button>
          </div>
        </SoftDialog>
      )}

      {warmFor && (
        <SoftDialog title={t('送一句温暖')} onClose={() => setWarmFor(null)} className="drift-warm-dialog">
          <h3 className="soft-dialog-title">{t('选一句送给 TA')}</h3>
          <p className="soft-dialog-copy">{t('只用预设的温柔短句，不开放自由输入')}</p>
          <div className="drift-phrase-list" role="group" aria-label={t('预设暖心短句')}>
            {WARM_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                className="drift-phrase"
                onClick={() => {
                  const target = bottles.find((item) => item.id === warmFor)
                  if (target) doWarm(target, phrase)
                }}
              >{t(phrase)}</button>
            ))}
          </div>
          <div className="soft-dialog-actions">
            <button type="button" className="soft-btn soft-btn--ghost" onClick={() => setWarmFor(null)}>{t('取消')}</button>
          </div>
        </SoftDialog>
      )}

      {toast && <ToastNotice text={toast} />}
    </div>
  )
}
