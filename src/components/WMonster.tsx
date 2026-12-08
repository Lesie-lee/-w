import { useId } from 'react'

export type MonsterMood = 'idle' | 'happy' | 'thinking' | 'empathy' | 'listening'

interface WMonsterProps {
  mood?: MonsterMood
  size?: number
  className?: string
  title?: string
}

interface MonsterArtProps extends WMonsterProps {
  gradientId: string
}

const FUR_Tufts = [
  { cx: 100, cy: 46, r: 28 },
  { cx: 66, cy: 54, r: 24 },
  { cx: 134, cy: 54, r: 24 },
  { cx: 44, cy: 78, r: 21 },
  { cx: 156, cy: 78, r: 21 },
  { cx: 36, cy: 108, r: 19 },
  { cx: 164, cy: 108, r: 19 },
  { cx: 40, cy: 138, r: 17 },
  { cx: 160, cy: 138, r: 17 },
  { cx: 60, cy: 158, r: 16 },
  { cx: 140, cy: 158, r: 16 },
  { cx: 100, cy: 166, r: 18 },
  { cx: 80, cy: 40, r: 18 },
  { cx: 120, cy: 40, r: 18 },
]

function MonsterArt({ mood = 'idle', gradientId, className = '', title, size = 120 }: MonsterArtProps) {
  const happy = mood === 'happy' || mood === 'empathy'
  const thinking = mood === 'thinking'
  const listening = mood === 'listening'

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`wmonster ${className}`.trim()}
      role="img"
      aria-label={title ?? '小W · 软绒绒小怪兽'}
    >
      <defs>
        <radialGradient id={`${gradientId}-body`} cx="42%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="52%" stopColor="#F4F8F7" />
          <stop offset="84%" stopColor="#DCE8E8" />
          <stop offset="100%" stopColor="#C6D8DA" />
        </radialGradient>
        <radialGradient id={`${gradientId}-eye`} cx="34%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#5B6B72" />
          <stop offset="60%" stopColor="#2E3A42" />
          <stop offset="100%" stopColor="#1D262C" />
        </radialGradient>
        <linearGradient id={`${gradientId}-foot`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#B9CFD6" />
          <stop offset="100%" stopColor="#9FBCC4" />
        </linearGradient>
        <filter id={`${gradientId}-soft`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.1" />
        </filter>
      </defs>

      <ellipse className="wmonster-shadow" cx="100" cy="182" rx="50" ry="7" fill="rgba(72, 96, 84, 0.16)" />

      <g className="wmonster-feet">
        <ellipse cx="76" cy="170" rx="14" ry="9" fill={`url(#${gradientId}-foot)`} />
        <ellipse cx="124" cy="170" rx="14" ry="9" fill={`url(#${gradientId}-foot)`} />
        <ellipse cx="76" cy="169" rx="8" ry="4" fill="#DCE9ED" opacity="0.75" />
        <ellipse cx="124" cy="169" rx="8" ry="4" fill="#DCE9ED" opacity="0.75" />
      </g>

      <g className="wmonster-body">
        {FUR_Tufts.map((tuft, index) => (
          <circle
            key={index}
            cx={tuft.cx}
            cy={tuft.cy}
            r={tuft.r}
            fill={`url(#${gradientId}-body)`}
          />
        ))}
        <ellipse cx="100" cy="110" rx="64" ry="62" fill={`url(#${gradientId}-body)`} />
        <ellipse cx="78" cy="68" rx="30" ry="22" fill="#FFFFFF" opacity="0.55" filter={`url(#${gradientId}-soft)`} />
        <path d="M50 94 Q56 72 72 64" stroke="#FFFFFF" strokeWidth="3" opacity="0.7" fill="none" strokeLinecap="round" />
        <path d="M150 92 Q146 74 132 66" stroke="#FFFFFF" strokeWidth="2.4" opacity="0.45" fill="none" strokeLinecap="round" />
      </g>

      <g className="wmonster-eyes">
        {happy ? (
          <>
            <path d="M64 104 Q77 88 90 104" stroke="#28333A" strokeWidth="5.5" fill="none" strokeLinecap="round" />
            <path d="M110 104 Q123 88 136 104" stroke="#28333A" strokeWidth="5.5" fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="77" cy="100" rx={listening ? 9 : 11} ry={thinking ? 12.6 : 13.5} fill={`url(#${gradientId}-eye)`} />
            <ellipse cx="123" cy="100" rx={listening ? 9 : 11} ry={thinking ? 12.6 : 13.5} fill={`url(#${gradientId}-eye)`} />
            <circle cx="73.4" cy="95.6" r="3.6" fill="#FFFFFF" />
            <circle cx="119.4" cy="95.6" r="3.6" fill="#FFFFFF" />
            <circle cx="81" cy="105" r="1.7" fill="#FFFFFF" opacity="0.8" />
            <circle cx="127" cy="105" r="1.7" fill="#FFFFFF" opacity="0.8" />
          </>
        )}
      </g>

      <g className="wmonster-blush">
        <ellipse cx="52" cy="124" rx="12" ry="7" fill="#F2B9B4" opacity="0.72" />
        <ellipse cx="148" cy="124" rx="12" ry="7" fill="#F2B9B4" opacity="0.72" />
      </g>

      <g className="wmonster-mouth">
        {happy ? (
          <>
            <path d="M86 124 Q100 142 114 124" stroke="#9A6A63" strokeWidth="3.6" fill="none" strokeLinecap="round" />
            <path d="M93 131 Q100 141 107 131 Z" fill="#E89C96" />
          </>
        ) : thinking ? (
          <path d="M93 130 Q100 135 107 130" stroke="#9A6A63" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        ) : (
          <>
            <path d="M90 128 Q100 137 110 128" stroke="#9A6A63" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <path d="M96 133 Q100 138 104 133 Z" fill="#E89C96" />
          </>
        )}
      </g>
    </svg>
  )
}

export function WMonster({ size = 120, mood = 'idle', className = '', title }: WMonsterProps) {
  const rawId = useId()
  const gradientId = `wm-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`
  return <MonsterArt mood={mood} gradientId={gradientId} className={className} title={title} size={size} />
}
