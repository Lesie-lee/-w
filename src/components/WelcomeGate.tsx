import { useEffect, useState, type ReactNode } from 'react'
import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'
import './WelcomeGate.css'

const SESSION_KEY = 'xiaow:welcome-entered'
const ADMIN_HASH = '#/author-admin'

function isAdminEntry(): boolean {
  try {
    return window.location.hash.includes(ADMIN_HASH)
  } catch {
    return false
  }
}

function hasEnteredThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    // sessionStorage 不可用时安全降级：视为未进入，由内存状态接管本次展示。
    return false
  }
}

function markEnteredThisSession(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, '1')
  } catch {
    // sessionStorage 不可用时静默失败，不影响原有产品启动。
  }
}

interface WelcomeGateProps {
  children: ReactNode
}

/**
 * 独立启动欢迎页覆盖层。
 * 原有应用始终作为 children 挂载，欢迎页关闭时只移除覆盖层，
 * 因此不会重建 App、路由或任何页面状态。
 */
export function WelcomeGate({ children }: WelcomeGateProps) {
  const { t } = useI18n()
  const [visible, setVisible] = useState<boolean>(
    () => !isAdminEntry() && !hasEnteredThisSession(),
  )

  useEffect(() => {
    if (!visible) return
    const onHashChange = () => {
      if (isAdminEntry()) setVisible(false)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [visible])

  const enter = () => {
    markEnteredThisSession()
    setVisible(false)
  }

  return (
    <>
      {children}
      {visible && (
        <div className="welcome-gate" role="dialog" aria-modal="true" aria-label={t('欢迎进入小W')}>
          <div className="welcome-gate__stars" aria-hidden="true" />
          <div className="welcome-gate__stars welcome-gate__stars--drift" aria-hidden="true" />
          <div className="welcome-gate__meteor" aria-hidden="true" />

          <div className="welcome-gate__content">
            <div className="welcome-gate__halo" aria-hidden="true" />
            <div className="welcome-gate__mascot">
              <XiaoWAvatar size={172} mood="happy" title="小W" />
            </div>

            <h1 className="welcome-gate__title">{t('你好，我是小W。今天过得怎么样？')}</h1>
            <p className="welcome-gate__subtitle">
              {t('开心也好，难过也好，这里始终有一个愿意倾听你的伙伴。')}
            </p>

            <button type="button" className="welcome-gate__enter" onClick={enter}>
              {t('进入小W')}
            </button>

            <p className="welcome-gate__footer">{t('一个可以安心表达自己的地方')}</p>
          </div>
        </div>
      )}
    </>
  )
}
