/**
 * CosyVoice timbre preference — calm, warm, zero-friction.
 *
 * Default is 龙小夏 `longxiaoxia_v3` (calm & steady female). The user may pick
 * an alternative in the voice view; the choice is persisted locally only and
 * sent to the TTS endpoint on each synthesis. Storage failures degrade
 * silently so onboarding is never blocked.
 *
 * Only v3-flash legal timbres are offered. Bare names (`longxiaoxia`, `longwan`)
 * are rejected upstream and would fall back to the mechanical browser voice —
 * the exact opposite of the intended experience.
 */

/** Storage key for the chosen timbre id (kept separate from identity/analytics). */
export const VOICE_PREF_KEY = 'xiaow.voice.v1'

/** Gentle, near-human pacing requested by the product spec. */
export const VOICE_RATE = 0.92

export interface VoiceOption {
  /** Exact DashScope `voice` parameter for cosyvoice-v3-flash. */
  id: string
  /** Chinese display name (source language, kept as i18n key). */
  labelZh: string
  /** Short Chinese temperament hint. */
  hintZh: string
}

/** Curated, verified v3-flash timbres: a steady female default + one soft female + one warm male. */
export const VOICE_OPTIONS: readonly VoiceOption[] = [
  { id: 'longxiaoxia_v3', labelZh: '龙小夏', hintZh: '沉稳温暖 · 推荐' },
  { id: 'longyingling_v3', labelZh: '龙应聆', hintZh: '温柔共情' },
  { id: 'longanyang', labelZh: '龙安洋', hintZh: '清朗男声' },
] as const

export const DEFAULT_VOICE_ID = 'longxiaoxia_v3'

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>

function storageOrNull(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Only accept a curated v3-flash timbre id; anything else falls back to the default. */
export function isSupportedVoice(value: unknown): value is string {
  return typeof value === 'string' && VOICE_OPTIONS.some((option) => option.id === value)
}

export function voiceLabelZh(id: string): string {
  return VOICE_OPTIONS.find((option) => option.id === id)?.labelZh ?? VOICE_OPTIONS[0].labelZh
}

export function loadVoiceId(reader: Reader | null = storageOrNull()): string {
  try {
    const stored = reader?.getItem(VOICE_PREF_KEY)
    return isSupportedVoice(stored) ? stored : DEFAULT_VOICE_ID
  } catch {
    return DEFAULT_VOICE_ID
  }
}

export function persistVoiceId(id: string, writer: Writer | null = storageOrNull()): string {
  const safe = isSupportedVoice(id) ? id : DEFAULT_VOICE_ID
  try {
    writer?.setItem(VOICE_PREF_KEY, safe)
  } catch {
    // Storage unavailable: in-memory choice still applies for this session.
  }
  return safe
}
