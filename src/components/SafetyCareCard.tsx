interface SafetyCareCardProps {
  open: boolean
  onClose: () => void
}

/** 克制的安全关怀卡：内联于对话区，不遮挡、不打断正常使用。 */
export function SafetyCareCard({ open, onClose }: SafetyCareCardProps) {
  if (!open) return null
  return (
    <div className="safety-care-card" role="note" aria-label="安全关怀提示">
      <div className="safety-care-head">
        <span className="safety-care-icon" aria-hidden="true">♡</span>
        <strong>你此刻的安全，比什么都重要</strong>
        <button type="button" className="safety-care-close" aria-label="关闭安全提示" onClick={onClose}>
          ×
        </button>
      </div>
      <p className="safety-care-lead">
        如果此刻很难熬，请记得：小W 是陪伴你的伙伴，不能替代专业医疗帮助。你值得被真实的人认真接住。
      </p>
      <ul className="safety-care-hotlines">
        <li>24 小时免费心理援助热线：<a href="tel:4001619995">400-161-9995</a></li>
        <li>心理援助热线：<a href="tel:8008101117">800-810-1117</a></li>
      </ul>
      <p className="safety-care-foot">
        如果方便，也请联系一位你信任的人，请他们陪你待一会儿。你不需要独自撑着。
      </p>
    </div>
  )
}
