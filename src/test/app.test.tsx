import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import App from '../App'

describe('小W 产品闭环', () => {
  it('记录 → 保存 → 刷新 → 历史可见', () => {
    const first = render(<App />)

    fireEvent.change(screen.getByLabelText('今天的心情'), {
      target: { value: '今天有点累，但把事情做完了。' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    expect(screen.getByText('保存成功，已记录今天的心情。')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '心情历史' }))
    expect(screen.getByText(/今天有点累/)).toBeTruthy()
    first.unmount()

    window.location.hash = '#/history'
    render(<App />)
    expect(screen.getByText('共 1 条记录')).toBeTruthy()
    expect(screen.getByText(/今天有点累/)).toBeTruthy()
  })

  it('同一天可以保存多条记录且不互相覆盖', () => {
    render(<App />)
    const input = screen.getByLabelText('今天的心情')

    fireEvent.change(input, { target: { value: '早上的感受' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))

    // 保存后自动进入历史页，再返回首页记录第二条
    fireEvent.click(screen.getByRole('button', { name: '今日心情' }))
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '晚上的感受' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))

    expect(screen.getByText('共 2 条记录')).toBeTruthy()
    expect(screen.getByText('早上的感受')).toBeTruthy()
    expect(screen.getByText('晚上的感受')).toBeTruthy()
  })

  it('陪伴页可发送消息并获得带边界声明的模拟回复', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))

    expect(screen.getByText(/树洞朋友/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '我有点焦虑' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect(screen.getByText('我有点焦虑')).toBeTruthy()
    expect(await screen.findByText(/焦虑的时候/)).toBeTruthy()
    expect(screen.getAllByText('模拟回复').length).toBeGreaterThan(0)
  })

  it('心情精灵可点选并随记录保存与回看', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '有点累' }))
    fireEvent.change(screen.getByLabelText('今天的心情'), {
      target: { value: '带精灵的记录' },
    })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))

    const saved = JSON.parse(window.localStorage.getItem('xiaow.moodEntries.v1') ?? '[]')
    expect(saved[0].sticker).toBe('cloud')

    fireEvent.click(screen.getByRole('button', { name: '心情历史' }))
    expect(screen.getByText('带精灵的记录')).toBeTruthy()
  })

  it('极简纯粹化：无快捷胶囊栏，欢迎语仍可一键带入倾诉', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    expect(document.querySelector('.ai-prompt-chips')).toBeNull()
    expect(document.querySelector('.ai-prompt-chip')).toBeNull()
    expect(screen.queryByRole('group', { name: '快捷倾诉' })).toBeNull()
    // 首条欢迎气泡内的轻量链接仍可一键填入一句倾诉
    const welcomeLink = document.querySelector('.message-link') as HTMLButtonElement
    expect(welcomeLink).not.toBeNull()
    fireEvent.click(welcomeLink)
    const input = screen.getByLabelText('写下想说的话') as HTMLInputElement
    expect(input.value).toContain('今天有点累')
  })

  it('点击卡通伴侣可摸摸头并获得治愈短句', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.click(screen.getByRole('button', { name: '摸摸小W的头' }))
    expect(screen.getByRole('status').textContent?.length).toBeGreaterThan(0)
  })

  it('模拟回复的表情标签解析为表情卡且原文不泄露', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '我有点焦虑' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    expect(await screen.findByText(/焦虑的时候/)).toBeTruthy()
    expect(screen.getByText('给你大抱抱')).toBeTruthy()
    expect(screen.queryByText(/\[sticker:/)).toBeNull()
  })

  it('可通过发个小表情直接触发陪伴回复', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.click(screen.getByRole('button', { name: '发个小表情' }))
    fireEvent.click(screen.getByRole('button', { name: '发送表情：求抱抱' }))

    expect(screen.getByText('求抱抱，可以吗？')).toBeTruthy()
    expect(await screen.findByText(/先抱一下/)).toBeTruthy()
  })

  it('深呼吸引导可展开按节拍收起', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.click(screen.getByRole('button', { name: '和小W一起深呼吸' }))

    expect(screen.getByText('慢慢吸气')).toBeTruthy()
    expect(screen.getByText(/第 1\/3 次/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(screen.queryByText('慢慢吸气')).toBeNull()
  })

  it('历史页可切换月份并定位到指定日期', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '某天的记录' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    expect(screen.getByText('共 1 条记录')).toBeTruthy()

    const now = new Date()
    const cell = screen.getByRole('gridcell', {
      name: new RegExp(`${now.getMonth() + 1}月${now.getDate()}日`),
    })
    fireEvent.click(cell)
    expect(document.querySelector('.history-focus-title')?.textContent).toContain('的记录')
    fireEvent.click(screen.getByRole('button', { name: '查看全部记录' }))
    expect(document.querySelector('.history-focus-title')).toBeNull()

    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    fireEvent.click(screen.getByRole('button', { name: '上个月' }))
    expect(screen.getByText(`${previous.getFullYear()}年${previous.getMonth() + 1}月`)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '下个月' }))
    expect(screen.getByText(`${now.getFullYear()}年${now.getMonth() + 1}月`)).toBeTruthy()
  })

  it('点击历史记录卡片可查看完整内容', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '完整内容测试' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))

    fireEvent.click(screen.getByRole('button', { name: /查看 .* 的完整记录/ }))
    expect(screen.getByRole('dialog', { name: '完整记录' })).toBeTruthy()
    expect(screen.getAllByText('完整内容测试').length).toBeGreaterThan(1)
    fireEvent.click(screen.getByRole('button', { name: '关闭详情' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('历史页统计从真实记录推导', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '小确幸' }))
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '开心的一天' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))

    const values = Array.from(document.querySelectorAll('.history-stat strong')).map((el) => el.textContent)
    expect(values).toEqual(['1', '100%', '5.0', '1'])
  })

  it('无记录时历史页展示温柔空状态', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '心情历史' }))
    expect(screen.getByText(/这里还空着/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '去记录今天的心情' })).toBeTruthy()
  })

  it('可收藏温暖瞬间并从收藏列表回看', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '我有点焦虑' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText(/焦虑的时候/)

    fireEvent.click(screen.getByRole('button', { name: '收藏温暖瞬间' }))
    expect(screen.getByText('收藏的温暖瞬间 · 1')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '收藏的温暖瞬间 · 1' }))
    expect(screen.getAllByText(/焦虑的时候/).length).toBeGreaterThan(1)
  })

  it('再抱一次会触发小W的抱抱动作', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '求抱抱' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    expect(await screen.findByText(/先抱一下/)).toBeTruthy()
    expect(document.querySelector('.buddy--action-hug')).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '再抱一次' }))
    expect(document.querySelector('.buddy--action-hug')).not.toBeNull()
    expect(screen.getByText('小W 又抱紧了一点')).toBeTruthy()
  })

  it('隐私说明明确数据仅存本地', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '隐私说明' }))
    expect(screen.getByText(/不会自动上传到云端/)).toBeTruthy()
  })

  it('语音入口进入独立通话页，返回后文字聊天记录保留', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '语音前的一条文字消息' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))

    fireEvent.click(screen.getByRole('button', { name: '语音通话' }))
    expect(screen.getByRole('heading', { name: '和小W聊一会儿' })).toBeTruthy()
    expect(screen.getByText('准备好了吗？我们聊一会儿吧')).toBeTruthy()
    expect(screen.queryByLabelText('写下想说的话')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '返回文字聊天' }))
    expect(screen.getByText('语音前的一条文字消息')).toBeTruthy()
    expect(screen.getByLabelText('写下想说的话')).toBeTruthy()
  })

  it('极简去重：无独立横幅/气泡标签/收藏空卡片/悬浮云朵，声明为欢迎消息下浅灰小字', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    expect(document.querySelector('.chat-notice')).toBeNull()
    expect(document.querySelector('.suggest-chips')).toBeNull()
    expect(screen.queryByText('收藏的温暖瞬间 · 0')).toBeNull()
    expect(document.querySelector('.floating-mascot')).toBeNull()
    const disclaimer = document.querySelector('.chat-disclaimer')?.textContent ?? ''
    expect(disclaimer).toContain('树洞朋友')
    expect(disclaimer).toContain('不能替代专业心理咨询哦')
    // 冷硬的“声明感”已消除：与 mode 解耦后恒定温柔文案，任何态都不再漏出旧声明
    expect(disclaimer).not.toContain('不是心理医生')
    // 顶部摸摸头小W 与时段问候语仍保留
    expect(screen.getByRole('button', { name: '摸摸小W的头' })).toBeTruthy()
    expect(document.querySelector('.time-ambience')).not.toBeNull()
  })

  it('极简纯粹化：语音通话入口随输入切换、工具行两项、顶部标题中英对齐', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    // 空输入：柔和语音通话图标主按钮出现，发送按钮不渲染
    expect(screen.getByRole('button', { name: '语音通话' })).toBeTruthy()
    expect(document.querySelector('.voice-call-btn')).not.toBeNull()
    expect(screen.queryByRole('button', { name: '发送' })).toBeNull()
    // 旧工具行语音入口与大卡片均已移除，仅保留深呼吸 + 小表情
    expect(document.querySelector('.voice-entry')).toBeNull()
    expect(document.querySelector('.chat-mode-switch')).toBeNull()
    expect(document.querySelector('.mood-context-chip')).toBeNull()
    expect(document.querySelectorAll('.chat-tools > *').length).toBe(2)
    // 顶部正中标题：中文态为「小W」
    expect(document.querySelector('.chat-top-title')?.textContent).toBe('小W')
    // 免责声明已移出气泡，成为居中极浅灰系统提示小字
    expect(document.querySelector('.chat-system-note .chat-disclaimer')).not.toBeNull()
    // 输入文字后自动切换为发送按钮
    fireEvent.change(screen.getByLabelText('写下想说的话'), { target: { value: '想聊一会儿' } })
    expect(screen.getByRole('button', { name: '发送' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '语音通话' })).toBeNull()
  })

  it('产生多条对话后顶部欢迎区平滑折叠', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    expect(document.querySelector('.companion-chat.is-conversation-open')).toBeNull()
    fireEvent.change(screen.getByLabelText('写下想说的话'), {
      target: { value: '我有点焦虑' },
    })
    fireEvent.click(screen.getByRole('button', { name: '发送' }))
    await screen.findByText(/焦虑的时候/)
    expect(document.querySelector('.companion-chat.is-conversation-open')).not.toBeNull()
  })

  it('历史页情绪手账本：调色盘圆点/聊聊这天/治愈结语/悬浮云朵去重/统计结构保留', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '小确幸' }))
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '手账的一天' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    // 情绪调色盘：已记录日期下柔和圆点 + 图例
    expect(document.querySelectorAll('.history-cell-dot.is-palette').length).toBeGreaterThan(0)
    expect(document.querySelector('.history-palette-legend')).not.toBeNull()
    // 每条日记卡片的轻量「聊聊这天」入口
    expect(screen.getAllByRole('button', { name: '聊聊这天' }).length).toBeGreaterThan(0)
    // 时间轴末尾一句克制的治愈结语
    expect(screen.getByText(/每一天的情绪都值得被好好安放/)).toBeTruthy()
    // 右下角悬浮小云朵去重，顶部探头小云朵插画保留
    expect(document.querySelector('.floating-mascot')).toBeNull()
    expect(document.querySelector('.history-hero-buddy')).not.toBeNull()
    // 统计项 DOM 结构保留（无边框轻量排版仅 CSS 层）
    expect(document.querySelectorAll('.history-stat strong').length).toBe(4)
  })

  it('聊聊这天携带日记上下文跳转 AI 陪伴页继续倾诉', () => {
    render(<App />)
    fireEvent.change(screen.getByLabelText('今天的心情'), { target: { value: '想被记住的一天' } })
    fireEvent.click(screen.getByRole('button', { name: '保存今天的心情' }))
    fireEvent.click(screen.getAllByRole('button', { name: '聊聊这天' })[0])
    expect(screen.getByText(/想聊聊那天的心情：想被记住的一天/)).toBeTruthy()
  })
})
