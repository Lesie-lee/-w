import { describe, expect, it } from 'vitest'
import manifestRaw from '../../public/manifest.webmanifest?raw'
import swRaw from '../../public/sw.js?raw'
import htmlRaw from '../../index.html?raw'
import icon192 from '../../public/icons/icon-192.png?url'
import icon512 from '../../public/icons/icon-512.png?url'
import iconApple from '../../public/icons/apple-touch-icon.png?url'

const m = JSON.parse(manifestRaw)

describe('PWA 沉浸封装 — manifest 与静态壳配置', () => {
  it('manifest.name / short_name 为小W，独立全屏，背景与主题色柔和', () => {
    expect(m.name).toBe('小W')
    expect(m.short_name).toBe('小W')
    expect(m.display).toBe('standalone')
    expect(m.background_color).toBe('#f7f3ff')
    expect(m.theme_color).toBe('#f7f3ff')
    expect(m.start_url).toBe('./')
    expect(m.scope).toBe('./')
    expect(m.icons.length).toBeGreaterThanOrEqual(3)
  })

  it('声明 192 / 512 图标与 maskable 用途，且图标资源可解析', () => {
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
    expect(icon192).toMatch(/icon-192\.png/)
    expect(icon512).toMatch(/icon-512\.png/)
    expect(iconApple).toMatch(/apple-touch-icon\.png/)
  })

  it('index.html 引入 manifest / apple-touch-icon 并保留安全区与状态栏 meta', () => {
    expect(htmlRaw).toContain('rel="manifest"')
    expect(htmlRaw).toContain('manifest.webmanifest')
    expect(htmlRaw).toContain('apple-touch-icon')
    expect(htmlRaw).toContain('viewport-fit=cover')
    expect(htmlRaw).toContain('apple-mobile-web-app-capable')
    expect(htmlRaw).toContain('name="theme-color"')
  })

  it('Service Worker 放行所有 /api 动态请求，仅缓存静态壳', () => {
    expect(swRaw).toContain("request.method !== 'GET'")
    expect(swRaw).toContain("url.origin !== self.location.origin")
    expect(swRaw).toContain("includes('api')")
    expect(swRaw).toContain('cache.addAll(SHELL)')
    expect(swRaw).toMatch(/caches\.match\('\.\/index\.html'\)/)
    expect(/cache\.put\([^)]*api/i.test(swRaw)).toBe(false)
  })
})
