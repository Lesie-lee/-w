import type { StickerKey } from '../lib/stickers'

interface MoodStickerProps {
  sticker?: unknown
  size?: number
  className?: string
}

function Face({ cx, cy, color = '#6b6455' }: { cx: number; cy: number; color?: string }) {
  return (
    <g>
      <circle cx={cx - 6} cy={cy} r="1.7" fill={color} />
      <circle cx={cx + 6} cy={cy} r="1.7" fill={color} />
      <path
        d={`M${cx - 3.2} ${cy + 4.5} Q${cx} ${cy + 7.8} ${cx + 3.2} ${cy + 4.5}`}
        stroke={color}
        strokeWidth="1.5"
        fill="none"
        strokeLinecap="round"
      />
      <ellipse cx={cx - 10} cy={cy + 3} rx="3" ry="1.8" fill="#efc4bb" opacity="0.85" />
      <ellipse cx={cx + 10} cy={cy + 3} rx="3" ry="1.8" fill="#efc4bb" opacity="0.85" />
    </g>
  )
}

export function MoodSticker({ sticker, size = 46, className = '' }: MoodStickerProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 48 48',
    className: `sticker ${className}`.trim(),
    'aria-hidden': true as const,
  }

  switch (sticker as StickerKey) {
    case 'cloud':
      return (
        <svg {...common}>
          <path
            d="M12 34 Q5 34 5 27 Q5 21 12 20 Q14 13 22 13 Q31 13 33 21 Q42 21 42 29 Q42 34 36 34 Z"
            fill="#dee7da"
          />
          <Face cx={24} cy={26} />
        </svg>
      )
    case 'sun':
      return (
        <svg {...common}>
          <g stroke="#e9c98f" strokeWidth="2.6" strokeLinecap="round">
            <path d="M24 4 L24 9" /><path d="M24 39 L24 44" />
            <path d="M4 24 L9 24" /><path d="M39 24 L44 24" />
            <path d="M10 10 L13.5 13.5" /><path d="M34.5 34.5 L38 38" />
            <path d="M38 10 L34.5 13.5" /><path d="M13.5 34.5 L10 38" />
          </g>
          <circle cx="24" cy="24" r="13.5" fill="#f5dfb6" />
          <Face cx={24} cy={23} />
        </svg>
      )
    case 'star':
      return (
        <svg {...common}>
          <path
            d="M24 5 L29 18.5 L43 19.5 L32.5 28 L36 42 L24 34 L12 42 L15.5 28 L5 19.5 L19 18.5 Z"
            fill="#e8dcf0"
            stroke="#e8dcf0"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <Face cx={24} cy={24} />
        </svg>
      )
    case 'leaf':
      return (
        <svg {...common}>
          <path
            d="M24 43 C24 25 33 10 43 7 C43 25 34 40 24 43 Z"
            fill="#d5e3cd"
            stroke="#d5e3cd"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M24 42 Q31 26 41 11" stroke="#b3c9a9" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <Face cx={28} cy={29} />
        </svg>
      )
    case 'heart':
      return (
        <svg {...common}>
          <path
            d="M24 42 C10 32 5 25 5 18 C5 11 13 9 17 15 C19.5 10.5 28.5 10.5 31 15 C35 9 43 11 43 18 C43 25 38 32 24 42 Z"
            fill="#f3d0c8"
          />
          <Face cx={24} cy={22} />
        </svg>
      )
    case 'moon':
      return (
        <svg {...common}>
          <path
            d="M33 5 A19 19 0 1 0 43 35 A16 16 0 1 1 33 5 Z"
            fill="#dedaed"
          />
          <Face cx={26} cy={25} />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <circle cx="24" cy="24" r="16" fill="#eee7dd" />
          <Face cx={24} cy={23} color="#9a8c7c" />
        </svg>
      )
  }
}
