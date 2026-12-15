import { XiaoWAvatar } from './XiaoWAvatar'
import { useI18n } from '../lib/i18n'

interface MoodSupportCardProps {
  /** 依据当前情绪给出的温柔引导文案 */
  line: string
  /** 可选：点击「立即呼吸放松」→ 打开沉浸式呼吸安抚浮层（Step 37 起首页不再挂载浮层，通常省略） */
  onBreathe?: () => void
  /** 点击「稍后再说」→ 关闭卡片 */
  onDismiss: () => void
}

/**
 * 小W 情绪疏导卡片（纯前端弹层）
 * 仅在记录偏负向情绪后平滑弹出，提供呼吸放松引导与「稍后再说」退出路径。
 * 不使用 position:fixed 与遮罩，避免遮挡底部导航与既有按钮。
 */
export function MoodSupportCard({ line, onBreathe, onDismiss }: MoodSupportCardProps) {
  const { t } = useI18n()
  return (
    <section className="mood-support-card" role="dialog" aria-modal="false" aria-label={t('小W情绪疏导')}>
      <div className="mood-support-head" aria-hidden="true">
        <XiaoWAvatar mood="empathy" size={46} />
        <span className="mood-support-heart">♥</span>
      </div>
      <p className="mood-support-lead">{line}</p>
      <div className="mood-support-actions">
        {onBreathe && (
          <button type="button" className="mood-support-primary" onClick={onBreathe}>
            {t('立即呼吸放松')}
          </button>
        )}
        <button type="button" className="mood-support-dismiss" onClick={onDismiss}>
          {t('稍后再说')}
        </button>
      </div>
    </section>
  )
}
