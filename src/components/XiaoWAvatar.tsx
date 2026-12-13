import { useId } from 'react'
import { useI18n } from '../lib/i18n'

/** 全站唯一的小W 视觉组件：中性极简 · 微颗粒云朵精灵（纯呈现，无业务逻辑）。 */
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
  'M58 158 C36 158 26 143 30 127 C18 119 18 101 30 92 C26 74 40 59 57 62 C66 44 87 40 100 51 C113 40 134 44 143 62 C160 59 174 74 170 92 C182 101 182 119 170 127 C174 143 164 158 142 158 Z'

function AvatarArt({ mood = 'idle', gradientId, className = '', title, size = 120, variant = 'inline' }: ArtProps) {
  const crescent = mood === 'happy' || mood === 'empathy'
  const thinking = mood === 'thinking'
  const listening = mood === 'listening'

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`xiaow-avatar xiaow-avatar--${variant} wmonster ${className}`.trim()}
      role="img"
      aria-label={title ?? '小W · 云朵精灵'}
    >
      <defs>
        <radialGradient id={`${gradientId}-body`} cx="40%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="54%" stopColor="#FCFBF8" />
          <stop offset="100%" stopColor="#EEECE6" />
        </radialGradient>
        <pattern id={`${gradientId}-grain`} width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1.4" cy="1.4" r="0.55" fill="#B9B3A8" opacity="0.42" />
          <circle cx="5" cy="4.6" r="0.4" fill="#A9A498" opacity="0.3" />
        </pattern>
      </defs>

      <ellipse className="xiaow-avatar__shadow wmonster-shadow" cx="100" cy="178" rx="46" ry="5.5" fill="rgba(70, 74, 68, 0.12)" />

      <g className="xiaow-avatar__antennae">
        <path d="M79 63 C73 50 67 46 62 44" stroke="#D8D4CB" strokeWidth="4.6" fill="none" strokeLinecap="round" />
        <path d="M121 63 C127 50 133 46 138 44" stroke="#D8D4CB" strokeWidth="4.6" fill="none" strokeLinecap="round" />
        <circle cx="61" cy="43" r="4.6" fill="#FCFBF8" stroke="#D8D4CB" strokeWidth="1.4" />
        <circle cx="139" cy="43" r="4.6" fill="#FCFBF8" stroke="#D8D4CB" strokeWidth="1.4" />
      </g>

      <g className="xiaow-avatar__body wmonster-body">
        <path d={CLOUD_PATH} fill={`url(#${gradientId}-body)`} stroke="rgba(96, 104, 98, 0.16)" strokeWidth="1.4" />
        <path d={CLOUD_PATH} fill={`url(#${gradientId}-grain)`} opacity="0.16" />
        <path d="M50 96 C55 79 68 70 80 68" stroke="#FFFFFF" strokeWidth="3" opacity="0.5" fill="none" strokeLinecap="round" />
      </g>

      <g className="xiaow-avatar__eyes wmonster-eyes">
        {crescent ? (
          <>
            <path d="M67 104 Q77 93 87 104" stroke="#2F353B" strokeWidth="4.6" fill="none" strokeLinecap="round" />
            <path d="M113 104 Q123 93 133 104" stroke="#2F353B" strokeWidth="4.6" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="77" cy="102" rx={listening ? 6.4 : 7} ry={thinking ? 10 : listening ? 10.4 : 11} fill="#2F353B" />
            <ellipse cx="123" cy="102" rx={listening ? 6.4 : 7} ry={thinking ? 10 : listening ? 10.4 : 11} fill="#2F353B" />
            <circle cx="74.6" cy="98" r="1.6" fill="#FFFFFF" opacity="0.45" />
            <circle cx="120.6" cy="98" r="1.6" fill="#FFFFFF" opacity="0.45" />
          </>
        )}
      </g>

      <g className="xiaow-avatar__blush wmonster-blush">
        <ellipse cx="53" cy="126" rx="10" ry="5" fill="#E8C7B8" opacity="0.52" />
        <ellipse cx="147" cy="126" rx="10" ry="5" fill="#E8C7B8" opacity="0.52" />
      </g>

      <g className="xiaow-avatar__mouth wmonster-mouth">
        {thinking ? (
          <path d="M94 130 Q100 134 106 130" stroke="#827872" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        ) : (
          <path d={crescent ? 'M89 126 Q100 138 111 126' : 'M91 129 Q100 136 109 129'} stroke="#827872" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        )}
      </g>
    </svg>
  )
}

export function XiaoWAvatar({ size = 120, mood = 'idle', className = '', title, variant = 'inline' }: XiaoWAvatarProps) {
  const { t } = useI18n()
  const rawId = useId()
  const gradientId = `xw-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`
  return <AvatarArt mood={mood} gradientId={gradientId} className={className} title={title ?? t('小W · 云朵精灵')} size={size} variant={variant} />
}
