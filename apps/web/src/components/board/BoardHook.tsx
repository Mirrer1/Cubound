import { useId } from 'react'

import type { HookFade } from './frame'
import { type HookPaint, nightTone } from './view'

interface BoardHookProps {
  x: number // 갈고리 칸 윗면 중심
  y: number
  paints: HookPaint[]
  dim?: number | HookFade | null // 어둠 값, --veil과 곱함
  opacity?: number
}

const BoardHook = ({ x, y, paints, dim = null, opacity = 1 }: BoardHookProps) => {
  const fadeId = useId()
  const [flat, fade] = typeof dim === 'object' ? [null, dim] : [dim, null]

  return (
    <g transform={`translate(${x} ${y})`} opacity={opacity}>
      {fade && (
        <defs>
          {paints.map(({ tone }, i) => (
            <linearGradient
              key={i}
              id={`${fadeId}${i}`}
              gradientUnits="userSpaceOnUse"
              x1={fade.from[0]}
              y1={fade.from[1]}
              x2={fade.to[0]}
              y2={fade.to[1]}
            >
              {fade.dims.map((value, k) => (
                <stop
                  key={k}
                  offset={k / (fade.dims.length - 1)}
                  style={{ stopColor: nightTone(tone, value) }}
                />
              ))}
            </linearGradient>
          ))}
        </defs>
      )}
      {paints.map(({ d, tone, sealed, opacity: thin }, i) => {
        const color = fade ? `url(#${fadeId}${i})` : nightTone(tone, flat)
        return (
          <path
            key={i}
            d={d}
            opacity={thin}
            style={
              sealed
                ? { fill: color, stroke: color, strokeWidth: 0.6, strokeLinejoin: 'round' }
                : { fill: color }
            }
          />
        )
      })}
    </g>
  )
}

export default BoardHook
