/**
 * 对话模式定义（纯前端）。
 * mode 标识随请求上下文发送：云函数仅对 'voice' 做特殊处理，
 * 'hug' / 'sort' 会安全走普通提示词，不改动后端。
 */
export type ChatMode = 'hug' | 'sort'

export interface ChatModeOption {
  value: ChatMode
  label: string
  hint: string
  instruction: string
}

export const CHAT_MODES: readonly ChatModeOption[] = [
  {
    value: 'hug',
    label: '只想被抱抱',
    hint: '先接住情绪，不急着讲道理',
    instruction:
      '请用温柔接纳的方式回应：先命名并接住对方此刻的情绪，给予安稳、不评判的陪伴；不要强行灌输大道理或说教，也不要急着给出建议。',
  },
  {
    value: 'sort',
    label: '帮我理理头绪',
    hint: '温和梳理，慢慢拆解',
    instruction:
      '请温和引导对方梳理混乱的思绪：用简明的小步骤或低压力的问题帮助拆解，允许停顿和不确定；保持耐心，不说教，不替对方下结论。',
  },
] as const

export const DEFAULT_CHAT_MODE: ChatMode = 'hug'

export function chatModeInstruction(mode: ChatMode): string {
  return CHAT_MODES.find((item) => item.value === mode)?.instruction ?? CHAT_MODES[0].instruction
}
