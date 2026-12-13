import { useCallback, useEffect, useRef, useState } from 'react'
import type { Route } from '../types'
import { useI18n } from '../lib/i18n'
import { XiaoWAvatar } from './XiaoWAvatar'

/**
 * 全局悬浮卡通伙伴（小W）
 * - 纯前端交互：全屏自由拖动 + 边缘吸附 + 点击/双击 + 台词气泡
 * - 不发起任何网络请求，位置记忆存 localStorage
 * - 仅新增挂载，不影响现有页面业务
 */
const STORAGE_KEY = 'xiaow.floatingMascot.pos.v1'
const SIZE = 64
const EDGE_GAP = 12
const TOP_SAFE = 64 // 拖动时的顶部安全线
const DEFAULT_TOP = 124 // 默认落点：避开首页「呼吸着陆」与作者页「查看详情/刷新」
const DEFAULT_RIGHT_GAP = 50 // 默认距右缘：保持右上角视觉，同时不压住顶部控件
const BOTTOM_SAFE = 92 // 底部 Tab 导航栏上方（bottom-nav 高约 76 + 安全边距）
const DRAG_THRESHOLD = 5 // 移动 <5px 视为点击
const IDLE_MS = 15000 // 15s 无操作休眠

interface SavedPos { x: number; y: number; edge: 'left' | 'right' }

/** 小W 治愈台词：支持按页面/时段随机 */
const LINES: Array<{ text: string; routes?: Route[] }> = [
  { text: '慢慢来，我一直陪着你。' },
  { text: '你已经做得很好了，真的。' },
  { text: '深呼吸，把今天交给我吧。' },
  { text: '累了就歇一会儿，没关系的。' },
  { text: '你的感受都很重要，我都接住。' },
  { text: '今晚也要好好睡一觉哦。', routes: undefined },
  { text: '我在这里，随时都在。' },
  { text: '帮你盯着回信哦，放心～', routes: ['author'] },
  { text: '信箱有你的悄悄话，我帮你看着。', routes: ['author'] },
  { text: '今天心情怎么样？我陪你记下来。', routes: ['mood', 'history'] },
]

function readSaved(): SavedPos | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as SavedPos
    if (typeof p.x === 'number' && typeof p.y === 'number' && (p.edge === 'left' || p.edge === 'right')) return p
    return null
  } catch {
    return null
  }
}

export function FloatingMascot({ route }: { route: Route }) {
  const { t } = useI18n()
  const [pos, setPos] = useState<SavedPos | null>(null)
  const [dragging, setDragging] = useState(false)
  const [dormant, setDormant] = useState(false)
  const [bubble, setBubble] = useState<string | null>(null)
  const [pop, setPop] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  // 拖动会话状态（用 ref 避免闭包陈旧）
  const drag = useRef<{
    active: boolean; startX: number; startY: number; baseX: number; baseY: number
    moved: boolean; pointerId: number | null; lastIdle: number; baseDormant: boolean
  }>({ active: false, startX: 0, startY: 0, baseX: 0, baseY: 0, moved: false, pointerId: null, lastIdle: 0, baseDormant: false })

  const idleTimer = useRef<number | undefined>(undefined)

  // 读取记忆位置（初始化）
  useEffect(() => {
    const saved = readSaved()
    if (saved) setPos(saved)
  }, [])

  // 15s 无操作 → 休眠
  const armIdle = useCallback(() => {
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setDormant(true), IDLE_MS)
  }, [])

  const wake = useCallback(() => {
    setDormant(false)
    armIdle()
  }, [armIdle])

  useEffect(() => {
    armIdle()
    return () => window.clearTimeout(idleTimer.current)
  }, [armIdle])

  // 台词选择：优先页面态，否则通用
  const pickLine = useCallback(() => {
    const pageLines = LINES.filter((l) => !l.routes || l.routes.includes(route))
    const pool = pageLines.length ? pageLines : LINES.filter((l) => !l.routes)
    const hour = new Date().getHours()
    const night = hour >= 22 || hour < 6
    const nightLine = pool.find((l) => l.text.includes('睡') || l.text.includes('今晚'))
    const candidate = night && nightLine ? nightLine : pool[Math.floor(Math.random() * pool.length)]
    return candidate.text
  }, [route])

  const showBubble = useCallback((text: string) => {
    setBubble(text)
    window.clearTimeout((showBubble as unknown as { t?: number }).t)
    ;(showBubble as unknown as { t?: number }).t = window.setTimeout(() => setBubble(null), 3500)
  }, [])

  // 计算吸附后的坐标
  const snapTo = useCallback((_x: number, y: number, edge: 'left' | 'right') => {
    const maxX = window.innerWidth - SIZE
    const cx = edge === 'left' ? EDGE_GAP : maxX - EDGE_GAP
    const cy = Math.max(TOP_SAFE, Math.min(y, window.innerHeight - BOTTOM_SAFE - SIZE))
    return { x: cx, y: cy, edge }
  }, [])

  const persist = useCallback((p: SavedPos) => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p)) } catch { /* ignore */ }
  }, [])

  // ── 指针拖动（统一 Touch/Mouse）──
  const onPointerDown = useCallback((e: React.PointerEvent) => {
    const d = drag.current
    d.active = true
    d.moved = false
    d.pointerId = e.pointerId
    d.startX = e.clientX
    d.startY = e.clientY
    const cur = pos ?? { x: window.innerWidth - SIZE - DEFAULT_RIGHT_GAP, y: DEFAULT_TOP, edge: 'right' as const }
    d.baseX = cur.x
    d.baseY = cur.y
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    setDragging(true)
  }, [pos])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const d = drag.current
    if (!d.active) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (Math.abs(dx) >= DRAG_THRESHOLD || Math.abs(dy) >= DRAG_THRESHOLD) d.moved = true
    if (!d.moved) return
    const rawX = Math.max(EDGE_GAP, Math.min(d.baseX + dx, window.innerWidth - SIZE - EDGE_GAP))
    const rawY = Math.max(TOP_SAFE, Math.min(d.baseY + dy, window.innerHeight - BOTTOM_SAFE - SIZE))
    setPos({ x: rawX, y: rawY, edge: rawX < window.innerWidth / 2 ? 'left' : 'right' })
  }, [])

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    const d = drag.current
    if (!d.active) return
    d.active = false
    setDragging(false)
    ;(e.currentTarget as HTMLElement).releasePointerCapture?.(d.pointerId as number)
    armIdle()

    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    const isClick = !d.moved && Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD

    if (isClick) {
      // 单击：Q 弹 + 台词；双击：相对首次点击前的状态切换休眠/唤醒
      const now = Date.now()
      if (now - d.lastIdle < 300) {
        setDormant(!d.baseDormant)
        if (d.baseDormant) armIdle()
        setBubble(null)
        d.lastIdle = 0
      } else {
        d.baseDormant = dormant
        wake()
        setPop(true)
        window.setTimeout(() => setPop(false), 420)
        showBubble(pickLine())
        d.lastIdle = now
      }
    } else {
      wake()
      // 拖动结束：平滑吸附到最近边缘
      const cur = pos
      if (cur) {
        const edge = cur.x < window.innerWidth / 2 ? 'left' : 'right'
        const snapped = snapTo(cur.x, cur.y, edge)
        setPos(snapped)
        persist(snapped)
      }
      d.lastIdle = 0
    }
  }, [pos, dormant, wake, armIdle, showBubble, pickLine, snapTo, persist])

  const onPointerCancel = useCallback(() => {
    const d = drag.current
    d.active = false
    setDragging(false)
    wake()
  }, [wake])

  // 初始化默认位置（若未记忆）
  const defaultPos = pos ?? { x: window.innerWidth - SIZE - DEFAULT_RIGHT_GAP, y: DEFAULT_TOP, edge: 'right' as const }
  const shownPos = pos ?? defaultPos

  // 页面切换不重置位置（pos 状态跨路由保留）

  return (
    <div
      ref={ref}
      className={`floating-mascot ${dormant ? 'is-dormant' : ''} ${dragging ? 'is-dragging' : ''}`}
      style={{
        transform: `translate(${shownPos.x}px, ${shownPos.y}px)`,
        width: SIZE,
        height: SIZE,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      role="button"
      tabIndex={0}
      aria-label={t('小W 悬浮伙伴，可拖动或点击互动')}
    >
      <div className={`floating-mascot__body ${pop ? 'is-pop' : ''}`}>
        <XiaoWAvatar size={SIZE} mood={dormant ? 'thinking' : 'idle'} variant="inline" />
      </div>
      {bubble && (
        <div className={`floating-mascot__bubble ${shownPos.edge === 'left' ? 'is-left' : 'is-right'}`} role="status">
          {t(bubble)}
        </div>
      )}
    </div>
  )
}
