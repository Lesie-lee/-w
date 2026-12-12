import { useEffect, useRef, useState } from 'react'
import './BreathingLanding.css'
import { BREATH_OPEN_EVENT } from '../lib/wellness'

type PhaseKey = 'inhale' | 'hold' | 'exhale'

const PHASES: ReadonlyArray<{ key: PhaseKey; label: string; seconds: number; tip: string }> = [
  { key: 'inhale', label: '慢慢吸气', seconds: 4, tip: '让空气轻轻填满身体' },
  { key: 'hold', label: '轻轻屏息', seconds: 4, tip: '停一停，不用着急' },
  { key: 'exhale', label: '缓缓呼气', seconds: 6, tip: '把紧绷慢慢送出去' },
]
const ROUNDS = 3
const CYCLE_SECONDS = PHASES.reduce((sum, phase) => sum + phase.seconds, 0)

function isHomeRoute(): boolean {
  const raw = window.location.hash.replace(/^#\/?/, '')
  return raw === '' || raw === 'mood'
}

/** 独立呼吸着陆入口：仅在首页显示，4-4-6 节奏循环 3 轮，可随时关闭或提前结束。 */
export function BreathingLanding() {
  const [onHome, setOnHome] = useState(isHomeRoute)
  const [open, setOpen] = useState(false)
  const [round, setRound] = useState(1)
  const [phaseIndex, setPhaseIndex] = useState(0)
  const [remaining, setRemaining] = useState(PHASES[0].seconds)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const onHashChange = () => setOnHome(isHomeRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // 全局触发：负向情绪疏导卡 / 安全守护卡的「呼吸安抚」按钮可在任意页面打开浮层。
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(BREATH_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(BREATH_OPEN_EVENT, onOpen)
  }, [])

  useEffect(() => {
    if (!open) return
    setRound(1)
    setPhaseIndex(0)
    setRemaining(PHASES[0].seconds)
  }, [open])

  useEffect(() => {
    if (!open) return
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      if (remaining > 1) {
        setRemaining((value) => value - 1)
        return
      }
      if (phaseIndex < PHASES.length - 1) {
        const next = phaseIndex + 1
        setPhaseIndex(next)
        setRemaining(PHASES[next].seconds)
      } else if (round < ROUNDS) {
        setRound(round + 1)
        setPhaseIndex(0)
        setRemaining(PHASES[0].seconds)
      } else {
        setOpen(false)
      }
    }, 1000)
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [open, phaseIndex, remaining, round])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)

  if (!open) {
    // 入口按钮仅首页显示；非首页由全局事件触发浮层（不渲染入口）。
    if (!onHome) return null
    return (
      <button type="button" className="landing-entry" onClick={() => setOpen(true)}>
        <span className="landing-entry-orb" aria-hidden="true" />
        呼吸着陆
      </button>
    )
  }

  const phase = PHASES[phaseIndex]
  const elapsedInRound = PHASES.slice(0, phaseIndex).reduce((sum, item) => sum + item.seconds, 0)
    + (phase.seconds - remaining)
  const progress = Math.min(
    100,
    (((round - 1) * CYCLE_SECONDS + elapsedInRound) / (ROUNDS * CYCLE_SECONDS)) * 100,
  )

  return (
    <div className="landing-overlay" role="dialog" aria-modal="true" aria-label="呼吸着陆" data-phase={phase.key}>
      <div className="landing-panel">
        <button type="button" className="landing-close" aria-label="关闭呼吸着陆" onClick={close}>
          ×
        </button>
        <p className="landing-eyebrow">和小W一起，慢慢把节奏找回来</p>
        <div className="landing-stage">
          <div className="landing-halo" aria-hidden="true">
            <span
              className="landing-orb"
              data-phase={phase.key}
              style={{ transitionDuration: `${phase.seconds}s` }}
            />
            <span className="landing-ring landing-ring--outer" />
            <span className="landing-ring landing-ring--inner" />
          </div>
          <strong className="landing-phase" aria-live="polite">{phase.label}</strong>
          <span className="landing-count">{remaining}s</span>
          <p className="landing-tip">{phase.tip}</p>
        </div>
        <div className="landing-progress" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
        <p className="landing-round">第 {round} / {ROUNDS} 轮 · 跟着小W的节奏就好</p>
        <button type="button" className="landing-finish" onClick={close}>提前结束</button>
      </div>
    </div>
  )
}
