import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CalmMotionHost } from '../components/CalmMotionHost'
import landingRaw from '../components/BreathingLanding.tsx?raw'

describe('微动效无障碍降级', () => {
  it('呼吸着陆遮罩暴露 data-phase 供明暗联动，且不改计时逻辑', () => {
    expect(landingRaw).toContain('data-phase={phase.key}')
    expect(landingRaw).not.toContain('setInterval')
    expect(landingRaw).toContain('window.setTimeout')
  })

  it('reduced-motion 下不注册 MutationObserver（无障碍降级生效）', () => {
    let observed = false
    const observerCtor = class {
      constructor() { observed = true }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('MutationObserver', observerCtor)
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'),
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }))

    try {
      render(<CalmMotionHost />)
      expect(observed).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('正常动效模式下注册观察，且宿主不渲染可见 UI', () => {
    let observed = false
    const observerCtor = class {
      constructor() { observed = true }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('MutationObserver', observerCtor)
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }))

    try {
      const { container } = render(<CalmMotionHost />)
      expect(observed).toBe(true)
      expect(container.innerHTML).toBe('')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
