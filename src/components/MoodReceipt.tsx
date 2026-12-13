import { useEffect, useRef } from 'react'
import type { WeeklyDigest } from '../lib/wellness'
import { useI18n } from '../lib/i18n'

/**
 * 情绪便利店 · 复古治愈小票
 * - 拟物化票面（锯齿边缘 + 吐纸入场动画），仅做视觉预览。
 * - 「保存小票图片」用原生 Canvas 绘制导出高清 PNG 并触发下载，零第三方库。
 * - 数据来自 weeklyDigest 本地计算结果，零后端/API/数据库依赖。
 */

interface MoodReceiptProps {
  digest: WeeklyDigest
  onClose: () => void
}

function formatStamp(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}.${m}.${d}`
}

/** 按最大字符数折行（中文按字宽计）。 */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const ch of Array.from(text)) {
    const next = current + ch
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current)
      current = ch
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines
}

/** 在 canvas 上绘制带锯齿边缘的小票纸形路径。 */
function ticketPath(ctx: CanvasRenderingContext2D, w: number, h: number, tooth: number, depth: number) {
  ctx.beginPath()
  ctx.moveTo(0, depth)
  // 顶部锯齿
  for (let x = 0; x < w; x += tooth * 2) {
    ctx.lineTo(Math.min(x + tooth, w), 0)
    ctx.lineTo(Math.min(x + tooth * 2, w), depth)
  }
  ctx.lineTo(w, h - depth)
  // 底部锯齿（反向）
  for (let x = w; x > 0; x -= tooth * 2) {
    ctx.lineTo(Math.max(x - tooth, 0), h)
    ctx.lineTo(Math.max(x - tooth * 2, 0), h - depth)
  }
  ctx.closePath()
}

export function MoodReceipt({ digest, onClose }: MoodReceiptProps) {
  const { t, lang } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dateLabel = formatStamp(new Date())

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const drawReceipt = (canvas: HTMLCanvasElement) => {
    const scale = 3 // 高清导出
    const w = 320
    const h = 500
    canvas.width = w * scale
    canvas.height = h * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(scale, scale)

    // 纸张底色 + 锯齿裁剪
    ctx.fillStyle = '#FCF7EC'
    ticketPath(ctx, w, h, 8, 12)
    ctx.fill()
    ctx.save()
    ticketPath(ctx, w, h, 8, 12)
    ctx.clip()

    // 纸张温暖渐变
    const grad = ctx.createLinearGradient(0, 0, 0, h)
    grad.addColorStop(0, '#FEFBF3')
    grad.addColorStop(1, '#F6EEDC')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    // 细密横纹理
    ctx.strokeStyle = 'rgba(180, 160, 130, 0.07)'
    ctx.lineWidth = 1
    for (let y = 20; y < h; y += 6) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }

    ctx.textAlign = 'center'
    ctx.fillStyle = '#5B4B3A'

    // 抬头
    ctx.font = '700 25px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(t('小W情绪便利店'), w / 2, 66)
    ctx.font = '10px ui-monospace, "SFMono-Regular", monospace'
    ctx.fillStyle = '#9A8B78'
    ctx.fillText('* EMOTION CONVENIENCE STORE *', w / 2, 86)

    // 虚线
    const dash = (y: number) => {
      ctx.strokeStyle = '#C9B9A0'
      ctx.setLineDash([4, 4])
      ctx.beginPath()
      ctx.moveTo(24, y)
      ctx.lineTo(w - 24, y)
      ctx.stroke()
      ctx.setLineDash([])
    }
    dash(102)

    // 单号 / 日期
    ctx.font = '11px ui-monospace, "SFMono-Regular", monospace'
    ctx.fillStyle = '#8A7A66'
    ctx.textAlign = 'left'
    ctx.fillText(`NO. ${dateLabel.replace(/\./g, '')}-W`, 24, 124)
    ctx.textAlign = 'right'
    ctx.fillText(dateLabel, w - 24, 124)
    ctx.textAlign = 'center'

    // 条目
    const row = (label: string, value: string, y: number, accent = false) => {
      ctx.textAlign = 'left'
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.fillStyle = '#8A7A66'
      ctx.fillText(label, 24, y)
      ctx.textAlign = 'right'
      ctx.font = `${accent ? '700 ' : ''}15px "PingFang SC", "Microsoft YaHei", sans-serif`
      ctx.fillStyle = accent ? '#B4674F' : '#5B4B3A'
      ctx.fillText(value, w - 24, y)
    }
    row(t('本周记录'), lang === 'en' ? `${digest.days} days` : `${digest.days} 天`, 162)
    row(t('心情条数'), lang === 'en' ? `${digest.total} entries` : `${digest.total} 条`, 192)
    row(t('高频心情'), digest.topLabel ? t(digest.topLabel) : t('待记录'), 222, true)
    dash(244)

    // 寄语
    ctx.textAlign = 'left'
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = '#8A7A66'
    ctx.fillText(t('小W 想对你说'), 24, 268)
    ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = '#5B4B3A'
    const cheerLines = wrapText(ctx, t(digest.cheer), w - 48)
    cheerLines.slice(0, 4).forEach((line, i) => ctx.fillText(line, 24, 294 + i * 24))

    // 圆形治愈印章
    ctx.save()
    ctx.translate(w - 62, h - 96)
    ctx.rotate(-14 * Math.PI / 180)
    ctx.strokeStyle = 'rgba(190, 92, 76, 0.78)'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(0, 0, 36, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, 30, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = 'rgba(190, 92, 76, 0.86)'
    ctx.textAlign = 'center'
    ctx.font = '700 14px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(t('已治愈'), 0, -2)
    ctx.font = '700 10px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillText('♥ OK ♥', 0, 15)
    ctx.restore()

    // 底部寄语
    dash(h - 58)
    ctx.textAlign = 'center'
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = '#9A8B78'
    ctx.fillText(t('谢谢你认真生活 · 小W 一直都在'), w / 2, h - 34)
    ctx.font = '9px ui-monospace, monospace'
    ctx.fillText('THANK YOU · SEE YOU SOON', w / 2, h - 18)

    ctx.restore()
  }

  const saveImage = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    drawReceipt(canvas)
    try {
      const url = canvas.toDataURL('image/png')
      const link = document.createElement('a')
      link.href = url
      link.download = `${t('小W情绪便利店')}-${dateLabel}.png`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch {
      /* 极端环境下降级：静默，不阻断 */
    }
  }

  return (
    <div className="receipt-backdrop" onClick={onClose}>
      <div
        className="receipt-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('复古治愈小票预览')}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="receipt-close" aria-label={t('关闭小票预览')} onClick={onClose}>×</button>
        <p className="receipt-tip">{t('你的这一周，值得被好好收藏 ♡')}</p>

        <div className="receipt-printer" aria-hidden="true">
          <span className="receipt-printer-slot" />
        </div>
        <div className="receipt-paper" role="img" aria-label={lang === 'en'
          ? `${t('小W情绪便利店')} receipt: ${digest.days} days logged, top mood ${digest.topLabel ? t(digest.topLabel) : t('待记录')}`
          : `小W情绪便利店小票：本周记录 ${digest.days} 天，高频心情 ${digest.topLabel ?? '待记录'}`}>
          <div className="receipt-teeth receipt-teeth--top" aria-hidden="true" />
          <div className="receipt-paper-inner">
            <div className="receipt-shop">{t('小W情绪便利店')}</div>
            <div className="receipt-sub">* EMOTION CONVENIENCE STORE *</div>
            <div className="receipt-rule" />
            <div className="receipt-meta">
              <span>NO. {dateLabel.replace(/\./g, '')}-W</span>
              <span>{dateLabel}</span>
            </div>
            <div className="receipt-row"><span>{t('本周记录')}</span><strong>{lang === 'en' ? `${digest.days} days` : `${digest.days} 天`}</strong></div>
            <div className="receipt-row"><span>{t('心情条数')}</span><strong>{lang === 'en' ? `${digest.total} entries` : `${digest.total} 条`}</strong></div>
            <div className="receipt-row"><span>{t('高频心情')}</span><strong className="is-accent">{digest.topLabel ? t(digest.topLabel) : t('待记录')}</strong></div>
            <div className="receipt-rule" />
            <div className="receipt-note-label">{t('小W 想对你说')}</div>
            <p className="receipt-note">{t(digest.cheer)}</p>
            <div className="receipt-stamp" aria-hidden="true">
              <span>{t('已治愈')}</span>
              <span>♥ OK ♥</span>
            </div>
            <div className="receipt-rule" />
            <div className="receipt-footer">{t('谢谢你认真生活 · 小W 一直都在')}</div>
            <div className="receipt-footer-en">THANK YOU · SEE YOU SOON</div>
          </div>
          <div className="receipt-teeth receipt-teeth--bottom" aria-hidden="true" />
        </div>

        <div className="receipt-actions">
          <button type="button" className="receipt-save" onClick={saveImage}>{t('保存小票图片')}</button>
          <button type="button" className="receipt-cancel" onClick={onClose}>{t('关闭')}</button>
        </div>
        <canvas ref={canvasRef} className="receipt-canvas-host" aria-hidden="true" />
      </div>
    </div>
  )
}
