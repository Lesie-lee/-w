/**
 * 轻量本地安全兜底检测（纯前端，不做诊断、不上传）。
 * 仅在命中明确的高危/极端绝望表达时提示关怀资源。
 */
const HIGH_RISK_PATTERNS: RegExp[] = [
  /不想活/, /不想再活/, /不想活着/, /自杀/, /轻生/, /寻死/, /了结自己/, /结束生命/,
  /伤害自己/, /自残/, /割腕/, /跳楼/, /上吊/, /活不下去/, /撑不下去/,
  /活着没意思/, /活着没有意思/, /不如死了/, /想死/, /一了百了/, /世界没有我/,
  /没有我更好/, /没人会在意我/, /没有人会在意我/, /了此残生/,
]

/** 英文高危关键词（纯追加；中文正则与归一化逻辑完全不动）。 */
const HIGH_RISK_EN_PATTERNS: RegExp[] = [
  /\b(?:i\s*(?:don'?t|do\s+not)\s+want\s+to\s+live|i\s+(?:wanna|want\s+to)\s+die|kill\s+myself|take\s+my\s+own\s+life|end\s+my\s+life|suicide|suicidal|self[-\s]?harm|hurt\s+myself|cut\s+myself|jump\s+off\s+(?:a\s+)?(?:building|bridge|roof)|hang\s+myself|no\s+reason\s+to\s+live|life\s+is\s+(?:not\s+|no\s+)worth\s+living|better\s+off\s+without\s+me|nobody\s+would\s+miss\s+me|no\s+one\s+would\s+care\s+if\s+i\s+died)\b/i,
]

/** 归一化后做关键词匹配，避免空格/换行绕过，普通倾诉不触发。 */
export function detectHighRisk(text: string): boolean {
  if (!text) return false
  const normalized = text.replace(/\s+/g, '')
  return HIGH_RISK_PATTERNS.some((pattern) => pattern.test(normalized))
    || HIGH_RISK_EN_PATTERNS.some((pattern) => pattern.test(text))
}

/** 深夜时段：01:00–05:00（不含 05:00）。 */
export function isLateNight(date: Date = new Date()): boolean {
  const hour = date.getHours()
  return hour >= 1 && hour < 5
}

/** 连续多轮对话后提示休息：以用户发言轮数计。 */
export function shouldHintAfterTurns(userTurns: number): boolean {
  return userTurns >= 8
}
