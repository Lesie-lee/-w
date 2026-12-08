import { spawn } from 'node:child_process'

const PORT = 8790
const BASE = `http://127.0.0.1:${PORT}`
const results = []

function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${detail}` : ''}`)
}

const child = spawn(process.execPath, ['server/chatProxy.mjs'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT), DASHSCOPE_API_KEY: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
})

let output = ''
child.stdout.on('data', (chunk) => {
  output += chunk.toString()
})

async function waitForStart() {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    if (output.includes('server_started')) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`server did not start: ${output}`)
}

try {
  await waitForStart()

  const healthResponse = await fetch(`${BASE}/health`)
  const health = await healthResponse.json()
  check('GET /health 返回 200', healthResponse.status === 200)
  check('未配置密钥时 providerReady=false', health.providerReady === false)
  check('额度参数正确暴露', health.limits?.dailyRequests === 200 && health.limits?.dailyTokens === 200000)

  const badResponse = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  })
  const bad = await badResponse.json()
  check('空消息返回 400', badResponse.status === 400, bad?.error?.code ?? '')

  const roleResponse = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'system', content: '你好' }] }),
  })
  check('非法角色返回 400', roleResponse.status === 400)

  const noKeyResponse = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: '我有点焦虑' }] }),
  })
  const noKey = await noKeyResponse.json()
  check('无密钥返回 503', noKeyResponse.status === 503, noKey?.error?.code ?? '')
  check('错误信息不泄露密钥', !JSON.stringify(noKey).includes('DASHSCOPE_API_KEY'))

  const indexResponse = await fetch(`${BASE}/`)
  check('生产静态托管可用', indexResponse.status === 200)
} finally {
  child.kill('SIGTERM')
}

const passed = results.filter((item) => item.ok).length
console.log(`RESULT_TOTAL=${results.length} RESULT_PASS=${passed} RESULT_FAIL=${results.length - passed}`)
process.exit(passed === results.length ? 0 : 1)
