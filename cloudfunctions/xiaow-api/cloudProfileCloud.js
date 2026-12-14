'use strict'

/**
 * Anonymous cloud profile store for the zero-friction data substrate.
 *
 * One row per high-entropy anonymous device_uid. The snapshot is a versioned
 * JSON envelope (mood entries / warm moments / session capsule) maintained by
 * the client; this service only validates, stores and returns it verbatim.
 *
 * Access is exclusively through the xiaow-api cloud function using the
 * CloudBase service role, which bypasses RLS - exactly the same model as the
 * existing `author_inbox` table. No auth/login is required from the user.
 */

const DEVICE_UID_PATTERN = /^dw_[a-f0-9]{32}$/
const TABLE = 'xiaow_cloud_profile'
const MAX_SNAPSHOT_BYTES = 256 * 1024

function assertOk(result, fallbackMessage) {
  if (result && result.error) {
    const error = new Error(fallbackMessage)
    error.status = 500
    error.code = 'DB_ERROR'
    error.internalError = result.error
    throw error
  }
  return result
}

function validateDeviceUid(deviceUid) {
  if (typeof deviceUid !== 'string' || !DEVICE_UID_PATTERN.test(deviceUid)) {
    const error = new Error('匿名设备标识不正确。')
    error.status = 400
    error.code = 'INVALID_DEVICE_UID'
    throw error
  }
  return deviceUid
}

function validateSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    const error = new Error('数据快照格式不正确。')
    error.status = 400
    error.code = 'INVALID_SNAPSHOT'
    throw error
  }
  if (snapshot.version !== 1) {
    const error = new Error('数据快照版本不受支持。')
    error.status = 400
    error.code = 'UNSUPPORTED_SNAPSHOT_VERSION'
    throw error
  }
  if (!Array.isArray(snapshot.entries) || !Array.isArray(snapshot.warmMoments)) {
    const error = new Error('数据快照内容不完整。')
    error.status = 400
    error.code = 'INVALID_SNAPSHOT'
    throw error
  }
  let encoded
  try {
    encoded = JSON.stringify(snapshot)
  } catch {
    const error = new Error('数据快照无法序列化。')
    error.status = 400
    error.code = 'INVALID_SNAPSHOT'
    throw error
  }
  if (Buffer.byteLength(encoded, 'utf8') > MAX_SNAPSHOT_BYTES) {
    const error = new Error('数据快照超出容量上限。')
    error.status = 413
    error.code = 'SNAPSHOT_TOO_LARGE'
    throw error
  }
  return snapshot
}

function createCloudProfileService(rdb, options = {}) {
  const logger = options.logger || console

  async function get(deviceUid) {
    const uid = validateDeviceUid(deviceUid)
    const result = assertOk(
      await rdb.from(TABLE).select('snapshot,updated_at').eq('device_uid', uid).limit(1),
      '读取云端数据失败。',
    )
    const row = result.data && result.data[0]
    if (!row) return null
    return { snapshot: row.snapshot || null, updatedAt: row.updated_at || null }
  }

  async function upsert(deviceUid, snapshot) {
    const uid = validateDeviceUid(deviceUid)
    const safe = validateSnapshot(snapshot)
    assertOk(
      await rdb.rpc('upsert_cloud_profile', {
        p_device_uid: uid,
        p_snapshot: safe,
      }),
      '保存云端数据失败。',
    )
    const now = new Date().toISOString()
    if (logger && typeof logger.info === 'function') {
      logger.info('cloud_profile_upsert', { deviceUid: uid, entries: safe.entries.length })
    }
    return { ok: true, updatedAt: now }
  }

  return { get, upsert }
}

module.exports = { createCloudProfileService, DEVICE_UID_PATTERN, MAX_SNAPSHOT_BYTES }
