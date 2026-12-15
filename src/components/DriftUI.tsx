import type { ReactNode } from 'react'
import { useI18n } from '../lib/i18n'

/** 玻璃漂流瓶图标：柔和薰衣草紫描边，内含小纸条与星光。 */
export function BottleIcon({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d="M20 6h8v5l3.5 5.2c1.3 1.9 2 4.1 2 6.4V36a5 5 0 0 1-5 5h-9a5 5 0 0 1-5-5V22.6c0-2.3.7-4.5 2-6.4L20 11V6Z"
        fill="rgba(255,255,255,.72)" stroke="#a99bd0" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="19" y="4.5" width="10" height="3.6" rx="1.8" fill="#c7bce8" />
      <path d="M16.5 27.5h15v10.2a2.6 2.6 0 0 1-2.6 2.6H19.1a2.6 2.6 0 0 1-2.6-2.6V27.5Z" fill="#f3eefb" opacity=".82" />
      <path d="M20.5 31.5h7M20.5 34.6h4.6" stroke="#b2a4d4" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M24 17.5l1 2.3 2.3 1-2.3 1-1 2.3-1-2.3-2.3-1 2.3-1 1-2.3Z" fill="#e2c98f" />
      <circle cx="33.5" cy="16" r="1.3" fill="#c9bce9" />
      <circle cx="14" cy="18" r="1" fill="#c9bce9" />
    </svg>
  )
}

/** 锁图标：仅自己看。 */
export function LockIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="10.5" width="14" height="10" rx="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.4 10.5V8a3.6 3.6 0 0 1 7.2 0v2.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="15.4" r="1.3" fill="currentColor" />
    </svg>
  )
}

interface SoftDialogProps {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
}

/** 通用温柔弹窗：居中、遮罩、胶囊动作区；点击遮罩关闭。 */
export function SoftDialog({ title, onClose, children, className = '' }: SoftDialogProps) {
  return (
    <div className="soft-dialog-backdrop" onClick={onClose}>
      <section
        className={`soft-dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </section>
    </div>
  )
}

/** 「放进树洞漂流」解释确认框。 */
export function DriftConfirmDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const { t } = useI18n()
  const title = t('匿名放进树洞漂流？')
  return (
    <SoftDialog title={title} onClose={onCancel} className="drift-confirm">
      <span className="drift-dialog-icon" aria-hidden="true"><BottleIcon size={52} /></span>
      <h3 className="soft-dialog-title">{title}</h3>
      <p className="soft-dialog-copy">
        {t('系统将自动生成随机治愈昵称并隐藏你的身份，仅公开这段心情文字供大家送出抱抱，你可随时在树洞页面中撤回。')}
      </p>
      <div className="soft-dialog-actions">
        <button type="button" className="soft-btn soft-btn--ghost" onClick={onCancel}>{t('取消')}</button>
        <button type="button" className="soft-btn soft-btn--primary" onClick={onConfirm}>{t('确认漂流')}</button>
      </div>
    </SoftDialog>
  )
}

/** 轻提示：整条可点击（用于「去树洞看看 ➔」跳转）。 */
export function ToastNotice({ text, onClick }: { text: string; onClick?: () => void }) {
  if (onClick) {
    return (
      <button type="button" className="mood-toast is-action" role="status" onClick={onClick}>
        {text}
      </button>
    )
  }
  return <p className="mood-toast" role="status" aria-live="polite">{text}</p>
}
