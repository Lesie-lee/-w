import { describe, expect, it } from 'vitest'
import {
  DEVICE_UID_KEY,
  adoptDeviceUid,
  createDeviceUid,
  isValidDeviceUid,
  loadOrCreateDeviceUid,
  normalizeRecoveryCode,
} from './deviceIdentity'

const fixedBytes = () => new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])

describe('匿名建档 / device identity', () => {
  it('mints a high-entropy dw_<32hex> id', () => {
    const uid = createDeviceUid(fixedBytes)
    expect(uid).toBe('dw_000102030405060708090a0b0c0d0e0f')
    expect(isValidDeviceUid(uid)).toBe(true)
  })

  it('mints distinct ids from distinct entropy', () => {
    const a = createDeviceUid(() => new Uint8Array(16).fill(1))
    const b = createDeviceUid(() => new Uint8Array(16).fill(2))
    expect(a).not.toBe(b)
    expect(isValidDeviceUid(a) && isValidDeviceUid(b)).toBe(true)
  })

  it('persists the id and reuses it on next load (silent onboarding)', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }
    const first = loadOrCreateDeviceUid(storage, storage, fixedBytes)
    const second = loadOrCreateDeviceUid(storage, storage, fixedBytes)
    expect(first).toBe(second)
    expect(store.get(DEVICE_UID_KEY)).toBe(first)
  })

  it('replaces a corrupt stored id instead of reusing it', () => {
    const store = new Map<string, string>([[DEVICE_UID_KEY, 'garbage']])
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }
    const uid = loadOrCreateDeviceUid(storage, storage, fixedBytes)
    expect(uid).toBe('dw_000102030405060708090a0b0c0d0e0f')
    expect(isValidDeviceUid(uid)).toBe(true)
  })

  it('normalises a pasted recovery code (trim / lowercase / separators)', () => {
    const raw = '  DW-0001-0203-0405-0607-0809-0A0B-0C0D-0E0F  '
    expect(normalizeRecoveryCode(raw)).toBe('dw_000102030405060708090a0b0c0d0e0f')
  })

  it('adopts a valid recovery code and rejects invalid ones', () => {
    const store = new Map<string, string>()
    const writer = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
    const adopted = adoptDeviceUid('dw_abcdef0123456789abcdef0123456789', writer)
    expect(adopted).toBe('dw_abcdef0123456789abcdef0123456789')
    expect(store.get(DEVICE_UID_KEY)).toBe(adopted)
    expect(adoptDeviceUid('not-a-code', writer)).toBeNull()
  })
})
