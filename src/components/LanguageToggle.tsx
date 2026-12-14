import type { KeyboardEvent } from 'react'
import { useI18n } from '../lib/i18n'

/**
 * 主流分段滑动胶囊：[🌐 中 | EN]。
 * 激活段为奶油白圆角高亮滑块 + 柔和微阴影，未激活段为低饱和灰紫，
 * 平滑过渡。键盘可 Tab 到任一段并用 Enter/Space 切换，或用 ←/→ 方向键切换。
 * 固定在 phone-frame 右上角安全区；不参与任何业务逻辑，仅写 i18n 语言偏好。
 */
export function LanguageToggle() {
  const { lang, setLang, t } = useI18n()

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      setLang('zh')
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      setLang('en')
    }
  }

  return (
    <div
      className={`lang-segment lang-segment--${lang}`}
      role="group"
      aria-label={t('语言切换')}
      onKeyDown={onKeyDown}
    >
      <span className="lang-segment__globe" aria-hidden="true">🌐</span>
      <span className="lang-segment__track">
        <span className="lang-segment__thumb" aria-hidden="true" />
        <button
          type="button"
          className={`lang-segment__opt lang-segment__opt--zh${lang === 'zh' ? ' is-active' : ''}`}
          aria-pressed={lang === 'zh'}
          aria-label={t('切换到中文')}
          onClick={() => setLang('zh')}
        >
          中
        </button>
        <button
          type="button"
          className={`lang-segment__opt lang-segment__opt--en${lang === 'en' ? ' is-active' : ''}`}
          aria-pressed={lang === 'en'}
          aria-label={t('切换到英文')}
          onClick={() => setLang('en')}
        >
          EN
        </button>
      </span>
    </div>
  )
}
