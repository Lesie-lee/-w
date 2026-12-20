import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { XiaoWAvatar } from './XiaoWAvatar'
import { openBreathing } from '../lib/wellness'
import {
  trackEmergency,
  type EmergencyToolId,
} from '../lib/emergencyAnalytics'

/** PRD FR-03/05：蝴蝶拍每侧 4 下 × 4 组；思维刹车 100 每次减 3 共 20 步。 */
const BUTTERFLY_BEAT_MS = 1000
const BUTTERFLY_TOTAL = 16 // 4 组 × 4 下
const BRAKE_START = 100
const BRAKE_STEP = 3
const BRAKE_TOTAL = 20
const BRAKE_TICK_MS = 3000

type Tool = 'choose' | 'butterfly' | 'brake' | 'done'

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

interface EmergencyKitProps {
  /** 关闭整个急救浮层 */
  onClose: () => void
  /** 由 MoodView 传入的当前心情标签，仅作埋点类型（不记录自由文本） */
  moodType: string
}

export function EmergencyKit({ onClose, moodType }: EmergencyKitProps) {
  const { t, lang } = useI18n()
  const [tool, setTool] = useState<Tool>('choose')
  const startedAt = useRef<number>(Date.now())

  // 入口展示埋点（FR-01 / FR-09）
  useEffect(() => {
    trackEmergency({
      name: 'emergency_entry_show',
      props: { mood_type: moodType, source: 'mood' },
    })
  }, [moodType])

  // Esc 关闭（与现有 BreathingLanding 一致的可访问性约定）
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const begin = (id: EmergencyToolId) => {
    startedAt.current = Date.now()
    trackEmergency({ name: 'emergency_tool_start', props: { tool_id: id } })
    if (id === 'breath') {
      // 复用已实现的呼吸着陆（4-4-6 ×3 轮），不重复造轮子。
      onClose()
      openBreathing()
      return
    }
    setTool(id === 'butterfly' ? 'butterfly' : 'brake')
  }

  const finish = (id: EmergencyToolId) => {
    const durationSec = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000))
    trackEmergency({ name: 'emergency_tool_complete', props: { tool_id: id, duration_sec: durationSec } })
    setTool('done')
  }

  const exit = (id: EmergencyToolId, step: number) => {
    trackEmergency({ name: 'emergency_tool_exit', props: { tool_id: id, at_step: step } })
    onClose()
  }

  const referral = () => {
    trackEmergency({ name: 'emergency_crisis_referral', props: { channel: 'emergency-kit' } })
  }

  return (
    <div className="e-kit-overlay" role="dialog" aria-modal="true" aria-label={t('情绪急救')}>
      <div className="e-kit-panel">
        <button type="button" className="e-kit-close" aria-label={t('关闭情绪急救')} onClick={onClose}>
          ×
        </button>

        {tool === 'choose' && (
          <ChooseView lang={lang} t={t} onPick={begin} onReferral={referral} />
        )}
        {tool === 'butterfly' && (
          <ButterflyView t={t} onDone={() => finish('butterfly')} onExit={(step) => exit('butterfly', step)} />
        )}
        {tool === 'brake' && (
          <BrakeView t={t} onDone={() => finish('brake')} onExit={(step) => exit('brake', step)} />
        )}
        {tool === 'done' && <DoneView t={t} onClose={onClose} />}
      </div>
    </div>
  )
}

type T = (s: string) => string

function ChooseView({ t, onPick, onReferral }: {
  lang: string
  t: T
  onPick: (id: EmergencyToolId) => void
  onReferral: () => void
}) {
  const options: Array<{ id: EmergencyToolId; icon: string; name: string; desc: string }> = [
    { id: 'butterfly', icon: '🦋', name: t('蝴蝶拍安抚'), desc: t('跟着小W左右轻拍，让身体先松下来') },
    { id: 'breath', icon: '🌬', name: t('节奏呼吸'), desc: t('和小W一起，把呼吸慢慢找回来') },
    { id: 'brake', icon: '✦', name: t('思维刹车'), desc: t('用一个小练习，把念头轻轻拉回来') },
  ]
  return (
    <>
      <div className="e-kit-head">
        <XiaoWAvatar mood="empathy" size={54} />
        <p className="e-kit-eyebrow">{t('先陪自己待一小会儿')}</p>
        <h2 className="e-kit-title">{t('选一个此刻舒服的方式')}</h2>
      </div>
      <div className="e-kit-options">
        {options.map((opt) => (
          <button
            type="button"
            key={opt.id}
            className="e-kit-option"
            onClick={() => onPick(opt.id)}
          >
            <span className="e-kit-option-icon" aria-hidden="true">{opt.icon}</span>
            <span className="e-kit-option-copy">
              <strong>{opt.name}</strong>
              <span>{opt.desc}</span>
            </span>
            <span className="e-kit-option-arrow" aria-hidden="true">›</span>
          </button>
        ))}
      </div>
      <p className="e-kit-gentle">{t('什么时候停都可以，这里没有对错')}</p>
      <button type="button" className="e-kit-referral" onClick={onReferral}>
        {t('如果此刻很难撑住，点这里找人聊聊')}
      </button>
    </>
  )
}

function ButterflyView({ t, onDone, onExit }: {
  t: T
  onDone: () => void
  onExit: (step: number) => void
}) {
  const [step, setStep] = useState(0)
  const reduced = useRef(prefersReducedMotion())
  const phase = step % 2 === 0 ? 'left' : 'right'

  useEffect(() => {
    if (step >= BUTTERFLY_TOTAL) {
      const timer = window.setTimeout(onDone, 600)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => setStep((s) => s + 1), BUTTERFLY_BEAT_MS)
    return () => window.clearTimeout(timer)
  }, [step, onDone])

  const round = Math.min(4, Math.floor(step / 4) + 1)
  return (
    <div className="e-kit-run">
      <XiaoWAvatar mood="listening" size={72} />
      <p className="e-kit-run-lead">{t('把手臂交叉抱在胸前，跟着小W轻轻拍')}</p>
      <div className={`e-kit-butterfly ${reduced.current ? 'is-static' : ''}`} data-phase={phase}>
        <span className="e-kit-butterfly-hand e-kit-butterfly-hand--left" aria-hidden="true" />
        <span className="e-kit-butterfly-hand e-kit-butterfly-hand--right" aria-hidden="true" />
        <span className="e-kit-butterfly-count" aria-live="polite">
          {reduced.current
            ? t('慢慢交替轻拍两侧手臂')
            : `${t(phase === 'left' ? '轻轻拍左边' : '轻轻拍右边')} · ${step}/${BUTTERFLY_TOTAL}`}
        </span>
      </div>
      <p className="e-kit-run-round">{t('第')} {round} / 4 {t('组')}</p>
      <button type="button" className="e-kit-finish" onClick={() => onExit(step)}>
        {t('先停在这里')}
      </button>
    </div>
  )
}

function BrakeView({ t, onDone, onExit }: {
  t: T
  onDone: () => void
  onExit: (step: number) => void
}) {
  const [step, setStep] = useState(0)
  const reduced = useRef(prefersReducedMotion())
  const value = BRAKE_START - step * BRAKE_STEP

  useEffect(() => {
    if (step >= BRAKE_TOTAL) {
      const timer = window.setTimeout(onDone, 600)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setTimeout(() => setStep((s) => s + 1), BRAKE_TICK_MS)
    return () => window.clearTimeout(timer)
  }, [step, onDone])

  return (
    <div className="e-kit-run">
      <XiaoWAvatar mood="listening" size={72} />
      <p className="e-kit-run-lead">{t('在心里慢慢数，把注意力带回此刻')}</p>
      <div className={`e-kit-brake ${reduced.current ? 'is-static' : ''}`}>
        <span className="e-kit-brake-number" aria-live="polite">{value}</span>
        <span className="e-kit-brake-hint">{t('每次减 3')}</span>
      </div>
      <p className="e-kit-run-round">{step} / {BRAKE_TOTAL}</p>
      <button type="button" className="e-kit-finish" onClick={() => onExit(step)}>
        {t('先停在这里')}
      </button>
    </div>
  )
}

function DoneView({ t, onClose }: { t: T; onClose: () => void }) {
  return (
    <div className="e-kit-done">
      <XiaoWAvatar mood="happy" size={84} />
      <h2 className="e-kit-done-title">{t('做完了，辛苦你啦')}</h2>
      <p className="e-kit-done-copy">{t('愿意的话，可以跟小W说说此刻的感觉')}</p>
      <button type="button" className="e-kit-primary" onClick={onClose}>
        {t('好，先陪我坐一会儿')}
      </button>
    </div>
  )
}
