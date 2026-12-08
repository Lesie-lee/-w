import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 8795
const WEBHOOK_PORT = 8796
const BASE = `http://127.0.0.1:${PORT}`
const TOKEN = 'author-contract-token-not-for-production'
const results = []
const webhookEvents = []

function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${detail}` : ''}`)
}

async function postJson(path, body, headers = {}) {
  return fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

const webhook = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  webhookEvents.push(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
  res.writeHead(200, { 'Content-Type': 'application/json' })
  res.end('{"ok":true}')
})

const tempDir = await mkdtemp(join(tmpdir(), 'xiaow-author-inbox-'))
const dataFile = join(tempDir, 'author-inbox.json')
let child = null
let output = ''

try {
  await new Promise((resolve) => webhook.listen(WEBHOOK_PORT, '127.0.0.1', resolve))
  child = spawn(process.execPath, ['server/chatProxy.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      DASHSCOPE_API_KEY: '',
      AUTHOR_ADMIN_TOKEN: TOKEN,
      AUTHOR_INBOX_FILE: dataFile,
      AUTHOR_MAX_MESSAGE_CHARS: '1000',
      AUTHOR_MAX_PER_MINUTE: '3',
      AUTHOR_WEBHOOK_URL: `http://127.0.0.1:${WEBHOOK_PORT}/notify`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => { output += chunk.toString() })
  child.stderr.on('data', (chunk) => { output += chunk.toString() })

  const deadline = Date.now() + 12000
  while (Date.now() < deadline && !output.includes('server_started')) {
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  if (!output.includes('server_started')) throw new Error(`server did not start: ${output}`)

  const health = await (await fetch(`${BASE}/health`)).json()
  check('health 暴露作者后台就绪状态但不暴露口令', health.authorInboxReady === true && !JSON.stringify(health).includes(TOKEN))

  const sessionA = 'xiaow-session-aaaaaaaa'
  const sessionB = 'xiaow-session-bbbbbbbb'
  const empty = await (await fetch(`${BASE}/api/author-inbox?sessionId=${sessionA}`)).json()
  check('新访客查询返回空消息列表', Array.isArray(empty.messages) && empty.messages.length === 0)

  const invalidSession = await postJson('/api/author-inbox', { sessionId: 'bad', content: '你好' })
  check('非法 sessionId 返回 400', invalidSession.status === 400)

  const tooLong = await postJson('/api/author-inbox', { sessionId: sessionA, content: '字'.repeat(1001) })
  check('超长留言返回 400', tooLong.status === 400)

  const created = await postJson('/api/author-inbox', { sessionId: sessionA, content: '今天有点累，想和作者说说。' })
  const createdJson = await created.json()
  check('访客发送留言成功', created.status === 201 && createdJson.message?.role === 'user')

  await postJson('/api/author-inbox', { sessionId: sessionB, content: '这是另一位访客的私密留言。' })
  const ownMessages = await (await fetch(`${BASE}/api/author-inbox?sessionId=${sessionA}`)).json()
  check('访客只能读取自己的会话', ownMessages.messages.length === 1
    && ownMessages.messages[0].content.includes('想和作者说说')
    && !JSON.stringify(ownMessages).includes('另一位访客'))

  await postJson('/api/author-inbox', { sessionId: sessionA, content: '第二条留言。' })
  const limited = await postJson('/api/author-inbox', { sessionId: sessionA, content: '第三条应该被限制。' })
  const limitedJson = await limited.json()
  check('基础频率限制生效', limited.status === 429 && limitedJson.error?.code === 'AUTHOR_RATE_LIMIT')

  const unauthorized = await fetch(`${BASE}/api/author-admin/sessions`)
  check('作者接口未鉴权返回 401', unauthorized.status === 401)

  const wrongLogin = await postJson('/api/author-admin/login', { token: 'wrong-token' })
  check('错误管理口令返回 401', wrongLogin.status === 401)

  const login = await postJson('/api/author-admin/login', { token: TOKEN })
  check('正确管理口令登录成功', login.status === 200 && (await login.json()).ok === true)

  const authHeaders = { Authorization: `Bearer ${TOKEN}` }
  const list = await (await fetch(`${BASE}/api/author-admin/sessions`, { headers: authHeaders })).json()
  check('作者可查看全部访客会话', list.sessions?.length === 2
    && list.sessions.some((item) => item.sessionId === sessionA)
    && list.sessions.some((item) => item.sessionId === sessionB))

  const detail = await (await fetch(`${BASE}/api/author-admin/sessions/${sessionA}`, { headers: authHeaders })).json()
  check('作者可查看指定会话完整消息', detail.session?.messages?.length === 2)

  const reply = await postJson(`/api/author-admin/sessions/${sessionA}/replies`, { content: '嗯嗯，我看见了。辛苦你愿意说出来。' }, authHeaders)
  const replyJson = await reply.json()
  check('作者人工回复成功', reply.status === 201 && replyJson.message?.role === 'author')

  const afterReply = await (await fetch(`${BASE}/api/author-inbox?sessionId=${sessionA}`)).json()
  check('访客轮询可获取作者回复', afterReply.messages?.some((item) => item.role === 'author' && item.content.includes('辛苦你')))

  const otherVisitor = await (await fetch(`${BASE}/api/author-inbox?sessionId=${sessionB}`)).json()
  check('作者回复不会泄露给其他访客', !JSON.stringify(otherVisitor).includes('辛苦你愿意说出来'))

  const webhookDeadline = Date.now() + 3000
  while (Date.now() < webhookDeadline && webhookEvents.length < 3) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  check('可选 Webhook 收到新留言提醒且不包含正文', webhookEvents.length >= 3
    && webhookEvents.every((event) => event.event === 'author_inbox.new_message'
      && typeof event.messageLength === 'number'
      && !JSON.stringify(event).includes('想和作者说说')))

  const persisted = JSON.parse(await readFile(dataFile, 'utf8'))
  check('消息持久化到本地 JSON 文件', persisted.version === 1 && persisted.sessions.length === 2)
} finally {
  child?.kill('SIGTERM')
  webhook.close()
  await rm(tempDir, { recursive: true, force: true })
}

const passed = results.filter((item) => item.ok).length
console.log(`RESULT_TOTAL=${results.length} RESULT_PASS=${passed} RESULT_FAIL=${results.length - passed}`)
process.exit(passed === results.length ? 0 : 1)
