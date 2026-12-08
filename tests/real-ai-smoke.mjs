import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

function expectedModel() {
  if (process.env.DASHSCOPE_MODEL) return process.env.DASHSCOPE_MODEL
  try {
    const content = readFileSync('server/.env.local', 'utf8')
    const match = content.match(/DASHSCOPE_MODEL\s*=\s*(.*)/)
    if (match && match[1].trim()) return match[1].trim()
  } catch {
    // 未找到本地配置时使用默认模型
  }
  return 'qwen-plus'
}
const MODEL = expectedModel()

const PORT = 8791
const BASE = `http://127.0.0.1:${PORT}/`
const RESULT_FILE = 'tests/REAL_AI_SMOKE_RESULT.txt'
const lines = []

function check(name, ok, detail = '') {
  lines.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${detail}` : ''}`)
}

const child = spawn(process.execPath, ['server/chatProxy.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let output = ''
child.stdout.on('data', (chunk) => { output += chunk.toString() })
child.stderr.on('data', (chunk) => { output += chunk.toString() })

async function waitForStart() {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (output.includes('server_started')) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`server did not start: ${output.slice(0, 500)}`)
}

let browser
try {
  await waitForStart()

  const healthResponse = await fetch(`${BASE}health`)
  const health = await healthResponse.json()
  check('GET /health 200', healthResponse.status === 200)
  check('服务端已配置真实密钥', health.providerReady === true)
  check(`默认模型为 ${MODEL}`, health.model === MODEL)

  if (health.providerReady === true) {
    const apiResponse = await fetch(`${BASE}api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': 'real-smoke' },
      body: JSON.stringify({ messages: [{ role: 'user', content: '我有点焦虑，能陪我说说话吗？' }] }),
    })
    const api = await apiResponse.json()
    check('POST /api/chat 200', apiResponse.status === 200, api?.error?.code ?? '')
    check('回复来源为 http', api?.source === 'http')
    check('回复非空', typeof api?.reply === 'string' && api.reply.trim().length > 0)
    check(`模型为 ${MODEL}`, api?.model === MODEL)

    browser = await chromium.launch({
      headless: true,
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
    })
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const consoleErrors = []
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
    })
    await page.goto(BASE, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: 'AI 陪伴' }).click()
    await page.getByText(/已连接真实 AI/).waitFor({ timeout: 10000 })
    check('UI 显示已连接真实 AI', true)
    check('UI 说明数据发送边界', await page.getByText(/对话内容会发送至阿里云百炼/).isVisible())

    await page.getByLabel('写下想说的话').fill('我今天有点累')
    await page.getByRole('button', { name: '发送' }).click()
    await page.waitForFunction(
      () => document.querySelectorAll('.message.assistant').length >= 2,
      null,
      { timeout: 30000 },
    )
    const reply = await page.locator('.message.assistant p').last().innerText()
    check('UI 收到真实回复', reply.length > 0, reply.slice(0, 60))
    check('UI 真实回复无模拟标记', (await page.getByText('模拟回复').count()) === 0)
    check('UI 无错误提示', (await page.locator('.chat-error').count()) === 0)
    check('UI 无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '))
  }
} catch (error) {
  check('冒烟流程无异常', false, error instanceof Error ? error.message.slice(0, 200) : String(error))
} finally {
  if (browser) await browser.close()
  child.kill('SIGTERM')
}

const passed = lines.filter((line) => line.startsWith('PASS')).length
const total = lines.length
lines.push(`RESULT_TOTAL=${total} RESULT_PASS=${passed} RESULT_FAIL=${total - passed}`)
writeFileSync(RESULT_FILE, `${lines.join('\n')}\n`)
