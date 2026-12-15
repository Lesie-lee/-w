'use strict'

/**
 * Public "tree hole" drift bottle collection (anonymous).
 *
 * Only the xiaow-api cloud function (service role, RLS bypass) touches the
 * table. The list response strips device_uid so no client can infer ownership
 * of somebody else's bottle; ownership checks happen server-side on recall.
 */

const DEVICE_UID_PATTERN = /^dw_[a-f0-9]{32}$/
const TABLE = 'xiaow_drift_bottle'
const MAX_CONTENT_CHARS = 200
const MAX_NICKNAME_CHARS = 24
const MAX_LIST = 60
const WARM_PHRASES = [
  '抱抱你，今天也辛苦啦',
  '你已经做得很好了，慢慢来',
  '晚风会替我轻轻抱一下你',
  '愿明天有一点点小确幸落到你身上',
  '我在这里听着呢，你不是一个人',
]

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

function badRequest(code, message) {
  const error = new Error(message)
  error.status = 400
  error.code = code
  return error
}

function publicBottle(row) {
  return {
    id: row.id,
    nickname: row.nickname,
    content: row.content,
    hugs: Number.isFinite(Number(row.hugs)) ? Number(row.hugs) : 0,
    echoes: Array.isArray(row.echoes) ? row.echoes.filter((v) => typeof v === 'string').slice(-8) : [],
    createdAt: row.created_at,
  }
}

function createDriftBottleService(rdb, options = {}) {
  const logger = options.logger || console

  async function list() {
    const result = assertOk(
      await rdb.from(TABLE).select('*').order('created_at', { ascending: false }).limit(MAX_LIST),
      '读取树洞漂流瓶失败。',
    )
    return (result.data || []).map(publicBottle)
  }

  async function get(id) {
    const result = assertOk(
      await rdb.from(TABLE).select('*').eq('id', id).limit(1),
      '读取树洞漂流瓶失败。',
    )
    const row = result.data && result.data[0]
    return row ? publicBottle(row) : null
  }

  async function publish(payload) {
    const bottle = payload && payload.bottle
    if (!bottle || typeof bottle !== 'object') throw badRequest('INVALID_BOTTLE', '漂流瓶格式不正确。')
    if (typeof bottle.id !== 'string' || !/^db[_-][a-zA-Z0-9-]{6,80}$/.test(bottle.id)) {
      throw badRequest('INVALID_BOTTLE', '漂流瓶编号不正确。')
    }
    if (!DEVICE_UID_PATTERN.test(bottle.deviceUid || '')) throw badRequest('INVALID_DEVICE_UID', '匿名设备标识不正确。')
    if (typeof bottle.nickname !== 'string' || !bottle.nickname.trim() || bottle.nickname.length > MAX_NICKNAME_CHARS) throw badRequest('INVALID_NICKNAME', '治愈昵称不正确。')
    if (typeof bottle.content !== 'string' || !bottle.content.trim() || bottle.content.length > MAX_CONTENT_CHARS) throw badRequest('INVALID_CONTENT', '心事内容不正确。')
    assertOk(
      await rdb.rpc('publish_drift_bottle', {
        p_id: bottle.id,
        p_device_uid: bottle.deviceUid,
        p_nickname: bottle.nickname.trim(),
        p_content: bottle.content.trim(),
        p_created_at: typeof bottle.createdAt === 'string' && !Number.isNaN(Date.parse(bottle.createdAt)) ? bottle.createdAt : new Date().toISOString(),
      }),
      '投放漂流瓶失败。',
    )
    if (logger && typeof logger.info === 'function') logger.info('drift_bottle_published', { id: bottle.id })
    return get(bottle.id)
  }

  async function recall(id, deviceUid) {
    if (typeof id !== 'string' || !/^db[_-][a-zA-Z0-9-]{6,80}$/.test(id)) throw badRequest('INVALID_BOTTLE', '漂流瓶编号不正确。')
    if (!DEVICE_UID_PATTERN.test(deviceUid || '')) throw badRequest('INVALID_DEVICE_UID', '匿名设备标识不正确。')
    assertOk(await rdb.rpc('recall_drift_bottle', { p_id: id, p_device_uid: deviceUid }), '撤回漂流瓶失败。')
    if (logger && typeof logger.info === 'function') logger.info('drift_bottle_recalled', { id })
    return { ok: true }
  }

  /** 抱抱 / 预设短句：服务端白名单，杜绝自由输入带来的审核风险。 */
  async function hug(id, phrase) {
    if (typeof id !== 'string' || !/^db[_-][a-zA-Z0-9-]{6,80}$/.test(id)) throw badRequest('INVALID_BOTTLE', '漂流瓶编号不正确。')
    const safe = typeof phrase === 'string' && WARM_PHRASES.includes(phrase) ? phrase : null
    assertOk(await rdb.rpc('hug_drift_bottle', { p_id: id, p_phrase: safe }), '送出抱抱失败。')
    return get(id)
  }

  return { list, get, publish, recall, hug }
}

module.exports = { createDriftBottleService, DEVICE_UID_PATTERN, WARM_PHRASES }
