import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8787/'
const ADMIN_TOKEN = process.env.AUTHOR_ADMIN_TOKEN ?? (() => {
  try {
    const line = readFileSync('server/.env.local', 'utf8').split(/\r?\n/).find((item) => item.startsWith('AUTHOR_ADMIN_TOKEN='))
    return line?.slice('AUTHOR_ADMIN_TOKEN='.length).trim() ?? ''
  } catch {
    return ''
  }
})()
const results = []
const consoleErrors = []
const pageErrors = []
const externalRequests = []

function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${detail}` : ''}`)
}

const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
    : {}),
})
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()

// 浏览器验收只验证语音 UI 状态机：强制使用本地语音 Adapter，避免真实麦克风与云端 ASR/TTS 费用。
// 真实语音代理链路由 tests/voice-proxy-contract.mjs 与 src/test/cloudVoice.test.ts 覆盖。
await page.route('**/health', async (route) => {
  const response = await route.fetch()
  const health = await response.json()
  await route.fulfill({ response, json: { ...health, voiceReady: false } })
})

// 语音页本地验证桩：只提供浏览器事件，不连接任何真实语音 API。
// getUserMedia 在 __voiceDeny 为 true 时模拟权限拒绝，用于验证错误态。
await page.addInitScript(() => {
  class FakeRecognition {
    constructor() {
      window.__voiceRecognition = this
      this.onstart = null
      this.onresult = null
      this.onerror = null
      this.onend = null
    }
    start() { this.onstart?.() }
    stop() { this.onend?.() }
    abort() { this.onend?.() }
    inject(text, final = true) {
      this.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: final, length: 1, 0: { transcript: text } }],
      })
    }
  }
  class FakeUtterance {
    constructor(text) {
      this.text = text
      this.onstart = null
      this.onend = null
      this.onerror = null
      window.__voiceUtterance = this
    }
  }
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeRecognition })
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: FakeUtterance })
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: { cancel() {}, speak(utterance) { utterance.onstart?.() } },
  })
  window.__voiceDeny = false
  window.__voiceTrackStops = 0
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async () => {
        if (window.__voiceDeny) {
          throw new DOMException('denied', 'NotAllowedError')
        }
        const track = {
          enabled: true,
          stop() { window.__voiceTrackStops += 1 },
        }
        return { getTracks: () => [track], getAudioTracks: () => [track] }
      },
    },
  })
})

page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})
page.on('pageerror', (err) => pageErrors.push(err.message))
page.on('request', (req) => {
  const url = req.url()
  if (!url.startsWith(BASE) && !url.startsWith('data:')) externalRequests.push(url)
})

try {
  const healthResponse = await fetch(`${BASE}health`)
  const health = await healthResponse.json()
  const realMode = health.providerReady === true

  const response = await page.goto(BASE, { waitUntil: 'networkidle' })
  check('首页 HTTP 200', response?.status() === 200)
  check('页面标题正确', (await page.title()).includes('小W XiaoW'))
  check('首页为心情记录页', await page.locator('h1').innerText().then((t) => t.includes('好好照顾自己')))

  await page.getByRole('button', { name: '小确幸' }).click()
  await page.getByLabel('今天的心情', { exact: true }).fill('今天有点累，但完成了手头的事。')
  await page.getByRole('button', { name: '保存今天的心情' }).click()
  check('保存成功提示可见', await page.getByText('保存成功，已记录今天的心情。').isVisible())
  check('今日列表出现新记录', await page.getByText('今天有点累，但完成了手头的事。').isVisible())

  // 保存后已自动进入历史页，返回首页记录第二条
  await page.getByRole('button', { name: '今日心情' }).click()
  await page.getByRole('button', { name: '小确幸' }).click()
  await page.getByLabel('今天的心情', { exact: true }).fill('这是同一天的第二条记录。')
  await page.getByRole('button', { name: '保存今天的心情' }).click()
  check('同一天第二条记录保留', await page.getByText('这是同一天的第二条记录。').isVisible())

  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '心情历史' }).click()
  check('刷新后历史条数为 2', await page.getByText('共 2 条记录').isVisible())
  check('历史可见第一条', await page.getByText('今天有点累，但完成了手头的事。').isVisible())
  check('历史可见第二条', await page.getByText('这是同一天的第二条记录。').isVisible())

  check(
    '统计卡读取真实记录天数',
    await page.locator('.history-stat strong').first().innerText().then((t) => t.trim() === '1'),
  )
  const today = new Date()
  await page.getByRole('button', { name: '上个月' }).click()
  const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  check(
    '月份可向前切换',
    await page.getByText(`${previous.getFullYear()}年${previous.getMonth() + 1}月`).isVisible(),
  )
  await page.getByRole('button', { name: '下个月' }).click()
  check(
    '月份可切回当前',
    await page.getByText(`${today.getFullYear()}年${today.getMonth() + 1}月`).isVisible(),
  )
  await page.getByRole('gridcell', { name: new RegExp(`${today.getMonth() + 1}月${today.getDate()}日`) }).click()
  check('点击日期定位当天记录', await page.locator('.history-focus-title').isVisible())
  await page.getByRole('button', { name: '查看全部记录' }).click()
  await page.getByRole('button', { name: /查看 .* 的完整记录/ }).first().click()
  check('点击记录查看完整详情', await page.getByRole('dialog', { name: '完整记录' }).isVisible())
  await page.getByRole('button', { name: '关闭详情' }).click()

  await page.getByRole('button', { name: 'AI 陪伴' }).click()
  if (realMode) {
    await page.getByText(/已连接真实 AI/).waitFor({ timeout: 5000 })
    check('陪伴页展示真实 AI 声明', await page.getByText(/已连接真实 AI/).isVisible())
    check('陪伴页说明数据发送边界', await page.getByText(/对话内容会发送至阿里云百炼/).isVisible())
  } else {
    await page.getByText(/未连接任何真实 AI 服务/).waitFor({ timeout: 5000 })
    check('陪伴页展示演示模式声明', await page.getByText(/未连接任何真实 AI 服务/).isVisible())
  }
  check('陪伴页声明非心理医生', await page.getByText(/不能替代专业心理治疗/).isVisible())

  await page.getByLabel('写下想说的话').fill('我有点焦虑')
  await page.getByRole('button', { name: '发送' }).click()
  let replyText = ''
  try {
    await page.waitForFunction(
      () => document.querySelectorAll('.message.assistant').length >= 2,
      null,
      { timeout: 30000 },
    )
    replyText = await page.locator('.message.assistant p').last().innerText()
  } catch {
    replyText = ''
  }
  check('收到陪伴回复', replyText.length > 0, replyText.slice(0, 40))
  check('发送过程无错误提示', (await page.locator('.chat-error').count()) === 0)
  if (realMode) {
    check('真实回复不显示模拟标记', (await page.getByText('模拟回复').count()) === 0)
  } else {
    check('模拟回复带模拟标记', await page.getByText('模拟回复').isVisible())
  }

  // ── 语音陪伴入口与通话状态机（本地桩，不产生真实语音/AI 费用） ──
  await page.getByRole('button', { name: '语音陪伴' }).click()
  check('语音入口进入独立通话页', await page.getByRole('heading', { name: '和小W聊一会儿' }).isVisible())
  check('未开始不申请麦克风', await page.getByRole('button', { name: '开始通话' }).isVisible())
  check('语音页显示本地演示声明', await page.getByText(/本地演示/).isVisible())
  await page.screenshot({ path: 'tests/evidence/voice-idle.png', fullPage: true })

  await page.getByRole('button', { name: '开始通话' }).click()
  await page.getByText('我在听').waitFor({ timeout: 5000 })
  check('开始通话后进入聆听态', await page.getByText('我在听').isVisible())
  check('通话控制可见', await page.getByRole('button', { name: '挂断通话' }).isVisible())
  await page.screenshot({ path: 'tests/evidence/voice-listening.png', fullPage: true })

  await page.evaluate(() => window.__voiceRecognition.inject('今天有点累，想歇一会儿'))
  check('识别文本显示为用户字幕', await page.getByText('今天有点累，想歇一会儿').isVisible())
  await page.waitForFunction(() => document.querySelector('.voice-line--latest') !== null, null, { timeout: 5000 })
  check('AI 回复字幕显示', await page.locator('.voice-line--latest p').innerText().then((t) => t.length > 0))
  check('播放态显示小W正在说话', await page.getByText('小W正在说话').isVisible())
  await page.screenshot({ path: 'tests/evidence/voice-speaking.png', fullPage: true })

  await page.getByRole('button', { name: '静音麦克风' }).click()
  check('静音状态显示麦克风已关闭', await page.getByText('麦克风已关闭').isVisible())
  await page.getByRole('button', { name: '恢复麦克风' }).click()
  check('恢复后回到聆听态', await page.getByText('我在听').isVisible())

  await page.getByRole('button', { name: '挂断通话' }).click()
  check('挂断后显示结束文案', await page.getByText(/今天聊得怎么样/).isVisible())
  check('挂断后麦克风轨道已释放', await page.evaluate(() => window.__voiceTrackStops) > 0)
  await page.screenshot({ path: 'tests/evidence/voice-ended.png', fullPage: true })

  await page.getByRole('button', { name: '返回文字聊天' }).click()
  check('返回后文字聊天入口保留', await page.getByLabel('写下想说的话').isVisible())

  // 权限拒绝路径
  await page.getByRole('button', { name: '语音陪伴' }).click()
  await page.evaluate(() => { window.__voiceDeny = true })
  await page.getByRole('button', { name: '开始通话' }).click()
  await page.waitForSelector('.voice-error', { timeout: 5000 })
  check('权限拒绝有友好提示', await page.getByText(/麦克风权限被拒绝/).isVisible())
  check('权限拒绝后可重试', await page.getByRole('button', { name: '重试通话' }).isVisible())
  check('权限拒绝后可切换文字聊天', await page.getByRole('button', { name: '切换文字聊天' }).isVisible())
  await page.evaluate(() => { window.__voiceDeny = false })
  await page.getByRole('button', { name: '切换文字聊天' }).click()

  await page.getByRole('button', { name: '隐私说明' }).click()
  check('隐私页声明本地保存', await page.getByText(/不会自动上传到云端/).isVisible())

  await page.getByRole('button', { name: '找作者聊聊吧' }).click()
  check('作者信箱展示温暖文案', await page.getByText(/不是冰冷的自动回复/).isVisible())
  check('作者信箱展示心理援助热线', await page.getByText(/12356/).isVisible())
  // 提示卡片右上角刷新按钮可见
  check('提示卡片右上角刷新按钮可见', await page.locator('.author-notice-refresh').isVisible())
  const visitorMessage = `浏览器验收留言 ${Date.now()}`
  await page.getByLabel('写给作者的消息').fill(visitorMessage)
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await page.getByText(visitorMessage, { exact: true }).waitFor()
  check('访客发送后实时显示自己的气泡', await page.getByText(visitorMessage, { exact: true }).isVisible())

  // 输入栏固定吸底在四栏导航正上方，且不与导航重叠
  const inputLayout = await page.evaluate(() => {
    const form = document.querySelector('.author-form')
    const nav = document.querySelector('.bottom-nav')
    if (!form || !nav) return { ok: false }
    const fr = form.getBoundingClientRect()
    const nr = nav.getBoundingClientRect()
    const gap = nr.top - fr.bottom
    // 允许 0-80px 视觉间距，关键是不能出现负值（输入栏被导航遮挡）
    return { ok: gap >= -1 && gap <= 80, gap: Math.round(gap), formBottom: Math.round(fr.bottom), navTop: Math.round(nr.top) }
  })
  check('输入栏位于底部导航正上方且无重叠', inputLayout.ok, JSON.stringify(inputLayout))

  // 连续发送 3 条，输入栏仍固定可见、可继续输入
  for (let index = 0; index < 3; index += 1) {
    const text = `连续留言 ${index + 1} ${Date.now()}`
    await page.getByLabel('写给作者的消息').fill(text)
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await page.getByText(text, { exact: true }).waitFor()
  }
  const afterMany = await page.evaluate(() => {
    const form = document.querySelector('.author-form')
    const input = document.getElementById('author-input')
    const list = document.querySelector('.author-chat .message-list')
    if (!form || !input || !list) return { formVisible: false, canType: false, scrollable: false, overflowY: '' }
    const fr = form.getBoundingClientRect()
    const viewH = window.innerHeight
    return {
      formVisible: fr.top < viewH && fr.bottom <= viewH + 1,
      // headless 点击后焦点在按钮上，这里验证发送后输入框可继续输入，而不强依赖 activeElement
      canType: !input.disabled && input.value === '',
      scrollable: list.scrollHeight >= list.clientHeight,
      overflowY: getComputedStyle(list).overflowY,
    }
  })
  check('连续发送 3 条后输入栏仍固定可见', afterMany.formVisible, JSON.stringify(afterMany))
  check('发送后输入框已清空且可继续输入', afterMany.canType, JSON.stringify(afterMany))
  check('消息列表区设置独立滚动', afterMany.overflowY === 'auto', JSON.stringify(afterMany))

  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText(visitorMessage, { exact: true }).waitFor()
  check('刷新后访客会话与消息保持', await page.getByText(visitorMessage, { exact: true }).isVisible())

  check('作者后台测试口令已配置', Boolean(ADMIN_TOKEN))
  if (ADMIN_TOKEN) {
    const adminPage = await context.newPage()
    await adminPage.setViewportSize({ width: 360, height: 800 })
    await adminPage.goto(`${BASE}#/author-admin`, { waitUntil: 'networkidle' })
    await adminPage.getByLabel('管理口令').fill(ADMIN_TOKEN)
    // 记住登录态默认勾选；确认勾选后口令写入 localStorage，刷新可自动登录
    const rememberBox = adminPage.getByRole('checkbox', { name: '在此设备记住登录态' })
    if (!(await rememberBox.isChecked())) await rememberBox.check()
    await adminPage.getByRole('button', { name: '进入作者后台' }).click()

    // 手机端默认进入会话列表，等待 sessions 加载完成
    await adminPage.locator('.admin-session-list').waitFor({ timeout: 8000 })
    check('360px 作者后台会话列表可见', await adminPage.locator('.admin-session-list').isVisible())
    const adminOverflow = await adminPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check('360px 作者后台无横向溢出', adminOverflow === 0, `overflow=${adminOverflow}px`)

    // 点选会话进入详情，顶部出现返回按钮
    await adminPage.locator('.admin-session-list button').first().click()
    await adminPage.locator('.admin-message p').filter({ hasText: visitorMessage }).waitFor()
    check('作者后台可查看访客留言', await adminPage.locator('.admin-message p').filter({ hasText: visitorMessage }).isVisible())
    check('手机端顶部返回按钮可见', await adminPage.getByRole('button', { name: '返回会话列表' }).isVisible())

    const authorReply = `作者人工回复 ${Date.now()}`
    await adminPage.getByLabel('回复这位访客').fill(authorReply)
    await adminPage.getByRole('button', { name: '发送回复' }).click()
    await adminPage.locator('.admin-message p').filter({ hasText: authorReply }).waitFor()
    check('作者后台可直接回复', await adminPage.locator('.admin-message p').filter({ hasText: authorReply }).isVisible())

    // 记住登录态：刷新后无需再次输入口令
    await adminPage.reload({ waitUntil: 'networkidle' })
    await adminPage.locator('.admin-session-list').waitFor({ timeout: 8000 })
    check('360px 记住登录态刷新后自动进入后台', await adminPage.locator('.admin-session-list').isVisible())

    await page.bringToFront()
    await page.reload({ waitUntil: 'networkidle' })
    await page.getByText(authorReply, { exact: true }).waitFor()
    check('访客刷新后可看到作者人工回复', await page.getByText(authorReply, { exact: true }).isVisible())
    await adminPage.close()
  }

  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    for (const [label, navName] of [
      ['今日心情', '今日心情'],
      ['历史记录', '心情历史'],
      ['AI陪伴', 'AI 陪伴'],
      ['找作者聊聊吧', '找作者聊聊吧'],
    ]) {
      await page.getByRole('button', { name: navName }).click()
      const layout = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('.nav-label')]
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          labelOverflow: labels.some((label) => label.scrollWidth > label.clientWidth + 1),
          labelLines: labels.map((label) => Math.round(label.getBoundingClientRect().height / parseFloat(getComputedStyle(label).lineHeight))),
          navCount: document.querySelectorAll('.bottom-nav .nav-item').length,
          messageOverflowY: document.querySelector('.author-chat .message-list')
            ? getComputedStyle(document.querySelector('.author-chat .message-list')).overflowY
            : '',
        }
      })
      check(`${width}px ${label} 无横向溢出`, layout.overflow === 0, `overflow=${layout.overflow}px`)
      check(`${width}px ${label} 导航为四栏且文字单行`, layout.navCount === 4
        && !layout.labelOverflow
        && layout.labelLines.every((lines) => lines === 1), JSON.stringify(layout))
      if (label === '找作者聊聊吧') {
        check(`${width}px 作者信箱消息区可滚动`, layout.messageOverflowY === 'auto')
      }
      if (width === 360 && label === '今日心情') {
        await page.screenshot({ path: 'tests/evidence/mobile-mood.png', fullPage: true })
      }
      if (width === 360 && label === '历史记录') {
        await page.screenshot({ path: 'tests/evidence/mobile-history.png', fullPage: true })
      }
      if (width === 390 && label === '找作者聊聊吧') {
        await page.screenshot({ path: 'tests/evidence/mobile-author-inbox.png', fullPage: true })
      }
    }
  }

  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await page.getByRole('button', { name: 'AI 陪伴' }).click()
    await page.getByRole('button', { name: '语音陪伴' }).click()
    const voiceOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    check(`${width}px 语音页无横向溢出`, voiceOverflow === 0, `overflow=${voiceOverflow}px`)
    if (width === 390) {
      await page.screenshot({ path: 'tests/evidence/voice-mobile.png', fullPage: true })
    }
    await page.getByRole('button', { name: '返回文字聊天' }).click()
  }

  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: '今日心情' }).click()
  await page.screenshot({ path: 'tests/evidence/desktop-mood.png', fullPage: true })

  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('button', { name: 'AI 陪伴' }).click()
  await page.screenshot({ path: 'tests/evidence/mobile-companion.png', fullPage: true })

  check('无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '))
  check('无未捕获页面错误', pageErrors.length === 0, pageErrors.join(' | '))
  check('无外部网络请求', externalRequests.length === 0, externalRequests.join(' | '))
} finally {
  await browser.close()
}

const passed = results.filter((item) => item.ok).length
console.log(`RESULT_TOTAL=${results.length} RESULT_PASS=${passed} RESULT_FAIL=${results.length - passed}`)
process.exit(passed === results.length ? 0 : 1)
