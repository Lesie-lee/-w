import { useEffect, useRef, useState } from 'react'
import type { BuddyAction } from '../lib/buddyActions'
import { WMonster, type MonsterMood } from './WMonster'

export type BuddyState = 'idle' | 'listening' | 'thinking' | 'empathy'

const PET_LINES = [
  '摸摸头，今天也辛苦啦。',
  '有你在，就已经很好了。',
  '慢慢来，我一直都在。',
  '累了就靠一会儿吧。',
  '你的感受，我都听见了。',
  '给自己一个小小的拥抱。',
  '没关系，今天也可以只做一点点。',
]

interface CompanionBuddyProps {
  state: BuddyState
  action?: BuddyAction
  onPet?: (line: string) => void
}

const MOOD_BY_STATE: Record<BuddyState, MonsterMood> = {
  idle: 'idle',
  listening: 'listening',
  thinking: 'thinking',
  empathy: 'empathy',
}

export function CompanionBuddy({ state, action = 'none', onPet }: CompanionBuddyProps) {
  const [petting, setPetting] = useState(false)
  const [line, setLine] = useState<string | null>(null)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [])

  const handlePet = () => {
    const next = PET_LINES[Math.floor(Math.random() * PET_LINES.length)]
    setLine(next)
    setPetting(true)
    onPet?.(next)
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      setPetting(false)
      setLine(null)
    }, 2800)
  }

  const hasAction = action !== 'none'
  const className = [
    'buddy',
    `buddy--${state}`,
    petting ? 'buddy--petting' : '',
    hasAction ? `buddy--action-${action}` : '',
  ].filter(Boolean).join(' ')

  return (
    <div className={className}>
      <div className="buddy-stage">
        <span className="buddy-aura" aria-hidden="true" />
        <span className="buddy-sparks" aria-hidden="true">
          <svg className="buddy-spark buddy-spark--1" viewBox="0 0 12 12"><path d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z" /></svg>
          <svg className="buddy-spark buddy-spark--2" viewBox="0 0 12 12"><path d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z" /></svg>
          <svg className="buddy-spark buddy-spark--3" viewBox="0 0 12 12"><path d="M6 0 L7.4 4.6 L12 6 L7.4 7.4 L6 12 L4.6 7.4 L0 6 L4.6 4.6 Z" /></svg>
        </span>
        <button
          type="button"
          className="buddy-button"
          onClick={handlePet}
          aria-label="摸摸小W的头"
          title="摸摸小W"
        >
          <WMonster mood={MOOD_BY_STATE[state]} className="buddy-main-monster" />

          <svg className="buddy-overlay" viewBox="0 0 200 200" aria-hidden="true">
            {state === 'thinking' && !hasAction && (
              <g className="buddy-thought">
                <circle cx="158" cy="52" r="15" fill="#fffaf0" />
                <circle cx="179" cy="34" r="9" fill="#fffaf0" />
                <circle cx="190" cy="19" r="5" fill="#fffaf0" />
                <circle className="buddy-thought-dot" cx="152" cy="52" r="2.5" />
                <circle className="buddy-thought-dot" cx="159" cy="52" r="2.5" />
                <circle className="buddy-thought-dot" cx="166" cy="52" r="2.5" />
              </g>
            )}

            {state === 'empathy' && action !== 'hug' && (
              <g className="buddy-heart">
                <path d="M156 60 C156 54 164 53 166 59 C168 53 176 54 176 60 C176 67 166 73 166 73 C166 73 156 67 156 60 Z" />
              </g>
            )}

            {state === 'listening' && !hasAction && (
              <g className="buddy-focus-note">
                <path d="M156 74 L156 60 L168 57 L168 71" stroke="#8aa6a0" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="153" cy="75" r="3.4" fill="#b9d2cc" />
                <circle cx="165" cy="72" r="3.4" fill="#b9d2cc" />
              </g>
            )}

            {action === 'hug' && (
              <g className="buddy-action buddy-action--hug">
                <path className="buddy-hug-arm buddy-hug-arm--left" d="M48 116 Q26 126 36 143 Q52 158 78 145" fill="#eef5f4" stroke="#cbdedd" strokeWidth="2.5" strokeLinecap="round" />
                <path className="buddy-hug-arm buddy-hug-arm--right" d="M152 116 Q174 126 164 143 Q148 158 122 145" fill="#eef5f4" stroke="#cbdedd" strokeWidth="2.5" strokeLinecap="round" />
                <path className="buddy-hug-heart" d="M100 150 C100 144 107 143 109 148 C111 143 118 144 118 150 C118 156 109 161 109 161 C109 161 100 156 100 150 Z" fill="#e9a9a0" />
              </g>
            )}

            {action === 'pat' && (
              <g className="buddy-action buddy-action--pat">
                <g className="buddy-pat-hand">
                  <ellipse cx="100" cy="22" rx="20" ry="11" fill="#f3d8c6" />
                  <path d="M86 20 Q84 11 89 12 M96 17 Q95 8 100 10 M106 18 Q108 9 113 13" stroke="#f3d8c6" strokeWidth="4.2" fill="none" strokeLinecap="round" />
                </g>
              </g>
            )}

            {action === 'tea' && (
              <g className="buddy-action buddy-action--tea">
                <path className="buddy-tea-steam" d="M94 134 Q90 127 95 121" stroke="#bcc9c2" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                <path className="buddy-tea-steam buddy-tea-steam--2" d="M106 134 Q110 127 105 121" stroke="#bcc9c2" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                <path d="M86 145 L88 166 Q90 172 100 172 Q110 172 112 166 L114 145 Z" fill="#e8f0e4" stroke="#cbdcc5" strokeWidth="2" />
                <ellipse cx="100" cy="145" rx="14" ry="4.5" fill="#d9b98f" />
                <circle cx="95" cy="158" r="1.6" fill="#6b5b4f" />
                <circle cx="105" cy="158" r="1.6" fill="#6b5b4f" />
                <path d="M96 163 Q100 166 104 163" stroke="#6b5b4f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              </g>
            )}

            {action === 'comfort' && (
              <g className="buddy-action buddy-action--comfort">
                <path className="buddy-comfort-spark" d="M158 92 L160 98 L166 100 L160 102 L158 108 L156 102 L150 100 L156 98 Z" fill="#e9c98f" />
                <path className="buddy-comfort-spark buddy-comfort-spark--2" d="M40 110 L42 115 L47 117 L42 119 L40 124 L38 119 L33 117 L38 115 Z" fill="#efc4bb" />
              </g>
            )}
          </svg>
        </button>

        {line && <div className="buddy-speech" role="status">{line}</div>}
      </div>
      <p className="buddy-caption">我是小W，点我可以摸摸头</p>
    </div>
  )
}
