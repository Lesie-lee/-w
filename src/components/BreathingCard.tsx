import { useEffect, useState } from 'react'
import { useI18n } from '../lib/i18n'

const CYCLES = 3
const BEAT_MS = 4000

/** 轻量正念引导：跟随小W的呼吸节奏，3 个节拍（吸气 / 呼气交替），可随时收起。 */
export function BreathingCard() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [inhaling, setInhaling] = useState(true)

  useEffect(() => {
    if (!open) return
    let current = 1
    setStep(1)
    setInhaling(true)
    const timer = window.setInterval(() => {
      current += 1
      if (current > CYCLES * 2) {
        setOpen(false)
        return
      }
      setStep(current)
      setInhaling(current % 2 === 1)
    }, BEAT_MS)
    return () => window.clearInterval(timer)
  }, [open])

  if (!open) {
    return (
      <button type="button" className="breath-toggle" onClick={() => setOpen(true)}>
        <span className="breath-toggle-dot" aria-hidden="true" />
        {t('和小W一起深呼吸')}
      </button>
    )
  }

  const round = Math.ceil(step / 2)
  const phase = t(step % 2 === 1 ? '慢慢吸气' : '轻轻呼气')

  return (
    <div className="breath-card" role="note" aria-label={t('深呼吸引导')}>
      <div className="breath-orbit" aria-hidden="true">
        <span className={inhaling ? 'breath-orb is-inhaling' : 'breath-orb'} />
        <span className="breath-ring" />
      </div>
      <div className="breath-copy">
        <strong>{phase}</strong>
        <span>第 {round}/{CYCLES}{t(' 次 · 跟着小W的节奏')}</span>
      </div>
      <button type="button" className="breath-close" onClick={() => setOpen(false)}>
        {t('收起')}
      </button>
    </div>
  )
}
