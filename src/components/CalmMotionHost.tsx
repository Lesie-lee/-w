import { useEffect } from 'react'

/**
 * 纯视觉微动效宿主：只观察 DOM 的呈现变化，在发小表情/切换模式时给小W光晕
 * 触发一次克制暖色扩散；不参与任何业务状态，不读写 localStorage，不发网络请求。
 * prefers-reduced-motion 下直接不注册观察，实现无障碍降级。
 */
export function CalmMotionHost() {
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return
    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    let stickerCount = 0
    let lastMode: string | null = null
    let timer: number | null = null

    const pulse = () => {
      const aura = document.querySelector('.buddy-strip .buddy-aura')
      if (!(aura instanceof HTMLElement)) return
      aura.classList.remove('is-warm-pulse')
      void aura.offsetWidth // 强制回流以重启动画
      aura.classList.add('is-warm-pulse')
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => aura.classList.remove('is-warm-pulse'), 1400)
    }

    const observer = new MutationObserver(() => {
      // 贴纸气泡新增：发了个小表情
      const bubbles = document.querySelectorAll('.quick-sticker-bubble')
      if (bubbles.length > stickerCount) {
        stickerCount = bubbles.length
        pulse()
      } else if (bubbles.length < stickerCount) {
        stickerCount = bubbles.length // 离开陪伴页后重置基准
      }

      // 模式胶囊高亮变化：切换对话模式
      const active = document.querySelector('.chat-mode-pill.is-active')
      const label = active?.textContent?.trim() ?? null
      if (label === null) {
        lastMode = null
      } else {
        if (lastMode !== null && label !== lastMode) pulse()
        lastMode = label
      }
    })

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    })

    return () => {
      observer.disconnect()
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [])

  return null
}
