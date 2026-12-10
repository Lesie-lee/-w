import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '../App'
import { QUICK_STICKERS } from '../lib/quickStickers'

const CJK = /[\u4e00-\u9fa5]/

describe('发个小表情 — 真实表情视觉', () => {
  it('每个选项都带真实 Emoji 视觉 + 短标签 + 专属回应', () => {
    expect(QUICK_STICKERS.length).toBeGreaterThanOrEqual(6)
    for (const sticker of QUICK_STICKERS) {
      expect(sticker.emoji.trim().length).toBeGreaterThan(0)
      expect(CJK.test(sticker.emoji)).toBe(false) // 视觉是 Emoji，不是中文文字
      expect(sticker.emoji).not.toBe(sticker.label) // 不是把标签当"表情"敷衍
      expect(sticker.label.length).toBeGreaterThan(0)
      expect(sticker.label.length).toBeLessThanOrEqual(5)
      expect(sticker.reply.length).toBeGreaterThan(6)
    }
  })

  it('面板渲染出带表情符号的选项，而不是纯文字按钮列表', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.click(screen.getByRole('button', { name: '发个小表情' }))

    const panel = screen.getByRole('group', { name: '小表情面板' })
    const choices = Array.from(panel.querySelectorAll('button'))
    expect(choices.length).toBe(QUICK_STICKERS.length)

    for (const btn of choices) {
      const emoji = btn.querySelector('.sticker-choice__emoji')?.textContent?.trim() ?? ''
      const label = btn.querySelector('.sticker-choice__label')?.textContent?.trim() ?? ''
      expect(emoji.length).toBeGreaterThan(0)
      expect(CJK.test(emoji)).toBe(false)
      expect(label.length).toBeGreaterThan(0)
      expect(btn.getAttribute('aria-label')).toBe(`发送表情：${label}`)
    }
  })

  it('点击带表情选项后面板收起，渲染贴纸气泡与小W接纳回应', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'AI 陪伴' }))
    fireEvent.click(screen.getByRole('button', { name: '发个小表情' }))
    fireEvent.click(screen.getByRole('button', { name: '发送表情：叹口气' }))

    // 面板收起
    expect(screen.queryByRole('group', { name: '小表情面板' })).toBeNull()
    // 带表情的轻贴纸气泡
    const bubble = document.querySelector('.quick-sticker-bubble') as HTMLElement | null
    expect(bubble).not.toBeNull()
    expect(bubble?.querySelector('.quick-sticker-bubble__emoji')?.textContent?.trim()).toBe('😮‍💨')
    expect(bubble?.textContent).toContain('叹口气')
    // 小W专属接纳回应（含呼应 Emoji）
    await waitFor(() => {
      expect(screen.getByText(/听见了这口气/)).toBeTruthy()
    })
    expect(document.querySelector('.sticker-echo')?.textContent?.trim()).toBe('😮‍💨')
  })
})
