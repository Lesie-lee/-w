interface StickerBubbleProps {
  emoji: string
  label: string
  text: string
}

/** 用户发出的轻贴纸气泡：真实 Emoji + 短标签 + 一句短话。纯展示，无交互副作用。 */
export function StickerBubble({ emoji, label, text }: StickerBubbleProps) {
  return (
    <div className="quick-sticker-bubble" data-sticker-label={label}>
      <span className="quick-sticker-bubble__emoji" aria-hidden="true">{emoji}</span>
      <span className="quick-sticker-bubble__meta">
        <span className="quick-sticker-bubble__label">{label}</span>
        <span className="quick-sticker-bubble__text">{text}</span>
      </span>
    </div>
  )
}
