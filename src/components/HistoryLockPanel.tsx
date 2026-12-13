import { useEffect, useRef, useState } from 'react'
import { clearHistoryLock, setHistoryLock, verifyHistoryLock } from '../lib/wellness'
import { useI18n } from '../lib/i18n'

interface HistoryLockPanelProps {
  /** 已有密码：需输入密码解锁；无密码：走设置流程 */
  hasPin: boolean
  onUnlocked: () => void
  onPinCleared: () => void
  onClose?: () => void
}

const PIN_LENGTH = 4

/**
 * 历史页隐私锁面板（纯前端，4 位数字密码存 localStorage）
 * - hasPin=false：设置密码并开启隐私锁
 * - hasPin=true：输入密码解锁；另提供「忘记密码 / 重置」安全出口
 */
export function HistoryLockPanel({ hasPin, onUnlocked, onPinCleared, onClose }: HistoryLockPanelProps) {
  const { t, lang } = useI18n()
  const [digits, setDigits] = useState<string[]>(Array<string>(PIN_LENGTH).fill(''))
  const [message, setMessage] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const inputsRef = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    inputsRef.current[0]?.focus()
  }, [])

  const commit = () => {
    const pin = digits.join('')
    if (pin.length !== PIN_LENGTH) {
      setMessage('请填完 4 位数字密码。')
      return
    }
    if (hasPin) {
      if (verifyHistoryLock(pin)) {
        onUnlocked()
        return
      }
      setMessage('密码不太对，再试一次。')
      return
    }
    setHistoryLock(pin)
    onUnlocked()
  }

  const onChange = (index: number, value: string) => {
    const next = value.replace(/\D/g, '').slice(-1)
    setDigits((prev) => {
      const copy = [...prev]
      copy[index] = next
      return copy
    })
    setMessage(null)
    if (next && index < PIN_LENGTH - 1) inputsRef.current[index + 1]?.focus()
  }

  const onBackspace = (event: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key !== 'Backspace') return
    if (!digits[index] && index > 0) {
      event.preventDefault()
      inputsRef.current[index - 1]?.focus()
    }
  }

  const handleReset = () => {
    if (!confirmReset) {
      setConfirmReset(true)
      return
    }
    clearHistoryLock()
    setConfirmReset(false)
    setDigits(Array<string>(PIN_LENGTH).fill(''))
    onPinCleared()
  }

  return (
    <section className="history-lock-panel" role="dialog" aria-modal="true" aria-label={t(hasPin ? '输入隐私锁密码' : '设置隐私锁密码')}>
      <div className="history-lock-head">
        <span className="history-lock-icon" aria-hidden="true">🔒</span>
        <strong>{t(hasPin ? '输入密码，解锁历史记录' : '为历史记录设置隐私锁')}</strong>
        {onClose && (
          <button type="button" className="history-lock-close" aria-label={t('关闭隐私锁面板')} onClick={onClose}>
            ×
          </button>
        )}
      </div>
      <p className="history-lock-lead">
        {t(hasPin
          ? '你的心情只属于你。输入 4 位数字密码后即可查看记录。'
          : '设置一个 4 位数字密码，开启后每次进入历史记录都需要验证。密码只保存在本设备。')}
      </p>
      <div className="history-lock-digits" role="group" aria-label={t('4 位数字密码')}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => { inputsRef.current[index] = el }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]"
            maxLength={1}
            value={digit}
            aria-label={lang === 'en' ? `PIN digit ${index + 1}` : `密码第 ${index + 1} 位`}
            onChange={(event) => onChange(index, event.target.value)}
            onKeyDown={(event) => onBackspace(event, index)}
          />
        ))}
      </div>
      {message && <p className="history-lock-error" role="alert">{t(message)}</p>}
      <div className="history-lock-actions">
        <button type="button" className="history-lock-submit" onClick={commit}>
          {t(hasPin ? '解锁' : '开启隐私锁')}
        </button>
        <button type="button" className="history-lock-reset" onClick={handleReset}>
          {t(confirmReset ? '再次确认重置（清空密码）' : '忘记密码 / 重置')}
        </button>
      </div>
    </section>
  )
}
