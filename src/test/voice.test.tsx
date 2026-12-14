import { describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen, type RenderResult } from '@testing-library/react'
import { VoiceCallView } from '../components/VoiceCallView'
import type {
  VoiceAdapter,
  VoiceAdapterEvents,
  VoiceCapabilities,
} from '../lib/voiceTypes'

interface CallLog {
  start: number
  stop: number
  dispose: number
  bargeIn: number
  mute: boolean[]
  speaker: boolean[]
}

function createHarness(capabilities?: Partial<VoiceCapabilities>) {
  const calls: CallLog = { start: 0, stop: 0, dispose: 0, bargeIn: 0, mute: [], speaker: [] }
  let captured: VoiceAdapterEvents = {
    onState: () => undefined,
    onSubtitle: () => undefined,
    onError: () => undefined,
  }

  const adapter: VoiceAdapter = {
    capabilities: {
      asr: true,
      tts: true,
      streaming: false,
      bargeIn: false,
      realAiVoice: false,
      ...capabilities,
    },
    async start() {
      calls.start += 1
      captured.onState('connecting')
      captured.onState('listening')
    },
    stop() {
      calls.stop += 1
      captured.onState('ended')
    },
    setMuted(next) {
      calls.mute.push(next)
      captured.onState(next ? 'muted' : 'listening')
    },
    setSpeakerEnabled(next) {
      calls.speaker.push(next)
    },
    bargeIn() {
      calls.bargeIn += 1
      captured.onState('listening')
    },
    dispose() {
      calls.dispose += 1
    },
  }

  const factory = (events: VoiceAdapterEvents) => {
    captured = events
    return adapter
  }

  return {
    calls,
    factory,
    get events() { return captured },
  }
}

function renderCall(capabilities?: Partial<VoiceCapabilities>) {
  const harness = createHarness(capabilities)
  const view: RenderResult = render(
    <VoiceCallView onBack={() => undefined} adapterFactory={harness.factory} />,
  )
  return { harness, ...view }
}

describe('语音陪伴通话页', () => {
  it('未开始时不申请麦克风，显示开始按钮与精简副标题', () => {
    const { harness } = renderCall()
    expect(screen.getByText('准备好了吗？我们聊一会儿吧')).toBeTruthy()
    expect(screen.getByText('点击开始通话后开启麦克风')).toBeTruthy()
    expect(screen.getByRole('button', { name: '开始通话' })).toBeTruthy()
    expect(harness.calls.start).toBe(0)
  })

  it('开始通话后进入聆听态并出现通话控制', () => {
    const { harness } = renderCall()
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    expect(harness.calls.start).toBe(1)
    expect(screen.getByText('我在听')).toBeTruthy()
    expect(screen.getByRole('button', { name: '静音麦克风' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '挂断通话' })).toBeTruthy()
  })

  it('静音与恢复切换状态，挂断后停止采集', () => {
    const { harness } = renderCall()
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    fireEvent.click(screen.getByRole('button', { name: '静音麦克风' }))
    expect(screen.getByText('麦克风已关闭')).toBeTruthy()
    expect(harness.calls.mute).toEqual([true])

    fireEvent.click(screen.getByRole('button', { name: '恢复麦克风' }))
    expect(screen.getByText('我在听')).toBeTruthy()
    expect(harness.calls.mute).toEqual([true, false])

    fireEvent.click(screen.getByRole('button', { name: '挂断通话' }))
    expect(screen.getByText('今天聊得怎么样？想说的话，随时可以再来找我')).toBeTruthy()
    expect(harness.calls.stop).toBe(1)
  })

  it('字幕显示用户识别文本与 AI 回复字幕，最新回复突出', () => {
    const { harness } = renderCall()
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    act(() => {
      harness.events.onSubtitle({ id: 'u1', role: 'user', text: '今天有点累', final: true })
      harness.events.onSubtitle({ id: 'a1', role: 'assistant', text: '那就先歇一会儿，我在。', final: true })
    })
    expect(screen.getByText('今天有点累')).toBeTruthy()
    expect(screen.getByText('那就先歇一会儿，我在。')).toBeTruthy()
    expect(document.querySelectorAll('.voice-line--latest').length).toBe(1)
  })

  it('字幕开关可以在通话中关闭与开启字幕区', () => {
    const { harness } = renderCall()
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    act(() => {
      harness.events.onSubtitle({ id: 'u1', role: 'user', text: '今天有点累', final: true })
    })
    fireEvent.click(screen.getByRole('button', { name: '关闭字幕' }))
    expect(screen.queryByLabelText('通话字幕')).toBeNull()
    expect(screen.getByText('字幕已关闭')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '开启字幕' }))
    expect(screen.getByLabelText('通话字幕')).toBeTruthy()
  })

  it('权限拒绝显示友好错误并提供重试与文字聊天入口', () => {
    const { harness } = renderCall()
    act(() => {
      harness.events.onError('麦克风权限被拒绝。你可以在浏览器设置里允许后重试，或切换回文字聊天。')
      harness.events.onState('error')
    })
    expect(screen.getByRole('alert').textContent).toContain('麦克风权限被拒绝')
    expect(screen.getByRole('button', { name: '重试通话' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '切换文字聊天' })).toBeTruthy()
  })

  it('不支持语音播放时禁用扬声器按钮', () => {
    renderCall({ tts: false })
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    expect((screen.getByRole('button', { name: '关闭扬声器' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('页面退出后释放麦克风资源', () => {
    const { harness, unmount } = renderCall()
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    unmount()
    expect(harness.calls.dispose).toBe(1)
  })

  it('底部隐私提示精简为一行克制文案', () => {
    renderCall({ realAiVoice: true })
    expect(screen.getByText('语音仅用于实时对话，请勿透露个人敏感信息')).toBeTruthy()
  })

  it('音色选择器已移除；待机态不渲染空字幕框，字幕按需出现', () => {
    const { harness } = renderCall()
    expect(screen.queryByRole('group', { name: '选择音色' })).toBeNull()
    expect(document.querySelectorAll('.voice-timbre').length).toBe(0)
    expect(screen.queryByLabelText('通话字幕')).toBeNull()
    expect(screen.queryByText('开始通话后，你说的话和小W的回复会出现在这里。')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    act(() => {
      harness.events.onSubtitle({ id: 'u1', role: 'user', text: '今天有点累', final: true })
    })
    expect(screen.getByLabelText('通话字幕')).toBeTruthy()
  })

  it('说话态出现打断按钮，点击后回到聆听态', () => {
    const { harness } = renderCall({ bargeIn: true })
    fireEvent.click(screen.getByRole('button', { name: '开始通话' }))
    act(() => {
      harness.events.onState('speaking')
    })
    fireEvent.click(screen.getByRole('button', { name: '打断小W说话' }))
    expect(harness.calls.bargeIn).toBe(1)
    expect(screen.getByText('我在听')).toBeTruthy()
  })
})
