/**
 * Anonymous, zero-friction device identity.
 *
 * No login wall: on first open the app silently mints a high-entropy anonymous
 * id and persists it locally. The id itself doubles as the recovery code a
 * user can copy on device A and paste on device B to regain the same cloud
 * profile. Storage failures degrade silently so onboarding never blocks.
 */

export const DEVICE_UID_KEY = 'xiaow.deviceUid.v1'
export const DEVICE_UID_PATTERN = /^dw_[a-f0-9]{32}$/

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'getItem' | 'setItem'>

function storageOrNull(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Mint a fresh 128-bit anonymous id: `dw_` + 32 lowercase hex chars. */
export function createDeviceUid(random: () => Uint8Array = defaultRandom): string {
  const bytes = random()
  return `dw_${hex(bytes)}`
}

function defaultRandom(): Uint8Array {
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

export function isValidDeviceUid(value: unknown): value is string {
  return typeof value === 'string' && DEVICE_UID_PATTERN.test(value)
}

/** Normalise a pasted recovery code: trim, lowercase, ignore all separators. */
export function normalizeRecoveryCode(input: string): string {
  const cleaned = input.trim().toLowerCase()
  if (cleaned.startsWith('dw')) {
    const hex = cleaned.slice(2).replace(/[\s_-]/g, '')
    if (/^[0-9a-f]{32}$/.test(hex)) return `dw_${hex}`
  }
  return cleaned.replace(/[\s-]/g, '')
}

/**
 * Load the anonymous id, minting + persisting one on first use.
 * An invalid/corrupt stored value is replaced with a fresh id.
 */
export function loadOrCreateDeviceUid(
  reader: Reader | null = storageOrNull(),
  writer: Writer | null = reader as Writer | null,
  random: () => Uint8Array = defaultRandom,
): string {
  let existing: string | null = null
  try {
    existing = reader ? reader.getItem(DEVICE_UID_KEY) : null
  } catch {
    existing = null
  }
  if (isValidDeviceUid(existing)) return existing

  const created = createDeviceUid(random)
  try {
    writer?.setItem(DEVICE_UID_KEY, created)
  } catch {
    // Silent: the in-memory id still works for this session.
  }
  return created
}

/** Adopt a recovery code as this device's id (persist), returning the normalised id or null. */
export function adoptDeviceUid(input: string, writer: Writer | null = storageOrNull()): string | null {
  const normalised = normalizeRecoveryCode(input)
  if (!isValidDeviceUid(normalised)) return null
  try {
    writer?.setItem(DEVICE_UID_KEY, normalised)
  } catch {
    // Silent: caller still receives the id to use in-memory.
  }
  return normalised
}
