import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'

/**
 * 烦恼粉碎机 · 纯前端感官解压微交互
 * - 用户输入想丢掉的烦心事，仅存于组件本地 state，绝不写入历史数据库/API。
 * - 「粉碎释放」触发字符碎裂 + 纸屑/光点粒子飘散（约 1.5s），随后显示小W安抚语。
 * - 提供「再丢一件 / 返回」，全程零后端、零持久化。
 */

type Phase = 'idle' | 'input' | 'shredding' | 'done'

interface Particle {
  id: number
  tx: number
  ty: number
  rot: number
  delay: number
  size: number
  kind: 'paper' | 'spark'
  color: string
}

interface CharBurst {
  tx: number
  ty: number
  rot: number
  delay: number
}

const COMFORT_LINES = [
  '坏情绪已经随风散掉啦，抱抱你～',
  '把烦恼交给风，你只管轻轻呼吸。小W一直都在 ♡',
  '这件事已经变小了吧？你比想象中更有力量。',
  '呼——都散掉啦。今天剩下的时间，对自己温柔一点。',
]

const PAPER_COLORS = ['#FFD9A0', '#FFC4C4', '#C9E7D0', '#D9D3F5', '#F6D9EC']
const SPARK_COLORS = ['#FFC93C', '#FF9BB3', '#B9AEE8', '#8FD19E']
const MAX_WORRY = 120

function scatter(distanceMin: number, distanceMax: number, lift = 24) {
  const angle = Math.random() * Math.PI * 2
  const distance = distanceMin + Math.random() * (distanceMax - distanceMin)
  return {
    tx: Math.cos(angle) * distance,
    ty: Math.sin(angle) * distance - lift,
    rot: (Math.random() - 0.5) * 720,
    delay: Math.random() * 200,
  }
}

function makeParticles(count = 26): Particle[] {
  return Array.from({ length: count }, (_, i) => {
    const spark = i % 3 === 0
    return {
      id: i,
      ...scatter(70, 190),
      size: spark ? 4 + Math.random() * 4 : 7 + Math.random() * 7,
      kind: spark ? 'spark' : 'paper',
      color: spark
        ? SPARK_COLORS[i % SPARK_COLORS.length]
        : PAPER_COLORS[i % PAPER_COLORS.length],
    }
  })
}

function makeCharBurst(count: number): CharBurst[] {
  return Array.from({ length: count }, () => scatter(46, 128, 10))
}

export function WorryShredder() {
  const { t } = useI18n()
  const [phase, setPhase] = useState<Phase>('idle')
  const [text, setText] = useState('')
  const [particles, setParticles] = useState<Particle[]>([])
  const [chars, setChars] = useState<CharBurst[]>([])
  const [comfort, setComfort] = useState('')
  const timerRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
  }, [])

  const reset = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setText('')
    setParticles([])
    setChars([])
  }

  const open = () => {
    reset()
    setPhase('input')
  }

  const close = () => {
    reset()
    setPhase('idle')
  }

  const shred = () => {
    if (phase !== 'input' || !text.trim()) return
    const list = Array.from(text)
    setChars(makeCharBurst(list.length))
    setParticles(makeParticles())
    setComfort(COMFORT_LINES[Math.floor(Math.random() * COMFORT_LINES.length)])
    setPhase('shredding')
    timerRef.current = window.setTimeout(() => {
      setPhase('done')
      timerRef.current = null
    }, 1500)
  }

  const again = () => {
    reset()
    setPhase('input')
  }

  const charsList = Array.from(text)

  return (
    <section className={`worry-shredder worry-compact${phase === 'idle' ? '' : ' is-open'}`} aria-label={t('烦恼粉碎机')}>
      {phase === 'idle' && (
        <button type="button" className="worry-entry" onClick={open}>
          <span className="worry-entry-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M4 7h16M6.5 7l1 12h9l1-12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M9 2.5l1.2 2M15 2.5l-1.2 2M12 1.5v3" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </span>
          <span className="worry-entry-copy">
            <strong>{t('烦恼粉碎机')}</strong>
            <small>{t('把不开心丢进来，让它随风散掉')}</small>
          </span>
          <span className="worry-entry-arrow" aria-hidden="true">›</span>
        </button>
      )}

      {phase !== 'idle' && (
        <div className={`worry-card is-${phase}`}>
          {phase === 'done' ? (
            <div className="worry-done">
              <div className="worry-done-buddy" aria-hidden="true">
                <XiaoWAvatar mood="happy" size={84} />
                <span className="worry-done-spark worry-done-spark--a">✦</span>
                <span className="worry-done-spark worry-done-spark--b">✧</span>
              </div>
              <p className="worry-comfort" role="status">{t(comfort)}</p>
              <div className="worry-done-actions">
                <button type="button" className="worry-btn worry-btn--primary" onClick={again}>{t('再丢一件')}</button>
                <button type="button" className="worry-btn worry-btn--ghost" onClick={close}>{t('返回')}</button>
              </div>
            </div>
          ) : (
            <>
              <div className="worry-card-head">
                <h2><span className="worry-head-icon" aria-hidden="true">✦</span> {t('烦恼粉碎机')}</h2>
                <button type="button" className="worry-close" aria-label={t('收起烦恼粉碎机')} onClick={close}>×</button>
              </div>
              <p className="worry-hint">{t('写下一件想丢掉的烦心事，只属于此刻，小W 不会保存它。')}</p>

              <div className="worry-stage">
                {phase === 'input' ? (
                  <textarea
                    className="worry-input"
                    value={text}
                    onChange={(event) => setText(event.target.value.slice(0, MAX_WORRY))}
                    placeholder={t('比如：今天被误会了，心里有点闷…')}
                    rows={3}
                    maxLength={MAX_WORRY}
                    aria-label={t('想丢掉的烦心事')}
                  />
                ) : (
                  <div className="worry-burst" aria-live="polite">
                    <div className="worry-burst-chars" aria-hidden="true">
                      {charsList.map((ch, i) => {
                        const b = chars[i]
                        const style = {
                          '--tx': `${b?.tx ?? 0}px`,
                          '--ty': `${b?.ty ?? 0}px`,
                          '--rot': `${b?.rot ?? 0}deg`,
                          '--delay': `${b?.delay ?? 0}ms`,
                        } as CSSProperties
                        return (
                          <span key={i} className="worry-char" style={style}>{ch === ' ' ? '\u00A0' : ch}</span>
                        )
                      })}
                    </div>
                    <div className="worry-particles" aria-hidden="true">
                      {particles.map((p) => {
                        const style = {
                          '--tx': `${p.tx}px`,
                          '--ty': `${p.ty}px`,
                          '--rot': `${p.rot}deg`,
                          '--delay': `${p.delay}ms`,
                          '--size': `${p.size}px`,
                          '--color': p.color,
                        } as CSSProperties
                        return (
                          <span key={p.id} className={`worry-particle worry-particle--${p.kind}`} style={style} />
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {phase === 'input' && (
                <div className="worry-card-foot">
                  <span className="worry-count">{text.length} / {MAX_WORRY}</span>
                  <button
                    type="button"
                    className="worry-btn worry-btn--primary"
                    onClick={shred}
                    disabled={!text.trim()}
                  >
                    {t('✦ 粉碎释放')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  )
}
