import { createServer } from 'node:http'
import { spawn } from 'node:child_process'

const MOCK_PORT = 8791
const PROXY_PORT = 8792
const NOKEY_PORT = 8793
const LIMITED_PORT = 8794
const BASE = `http://127.0.0.1:${PROXY_PORT}`
const results = []

let lastTtsBody = null
let lastChatBody = null
let ttsMode = 'ok'

function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${detail}` : ''}`)
}

const mock = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')

  if (url.pathname === '/compatible-mode/v1/chat/completions') {
    let body = {}
    try { body = JSON.parse(raw) } catch { /* ignore */ }
    lastChatBody = body
    res.writeHead(200, { 'Content-Type': 'application/json' })
    if (body.model === 'qwen3-asr-flash') {
      res.end(JSON.stringify({ choices: [{ message: { content: '今天有点累' } }] }))
    } else {
      res.end(JSON.stringify({
        choices: [{ message: { content: '我在呢，先歇一会儿。' } }],
        usage: { total_tokens: 20 },
      }))
    }
    return
  }

  if (url.pathname === '/api/v1/services/audio/tts/SpeechSynthesizer') {
    try { lastTtsBody = JSON.parse(raw) } catch { /* ignore */ }
    if (ttsMode === '403') {
      res.writeHead(403, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: { code: 'AccessDenied.Unpurchased' } }))
      return
    }
    if (ttsMode === 'no-audio') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ output: {} }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ output: { audio: { url: `http://127.0.0.1:${MOCK_PORT}/audio.mp3` } } }))
    return
  }

  if (url.pathname === '/audio.mp3') {
    res.writeHead(200, { 'Content-Type': 'audio/mpeg' })
    res.end(Buffer.from('ID3FAKEAUDIO'))
    return
  }

  res.writeHead(404)
  res.end()
})

function startProxy(port, extraEnv = {}) {
  const child = spawn(process.execPath, ['server/chatProxy.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      DASHSCOPE_API_KEY: 'test-key-not-real',
      DASHSCOPE_BASE_URL: `http://127.0.0.1:${MOCK_PORT}/compatible-mode/v1`,
      VOICE_TTS_URL: `http://127.0.0.1:${MOCK_PORT}/api/v1/services/audio/tts/SpeechSynthesizer`,
      VOICE_AUDIO_ALLOWED_HOSTS: '127.0.0.1',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => { output += chunk.toString() })
  return { child, ready: () => output.includes('server_started') }
}

async function waitForStart(getters) {
  const deadline = Date.now() + 12000
  while (Date.now() < deadline) {
    if (getters.every((get) => get())) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('proxy did not start')
}

const AUDIO_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='

async function postJson(base, path, body, headers = {}) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

let proxies = []

try {
  await new Promise((resolve) => mock.listen(MOCK_PORT, '127.0.0.1', resolve))
  const main = startProxy(PROXY_PORT)
  const noKey = startProxy(NOKEY_PORT, { DASHSCOPE_API_KEY: '' })
  const limited = startProxy(LIMITED_PORT, { VOICE_MAX_PER_MINUTE: '2' })
  proxies = [main, noKey, limited]
  await waitForStart([main.ready, noKey.ready, limited.ready])

  const healthResponse = await fetch(`${BASE}/health`)
  const health = await healthResponse.json()
  check('GET /health 返回 200', healthResponse.status === 200)
  check('voiceReady=true（有服务端密钥）', health.voiceReady === true)
  check('暴露模型与音色配置', health.voice?.ttsModel === 'cosyvoice-v3-flash'
    && health.voice?.ttsVoice === 'longyingtao_v3'
    && health.voice?.ttsRate === 0.92
    && health.voice?.ttsSsml === true)

  const ttsResponse = await postJson(BASE, '/api/speech/tts', {
    text: '**你好** [sticker:hug]\n- 先歇一会儿',
  })
  const audioBytes = await ttsResponse.arrayBuffer()
  check('TTS 返回 200 与音频二进制', ttsResponse.status === 200
    && ttsResponse.headers.get('content-type') === 'audio/mpeg'
    && audioBytes.byteLength > 0)
  check('TTS 剥离 Markdown 与 sticker 标签', lastTtsBody?.input?.text === '<speak>你好 先歇一会儿</speak>',
    JSON.stringify(lastTtsBody?.input?.text))

  await postJson(BASE, '/api/speech/tts', { text: '很'.repeat(400) })
  check('TTS 超长文本截断到 300 字', lastTtsBody?.input?.text?.replace(/<[^>]+>/g, '').length === 300)

  await postJson(BASE, '/api/speech/tts', { text: '嗯嗯，今天有点累呀？没事的，我陪着你呢。' })
  check('TTS 开启 SSML 并插入自然停顿', lastTtsBody?.input?.enable_ssml === true
    && lastTtsBody?.input?.text?.includes('<speak>')
    && lastTtsBody?.input?.text?.includes('<break time="90ms"/>')
    && lastTtsBody?.input?.text?.includes('<break time="180ms"/>'),
  JSON.stringify(lastTtsBody?.input))

  await postJson(BASE, '/api/speech/tts', { text: '你好', voice: 'longyingtao_v3', rate: 9 })
  check('TTS 音色可配置且语速被钳制', lastTtsBody?.input?.voice === 'longyingtao_v3'
    && lastTtsBody?.input?.rate === 2)

  ttsMode = '403'
  const tts403 = await postJson(BASE, '/api/speech/tts', { text: '你好' })
  const tts403Json = await tts403.json()
  check('上游未开通映射为 TTS_NOT_ENABLED', tts403.status === 502
    && tts403Json?.error?.code === 'TTS_NOT_ENABLED')

  ttsMode = 'no-audio'
  const ttsNoAudio = await postJson(BASE, '/api/speech/tts', { text: '你好' })
  const ttsNoAudioJson = await ttsNoAudio.json()
  check('上游无音频返回 TTS_NO_AUDIO', ttsNoAudio.status === 502
    && ttsNoAudioJson?.error?.code === 'TTS_NO_AUDIO')
  ttsMode = 'ok'

  const sttResponse = await postJson(BASE, '/api/speech/stt', { audio: AUDIO_URI })
  const sttJson = await sttResponse.json()
  check('STT 返回真实转写文本', sttResponse.status === 200 && sttJson?.text === '今天有点累')
  check('STT 请求使用 qwen3-asr-flash', lastChatBody?.model === 'qwen3-asr-flash')
  check('STT 使用 Data URI 输入', String(lastChatBody?.messages?.[0]?.content?.[0]?.input_audio?.data ?? '').startsWith('data:audio/wav;base64,'))

  const badAudio = await postJson(BASE, '/api/speech/stt', { audio: 'hello' })
  check('非法录音数据返回 400', badAudio.status === 400)

  const voiceChat = await postJson(BASE, '/api/chat', {
    messages: [{ role: 'user', content: '我有点累' }],
    mode: 'voice',
  })
  const voiceChatJson = await voiceChat.json()
  check('语音模式对话返回回复', voiceChat.status === 200 && typeof voiceChatJson?.reply === 'string')
  const systemPrompt = lastChatBody?.messages?.[0]?.content ?? ''
  check('语音模式使用朋友式口语短句提示词', systemPrompt.includes('语音通话')
    && systemPrompt.includes('老朋友')
    && systemPrompt.includes('轻语气词')
    && systemPrompt.includes('不要使用 Markdown'))

  await postJson(BASE, '/api/chat', { messages: [{ role: 'user', content: '我有点累' }] })
  const textSystemPrompt = lastChatBody?.messages?.[0]?.content ?? ''
  check('普通文字模式提示词未被污染', !textSystemPrompt.includes('这是语音通话'))

  const noKeyTts = await postJson(`http://127.0.0.1:${NOKEY_PORT}`, '/api/speech/tts', { text: '你好' })
  const noKeyJson = await noKeyTts.json()
  check('无密钥时 TTS 返回 503', noKeyTts.status === 503
    && noKeyJson?.error?.code === 'VOICE_NOT_CONFIGURED')
  check('无密钥错误信息不泄露密钥', !JSON.stringify(noKeyJson).includes('DASHSCOPE_API_KEY'))

  const limitedBase = `http://127.0.0.1:${LIMITED_PORT}`
  for (let index = 0; index < 2; index += 1) {
    await postJson(limitedBase, '/api/speech/stt', { audio: AUDIO_URI })
  }
  const third = await postJson(limitedBase, '/api/speech/stt', { audio: AUDIO_URI })
  const thirdJson = await third.json()
  check('语音频率限制生效', third.status === 429 && thirdJson?.error?.code === 'VOICE_RATE_LIMIT')
} finally {
  for (const proxy of proxies) proxy.child.kill('SIGTERM')
  mock.close()
}

const passed = results.filter((item) => item.ok).length
console.log(`RESULT_TOTAL=${results.length} RESULT_PASS=${passed} RESULT_FAIL=${results.length - passed}`)
process.exit(passed === results.length ? 0 : 1)
