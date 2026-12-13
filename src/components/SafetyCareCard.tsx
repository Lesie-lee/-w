import { openBreathing } from '../lib/wellness'
import { useI18n } from '../lib/i18n'

interface SafetyCareCardProps {
  open: boolean
  onClose: () => void
}

/**
 * 紧急安全守护卡片（Trust & Safety 护栏）
 * - 命中高危词后常驻对话区顶部，醒目但温暖，不阻断发送。
 * - 提供 12356 全国统一心理援助热线、120/110 紧急求助提示。
 * - 「进入呼吸安抚」快捷按钮 → 打开沉浸式呼吸浮层。
 */
export function SafetyCareCard({ open, onClose }: SafetyCareCardProps) {
  const { t } = useI18n()
  if (!open) return null
  return (
    <div className="safety-care-card" role="note" aria-label={t('紧急安全守护')}>
      <div className="safety-care-head">
        <span className="safety-care-icon" aria-hidden="true">♡</span>
        <strong>{t('你此刻的安全，比什么都重要')}</strong>
        <button type="button" className="safety-care-close" aria-label={t('关闭安全提示')} onClick={onClose}>
          ×
        </button>
      </div>
      <p className="safety-care-lead">
        {t('如果此刻很难熬，请记得：小W 是陪伴你的伙伴，不能替代专业医疗帮助。你值得被真实的人认真接住。')}
      </p>
      <ul className="safety-care-hotlines">
        <li>
          {t('全国统一心理援助热线：')}
          <a href="tel:12356">12356</a>
        </li>
        <li>{t('紧急求助：')}<a href="tel:120">120</a>{t('（急救）')} / <a href="tel:110">110</a>{t('（警察）')}</li>
        <li>{t('24 小时免费心理援助：')}<a href="tel:4001619995">400-161-9995</a> / <a href="tel:8008101117">800-810-1117</a></li>
      </ul>
      <div className="safety-care-actions">
        <button type="button" className="safety-care-breathe" onClick={() => openBreathing()}>
          {t('进入呼吸安抚')}
        </button>
      </div>
      <p className="safety-care-foot">
        {t('如果方便，也请联系一位你信任的人，请他们陪你待一会儿。你不需要独自撑着。')}
      </p>
    </div>
  )
}
