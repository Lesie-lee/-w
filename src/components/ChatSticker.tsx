import { CHAT_STICKERS, type ChatStickerKey } from '../lib/chatStickers'

interface ChatStickerProps {
  kind: ChatStickerKey
}

/** 原创治愈表情包卡片：抱抱 / 摸摸头 / 热茶 / 小太阳。纯 SVG + CSS 微动，无外部图片请求。 */
export function ChatSticker({ kind }: ChatStickerProps) {
  return (
    <div className={`chat-sticker chat-sticker--${kind}`}>
      <svg viewBox="0 0 72 72" aria-hidden="true">
        {kind === 'hug' && <HugArt />}
        {kind === 'pat' && <PatArt />}
        {kind === 'tea' && <TeaArt />}
        {kind === 'sun' && <SunArt />}
      </svg>
      <span>{CHAT_STICKERS[kind].label}</span>
    </div>
  )
}

function HugArt() {
  return (
    <g>
      <path
        className="sticker-float"
        d="M36 55 C19 44 12 35 12 26 C12 18 21 15 26 22 C29 17 36 17 39 23 C44 16 53 19 53 27 C53 35 48 44 36 55 Z"
        fill="#f3cfc7"
      />
      <path d="M17 40 Q9 36 10 29" stroke="#e3af9f" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M55 40 Q63 36 62 29" stroke="#e3af9f" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="29" cy="30" r="2" fill="#6b5b4f" />
      <circle cx="43" cy="30" r="2" fill="#6b5b4f" />
      <path d="M32 38 Q36 42 40 38" stroke="#6b5b4f" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path className="sticker-mini-heart" d="M60 13 C60 9 65 8 66 12 C68 8 73 9 73 13 C73 17 66 21 66 21 C66 21 60 17 60 13 Z" fill="#e9a9a0" />
    </g>
  )
}

function PatArt() {
  return (
    <g>
      <circle className="sticker-float" cx="36" cy="44" r="21" fill="#fffcf3" stroke="#e9dcc6" strokeWidth="2" />
      <path d="M24 41 Q24 38 27 38" stroke="#6b5b4f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M45 41 Q45 38 48 38" stroke="#6b5b4f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M31 50 Q36 54 41 50" stroke="#b98a72" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <ellipse cx="24" cy="47" rx="4" ry="2.4" fill="#efc4bb" />
      <ellipse cx="48" cy="47" rx="4" ry="2.4" fill="#efc4bb" />
      <g className="sticker-pat-hand">
        <ellipse cx="40" cy="18" rx="13" ry="8" fill="#f6dcc4" />
        <path d="M31 16 Q30 8 34 8 M37 14 Q37 6 41 7 M43 15 Q45 8 48 10" stroke="#f6dcc4" strokeWidth="4" fill="none" strokeLinecap="round" />
      </g>
    </g>
  )
}

function TeaArt() {
  return (
    <g>
      <path className="sticker-steam" d="M28 20 Q24 14 29 9" stroke="#cbb9a4" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path className="sticker-steam sticker-steam--2" d="M38 18 Q34 12 39 7" stroke="#cbb9a4" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path className="sticker-steam sticker-steam--3" d="M48 20 Q44 14 49 9" stroke="#cbb9a4" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M20 32 L22 57 Q23 62 36 62 Q49 62 50 57 L52 32 Z" fill="#e8f0e4" stroke="#cbdcc5" strokeWidth="2" />
      <path d="M52 38 Q63 38 61 47 Q59 53 51 51" stroke="#cbdcc5" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      <ellipse cx="36" cy="32" rx="16" ry="4.5" fill="#d9b98f" />
      <circle cx="30" cy="45" r="1.8" fill="#6b5b4f" />
      <circle cx="42" cy="45" r="1.8" fill="#6b5b4f" />
      <path d="M32 51 Q36 54 40 51" stroke="#6b5b4f" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  )
}

function SunArt() {
  return (
    <g>
      <g className="sticker-sun-rays" stroke="#e9c98f" strokeWidth="3.4" strokeLinecap="round">
        <path d="M36 7 L36 14" /><path d="M36 58 L36 65" />
        <path d="M7 36 L14 36" /><path d="M58 36 L65 36" />
        <path d="M15 15 L20 20" /><path d="M52 52 L57 57" />
        <path d="M57 15 L52 20" /><path d="M20 52 L15 57" />
      </g>
      <circle className="sticker-float" cx="36" cy="36" r="21" fill="#f5dfb6" />
      <circle cx="29" cy="33" r="2.2" fill="#6b5b4f" />
      <circle cx="43" cy="33" r="2.2" fill="#6b5b4f" />
      <path d="M28 42 Q36 50 44 42" stroke="#a8774d" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <ellipse cx="23" cy="39" rx="4" ry="2.4" fill="#efc4bb" />
      <ellipse cx="49" cy="39" rx="4" ry="2.4" fill="#efc4bb" />
    </g>
  )
}
