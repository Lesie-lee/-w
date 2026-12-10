/**
 * 作者后台「AI 拟草稿协同」逻辑（纯前端）。
 *
 * 边界：
 * - 复用现有 /chat 对话接口与云函数固定的小W树洞人设，不新增后端路由、不碰鉴权。
 * - 本模块只生成文本草稿，绝不发送任何对外回复；发送始终由作者手动点击触发。
 * - 不读取、不修改任何数据库内容；上下文仅来自当前已加载的会话详情。
 */
import { sendChat } from './aiProvider'
import type { AuthorInboxMessage } from './authorInbox'

/** 生成草稿时保留的最近访客留言条数，避免上下文过长。 */
const MAX_CONTEXT_MESSAGES = 6

/**
 * 把会话消息整理成「访客留言内容 + 情绪背景」的 AI 指令。
 * 只取访客（user）消息作为上下文；作者已发内容不进入草稿请求。
 */
export function buildDraftInstruction(messages: AuthorInboxMessage[]): string {
  const visitorTexts = messages
    .filter((message) => message.role === 'user')
    .slice(-MAX_CONTEXT_MESSAGES)
    .map((message) => message.content.trim())
    .filter(Boolean)

  const background = visitorTexts.length
    ? visitorTexts.map((text, index) => `${index + 1}. ${text}`).join('\n')
    : '（访客尚无具体留言内容，请仅给出一段温和的通用开场文本。）'

  return [
    '请帮助作者小W起草一封回复访客的回信草稿，供作者审阅后手动发送。',
    '要求：温和、克制、非说教，符合小W树洞陪伴人设；先接住对方情绪，不急着讲道理或下结论；篇幅控制在 80 到 150 字之间。',
    '只输出回信正文本身，不要标题、不要解释、不要表情标签。',
    '',
    '这位访客的留言内容与情绪背景：',
    background,
  ].join('\n')
}

export interface DraftResult {
  text: string
  source: 'mock' | 'http'
}

/**
 * 生成共情回信草稿。返回值由调用方填入输入框，绝不自动发送。
 * signal 用于在切换会话/取消时中止请求。
 */
export async function generateEmpathyDraft(
  messages: AuthorInboxMessage[],
  signal?: AbortSignal,
): Promise<DraftResult> {
  const instruction = buildDraftInstruction(messages)
  const result = await sendChat(
    [{ id: 'draft-context', role: 'user', content: instruction, createdAt: new Date().toISOString() }],
    signal,
  )
  return { text: result.reply.trim(), source: result.source }
}
