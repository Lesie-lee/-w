/**
 * 「发个小表情」面板数据：真实 Emoji 视觉 + 短标签 + 小W专属接纳回应。
 * 纯本地数据与预置短句，不调用任何后端接口，不修改文字对话主流程。
 * 回应原则：简短、温和、不讲道理，符合小W树洞陪伴人设。
 */
export interface QuickSticker {
  key: string
  emoji: string
  label: string
  /** 贴纸气泡里的短句（兼容既有行为） */
  text: string
  /** 小W专属接纳回应 */
  reply: string
}

export const QUICK_STICKERS: QuickSticker[] = [
  {
    key: 'hug',
    emoji: '🫂',
    label: '求抱抱',
    text: '求抱抱，可以吗？',
    reply: '先抱一下，不用急着把话说完整。你愿意把这个表情发给我，我就已经很开心了。',
  },
  {
    key: 'sigh',
    emoji: '😮‍💨',
    label: '叹口气',
    text: '想先叹口气……',
    reply: '听见了这口气。慢慢呼出来，剩下的我先帮你听着。',
  },
  {
    key: 'battery',
    emoji: '🔋',
    label: '电量耗尽',
    text: '电量耗尽了，想先歇一会儿。',
    reply: '没电就没电吧，先别硬撑。这里不用充电，歇着就好。',
  },
  {
    key: 'messy',
    emoji: '🌀',
    label: '脑袋乱乱',
    text: '脑袋乱乱的，理不清……',
    reply: '乱一点也没关系呀。我们不用现在就把它理清楚。',
  },
  {
    key: 'blanket',
    emoji: '🛏️',
    label: '躲进被窝',
    text: '想躲进被窝里……',
    reply: '被窝里安全的话，就先待一会儿。我就在旁边，不出声。',
  },
  {
    key: 'thanks',
    emoji: '🙏',
    label: '谢谢你',
    text: '谢谢你，小W。',
    reply: '也谢谢你愿意告诉我。这样轻轻的一下，其实很珍贵。',
  },
]

export function findQuickSticker(key: string): QuickSticker | undefined {
  return QUICK_STICKERS.find((item) => item.key === key)
}
