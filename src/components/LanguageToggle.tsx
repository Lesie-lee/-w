import { useI18n } from '../lib/i18n'

/**
 * 纯增量语言切换胶囊：中文态显示 EN，英文态显示 中。
 * 无刷新切换；固定在 phone-frame 右上角安全区，不参与任何业务逻辑。
 */
export function LanguageToggle() {
  const { lang, toggleLang } = useI18n()
  const label = lang === 'zh' ? 'Switch to English' : 'Switch to Chinese'
  return (
    <button
      type="button"
      className={`language-toggle language-toggle--${lang}`}
      aria-label={label}
      title={label}
      onClick={toggleLang}
    >
      {lang === 'zh' ? 'EN' : '中'}
    </button>
  )
}
