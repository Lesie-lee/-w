/**
 * 跨天轻量记忆胶囊（纯本地 localStorage）。
 * 仅存一句不超过 25 字的关键词摘要 + 时间戳，不上传、不关联身份。
 * 存储失败时静默降级，绝不影响对话主流程。
 */
const STORAGE_KEY = 'xiaow:memory-capsule'
const SIX_HOURS_MS = 6 * 60 * 60 * 1000
const MAX_SUMMARY = 25

export interface MemoryCapsule {
  summary: string
  savedAt: number
}

interface Reader {
  getItem(key: string): string | null
}
interface Writer extends Reader {
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function clampSummary(text: string): string {
  const chars = Array.from(text.trim())
  return chars.length > MAX_SUMMARY ? `${chars.slice(0, MAX_SUMMARY).join('')}…` : chars.join('')
}

const TOPIC_RULES: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /不想活|自杀|伤害自己|结束生命|活不下去/, label: '很难熬的时刻' },
  { pattern: /焦虑|紧张|担心|压力|慌/, label: '有些焦虑和压力' },
  { pattern: /难过|伤心|委屈|失落|哭|低落/, label: '心里有点难过' },
  { pattern: /累|疲惫|困|倦|电量耗尽|撑不住/, label: '最近有些疲惫' },
  { pattern: /失眠|睡不着|熬夜|睡不好/, label: '夜里睡不踏实' },
  { pattern: /开心|高兴|愉快|顺利|小确幸|幸福/, label: '一些小确幸' },
  { pattern: /生气|愤怒|烦|讨厌|吐槽/, label: '有点烦心的事' },
  { pattern: /孤独|孤单|没人|一个人/, label: '有些孤单的感觉' },
  { pattern: /工作|上班|加班|老板|同事/, label: '工作上的事' },
  { pattern: /学习|考试|作业|学校/, label: '学习上的事' },
  { pattern: /家人|父母|朋友|对象|恋爱|感情/, label: '身边人的事' },
]

/** 从最近的用户发言里提取一句 ≤25 字的主题摘要（纯本地规则，不调用 AI）。 */
export function extractSummary(texts: string[]): string {
  const joined = texts.slice(-6).join(' ').replace(/\s+/g, '')
  if (!joined) return ''
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(joined)) return clampSummary(rule.label)
  }
  const last = texts.filter((text) => text.trim()).slice(-1)[0] ?? joined
  return clampSummary(last.slice(0, MAX_SUMMARY)) || ''
}

export function loadCapsule(reader: Reader | null = storage()): MemoryCapsule | null {
  if (!reader) return null
  try {
    const raw = reader.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    const item = parsed as Record<string, unknown>
    if (typeof item.summary !== 'string' || !item.summary) return null
    if (typeof item.savedAt !== 'number' || !Number.isFinite(item.savedAt)) return null
    return { summary: clampSummary(item.summary), savedAt: item.savedAt }
  } catch {
    return null
  }
}

/** ≥2 轮有效对话后写入；摘要为空则跳过。 */
export function saveCapsule(
  texts: string[],
  now: number = Date.now(),
  writer: Writer | null = storage(),
): MemoryCapsule | null {
  if (!writer || texts.filter((text) => text.trim()).length < 2) return null
  const summary = extractSummary(texts)
  if (!summary) return null
  const capsule: MemoryCapsule = { summary, savedAt: now }
  try {
    writer.setItem(STORAGE_KEY, JSON.stringify(capsule))
    return capsule
  } catch {
    return null
  }
}

export function clearCapsule(writer: Writer | null = storage()): void {
  if (!writer) return
  try {
    writer.removeItem(STORAGE_KEY)
  } catch {
    // 静默失败
  }
}

/** 间隔超过 6 小时或跨天（自然日不同）才在开场白带出。 */
export function isDueForRecall(capsule: MemoryCapsule, now: number = Date.now()): boolean {
  if (!capsule || !capsule.summary) return false
  const elapsed = now - capsule.savedAt
  if (elapsed > SIX_HOURS_MS) return true
  if (elapsed < 0) return false
  const savedDate = new Date(capsule.savedAt)
  const nowDate = new Date(now)
  return savedDate.getFullYear() !== nowDate.getFullYear()
    || savedDate.getMonth() !== nowDate.getMonth()
    || savedDate.getDate() !== nowDate.getDate()
}

/** 基于记忆生成温和开场白；无记忆或时间未到时返回 null，由调用方沿用原问候。 */
export function greetingWithMemory(capsule: MemoryCapsule | null, now: number = Date.now()): string | null {
  if (!capsule || !isDueForRecall(capsule, now)) return null
  return `上次你提到「${capsule.summary}」，这些日子过得还好吗？我还在，慢慢说就好。`
}
