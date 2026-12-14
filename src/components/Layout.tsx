import type { ReactNode } from 'react'
import type { Route } from '../types'
import { useI18n } from '../lib/i18n'
import { XiaoWAvatar } from './XiaoWAvatar'
import { FloatingMascot } from './FloatingMascot'
import { LanguageToggle } from './LanguageToggle'

type NavItem = { key: Route; label: string; aria: string; icon: ReactNode }

const navIcon = (path: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={path} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const NAV: NavItem[] = [
  { key: 'mood', label: '今日心情', aria: '今日心情', icon: navIcon('M12 20.5c6-3.2 8.5-7 8.5-11A4.5 4.5 0 0 0 12 6.3a4.5 4.5 0 0 0-8.5 3.2c0 4 2.5 7.8 8.5 11Z') },
  { key: 'history', label: '历史记录', aria: '心情历史', icon: navIcon('M4 5.5h16v14.5H4zM4 10h16M9 3v4M15 3v4') },
  { key: 'companion', label: 'AI陪伴', aria: 'AI 陪伴', icon: navIcon('M20 12a7.5 7.5 0 0 1-10.6 6.8L4 20l1.2-5.4A7.5 7.5 0 1 1 20 12Z') },
  { key: 'author', label: '找作者聊聊吧', aria: '找作者聊聊吧', icon: navIcon('M4 5.5h16v13H4zM4 7l8 6 8-6') },
]

interface LayoutProps {
  route: Route
  onNavigate: (route: Route) => void
  children: ReactNode
}

export function Layout({ route, onNavigate, children }: LayoutProps) {
  // 陪伴页（页面内摸摸头小W）与历史页（顶部探头小云朵）均已有专属形象，
  // 不再挂载右下角悬浮小云朵，避免角色重复。
  const MASCOT_ROUTES: Route[] = ['mood', 'author']
  const { t, lang } = useI18n()
  return (
    <div className="app-shell">
      {MASCOT_ROUTES.includes(route) && <FloatingMascot route={route} />}
      <div className={`phone-frame ${route === 'author' ? 'phone-frame--author' : ''}`}>
        <LanguageToggle />
        {route === 'voice' || route === 'mood' || route === 'history' ? null : route === 'companion' || route === 'author' ? (
          <header className="app-bar chat-app-bar">
            <span className="chat-top-icon chat-top-icon--message" aria-hidden="true">
              {route === 'author' ? (
                <svg viewBox="0 0 24 24">
                  <path d="M4 5.5h16v13H4zM4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24">
                  <path d="M12 3c5 0 8.5 3.4 8.5 7.8 0 4.3-3.5 7.7-8.5 7.7-1 0-2-.1-2.9-.4L4 20l1.4-4.2A7.4 7.4 0 0 1 3.5 10.8C3.5 6.4 7 3 12 3Z" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                  <circle cx="8.5" cy="11" r="1" fill="currentColor" />
                  <circle cx="12" cy="11" r="1" fill="currentColor" />
                  <circle cx="15.5" cy="11" r="1" fill="currentColor" />
                </svg>
              )}
            </span>
            <span className="chat-top-title">{route === 'author' ? 'Letter' : lang === 'en' ? 'Chat' : t('小W')}</span>
            <button
              type="button"
              className="chat-top-icon chat-top-icon--grid"
              aria-label={t(route === 'author' ? '写留言' : '开始聊天')}
              onClick={() => document.getElementById(route === 'author' ? 'author-input' : 'chat-input')?.focus()}
            >
              {route === 'author' ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4" y="4" width="6.4" height="6.4" rx="1.8" />
                  <rect x="13.6" y="4" width="6.4" height="6.4" rx="1.8" />
                  <rect x="4" y="13.6" width="6.4" height="6.4" rx="1.8" />
                  <rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.8" />
                </svg>
              )}
            </button>
          </header>
        ) : (
          <header className="app-bar">
            <div className="app-bar-brand">
              <span className="brand-mark" aria-hidden="true">W</span>
              <span className="brand-copy">
                <strong>{t('小W XiaoW')}</strong>
                <small>{t('心情记录与 AI 陪伴')}</small>
              </span>
            </div>
            <span className="app-bar-actions" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </span>
          </header>
        )}

        <main
          className={
            route === 'voice'
              ? 'main main--voice'
              : route === 'companion'
                ? 'main main--chat'
                : route === 'author'
                  ? 'main main--author'
                : route === 'mood'
                ? 'main main--home'
                : route === 'history'
                  ? 'main main--history'
                  : 'main'
          }
          id="main"
        >
          {children}
        </main>

        <div className={`global-pet global-pet--${route}`} aria-hidden="true">
          <XiaoWAvatar size={46} mood="idle" variant="pet" />
        </div>

        {route === 'voice' || route === 'author' ? null : (
          <button
            type="button"
            className={route === 'history' ? 'privacy-corner privacy-corner--history' : 'privacy-corner'}
            onClick={() => onNavigate('privacy')}
          >
            {t('隐私说明')}
          </button>
        )}

        {route === 'voice' ? null : (
        <nav className={route === 'mood' ? 'bottom-nav bottom-nav--home' : 'bottom-nav'} aria-label={t('主导航')}>
          {NAV.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item ${route === item.key ? 'is-active' : ''}`}
              aria-label={t(item.aria)}
              aria-current={route === item.key ? 'page' : undefined}
              onClick={() => onNavigate(item.key)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="nav-label">{t(item.label)}</span>
            </button>
          ))}
        </nav>
        )}
      </div>
    </div>
  )
}
