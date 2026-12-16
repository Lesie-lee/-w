import { useId } from 'react'
import { useI18n } from '../lib/i18n'

/**
 * 全站唯一的小W 视觉组件 · 「水墨茶云」角色定稿
 * 宣纸米白云体 + 淡蓝灰水墨晕染 + 手绘墨线 + 弯笑眼 + 卷云纹小手
 * 青瓷茶杯（热气/冰裂纹）与朱砂小印在大尺寸呈现；纯呈现，无业务逻辑。
 */
export type XiaoWMood = 'idle' | 'happy' | 'thinking' | 'empathy' | 'listening'
export type MonsterMood = XiaoWMood

export type XiaoWAvatarVariant = 'hero' | 'chat' | 'pet' | 'inline'

interface XiaoWAvatarProps {
  mood?: XiaoWMood
  size?: number
  className?: string
  title?: string
  variant?: XiaoWAvatarVariant
}

interface ArtProps extends XiaoWAvatarProps {
  gradientId: string
}

const CLOUD_PATH =
  'M48 158 C30 158 22 146 26 130 C14 124 14 106 28 100 C24 82 38 68 56 72 C64 52 88 46 104 60 C118 48 142 52 148 72 C166 68 180 82 176 100 C190 106 190 124 178 130 C182 146 172 158 152 158 Z'

function AvatarArt({ mood = 'idle', gradientId, className = '', title, size = 120, variant = 'inline' }: ArtProps) {
  const thinking = mood === 'thinking'
  const listening = mood === 'listening'
  const wideSmile = mood === 'happy'
  const showTea = size >= 56 || variant === 'hero'

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`xiaow-avatar xiaow-avatar--${variant} wmonster ${className}`.trim()}
      role="img"
      aria-label={title ?? '小W · 水墨茶云'}
    >
      <defs>
        <radialGradient id={`${gradientId}-paper`} cx="40%" cy="26%" r="82%">
          <stop offset="0%" stopColor="#FDFBF6" />
          <stop offset="52%" stopColor="#F7F3EA" />
          <stop offset="100%" stopColor="#E8E3D7" />
        </radialGradient>
        <linearGradient id={`${gradientId}-wash`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#B8C7CF" stopOpacity="0.02" />
          <stop offset="62%" stopColor="#AEBEC8" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#94A9B6" stopOpacity="0.52" />
        </linearGradient>
        <linearGradient id={`${gradientId}-celadon`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#CBDDD2" />
          <stop offset="100%" stopColor="#8FAE9F" />
        </linearGradient>
        <filter id={`${gradientId}-washblur`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4.5" />
        </filter>
        <pattern id={`${gradientId}-grain`} width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="1.6" cy="1.6" r="0.5" fill="#B3AA9A" opacity="0.34" />
          <circle cx="5.4" cy="5" r="0.36" fill="#A79C8A" opacity="0.24" />
        </pattern>
      </defs>

      <ellipse className="xiaow-avatar__shadow wmonster-shadow" cx="100" cy="174" rx="42" ry="5" fill="rgba(58,58,54,0.13)" />

      <g className="xiaow-avatar__body wmonster-body">
        <path d={CLOUD_PATH} fill={`url(#${gradientId}-paper)`} />
        <path d={CLOUD_PATH} fill={`url(#${gradientId}-wash)`} opacity="0.85" />
        <ellipse cx="66" cy="126" rx="26" ry="20" fill="#AEBEC8" opacity="0.3" filter={`url(#${gradientId}-washblur)`} />
        <ellipse cx="140" cy="124" rx="28" ry="18" fill="#A6B7C2" opacity="0.26" filter={`url(#${gradientId}-washblur)`} />
        <ellipse cx="102" cy="152" rx="64" ry="15" fill="#94A9B6" opacity="0.34" filter={`url(#${gradientId}-washblur)`} />
        <path d={CLOUD_PATH} fill={`url(#${gradientId}-grain)`} opacity="0.16" />
        <path d={CLOUD_PATH} fill="none" stroke="#3B3B38" strokeWidth="2.1" strokeLinejoin="round" />
        <path d={CLOUD_PATH} fill="none" stroke="#3B3B38" strokeWidth="0.7" strokeLinejoin="round" opacity="0.3" transform="translate(1.2 1.2)" />
        <path d="M46 96 C52 80 66 72 80 72" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.4" />
      </g>

      <g className="xiaow-avatar__arms" fill="none" stroke="#3B3B38" strokeWidth="1.9" strokeLinecap="round" opacity="0.78">
        <path d="M58 128 C44 124 40 140 52 144 C60 147 66 138 60 132" />
      </g>

      <g className="xiaow-avatar__eyes wmonster-eyes" fill="none" stroke="#33332F" strokeWidth="4.2" strokeLinecap="round">
        {listening ? (
          <>
            <ellipse cx="78" cy="106" rx="6" ry="9" fill="#33332F" stroke="none" />
            <ellipse cx="122" cy="106" rx="6" ry="9" fill="#33332F" stroke="none" />
          </>
        ) : thinking ? (
          <>
            <path d="M70 106 Q81 97 92 106" />
            <path d="M110 105 L130 105" strokeWidth="3.4" />
          </>
        ) : (
          <>
            <path d="M70 106 Q81 94 92 106" />
            <path d="M108 106 Q119 94 130 106" />
          </>
        )}
      </g>

      <g className="xiaow-avatar__mouth wmonster-mouth" fill="none" stroke="#4A4944" strokeWidth="2.2" strokeLinecap="round">
        {wideSmile ? (
          <path d="M86 124 Q100 142 114 124" strokeWidth="2.8" />
        ) : thinking ? (
          <path d="M92 128 Q100 124 108 128" />
        ) : (
          <path d="M89 125 Q100 136 111 125" />
        )}
      </g>

      <g className="xiaow-avatar__blush wmonster-blush">
        <ellipse cx="52" cy="123" rx="9" ry="4.2" fill="#C79C8C" opacity="0.2" />
        <ellipse cx="148" cy="123" rx="9" ry="4.2" fill="#C79C8C" opacity="0.2" />
      </g>

      {showTea && (
        <g className="xiaow-avatar__tea">
          <g fill="none" stroke="#9FAFBA" strokeWidth="1.6" strokeLinecap="round" opacity="0.52">
            <path d="M141 126 C136 118 145 113 140 105" />
            <path d="M150 124 C146 115 155 110 151 101" />
            <path d="M159 126 C155 119 163 114 159 107" />
          </g>
          <path d="M131 135 Q133 153 150 155 Q167 153 169 135 Z" fill={`url(#${gradientId}-celadon)`} stroke="#6F8C7E" strokeWidth="1.4" />
          <ellipse cx="150" cy="135" rx="19" ry="5.6" fill="#B7CEC1" stroke="#6F8C7E" strokeWidth="1.3" />
          <ellipse cx="150" cy="135.6" rx="15" ry="3.8" fill="#C79A6B" opacity="0.92" />
          <g fill="none" stroke="#E8F1EB" strokeWidth="0.7" opacity="0.6">
            <path d="M139 139 L136 147 M150 140 L150 152 M161 139 L164 147" />
          </g>
          <ellipse cx="150" cy="155" rx="8.5" ry="2.2" fill="#86A797" stroke="#6F8C7E" strokeWidth="1" />
        </g>
      )}

      {showTea && (
        <g className="xiaow-avatar__seal">
          <rect x="171" y="161" width="20" height="20" rx="2.5" fill="#C4442E" />
          <text x="181" y="175" textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFF8F0" fontFamily="serif">W</text>
        </g>
      )}
    </svg>
  )
}

export function XiaoWAvatar({ size = 120, mood = 'idle', className = '', title, variant = 'inline' }: XiaoWAvatarProps) {
  const { t } = useI18n()
  const rawId = useId()
  const gradientId = `xw-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`
  return <AvatarArt mood={mood} gradientId={gradientId} className={className} title={title ?? t('小W · 云朵精灵')} size={size} variant={variant} />
}
