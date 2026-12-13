import { CHAT_MODES, type ChatMode } from '../lib/chatModes'
import { useI18n } from '../lib/i18n'

interface ChatModeSwitchProps {
  value: ChatMode
  onChange: (mode: ChatMode) => void
  disabled?: boolean
}

/** 输入框上方的轻量胶囊切换；只切换请求模式，不触碰对话记录。 */
export function ChatModeSwitch({ value, onChange, disabled }: ChatModeSwitchProps) {
  const { t } = useI18n()
  return (
    <div className="chat-mode-switch" role="group" aria-label={t('对话模式')}>
      {CHAT_MODES.map((item) => {
        const active = value === item.value
        return (
          <button
            key={item.value}
            type="button"
            className={active ? 'chat-mode-pill is-active' : 'chat-mode-pill'}
            aria-pressed={active}
            title={t(item.hint)}
            disabled={disabled}
            onClick={() => onChange(item.value)}
          >
            <span className="chat-mode-dot" aria-hidden="true" />
            {t(item.label)}
          </button>
        )
      })}
    </div>
  )
}
