import type { ChatStickerKey } from './chatStickers'

/** 小W 的安抚动作：抱抱 / 摸摸头 / 递热茶 / 轻轻晃动安抚。 */
export type BuddyAction = 'none' | 'hug' | 'pat' | 'tea' | 'comfort'

const HIGH_RISK = /不想活|自杀|伤害自己|结束生命|活不下去/

/**
 * 根据对话语气与表情标签决定小W的动作。
 * 高风险情绪不做可爱动作，优先把空间留给求助建议。
 */
export function classifyBuddyAction(text: string, sticker?: ChatStickerKey | null): BuddyAction {
  if (HIGH_RISK.test(text)) return 'none'
  if (sticker === 'hug') return 'hug'
  if (sticker === 'pat') return 'pat'
  if (sticker === 'tea') return 'tea'
  if (sticker === 'sun') return 'comfort'

  if (/抱抱|抱一下|抱紧|贴贴|安慰/.test(text)) return 'hug'
  if (/委屈|难过|伤心|哭|摸摸头|被听见/.test(text)) return 'pat'
  if (/累|疲惫|困|倦|电量耗尽|歇/.test(text)) return 'tea'
  if (/焦虑|紧张|担心|压力|心里乱|放空/.test(text)) return 'comfort'
  return 'none'
}
