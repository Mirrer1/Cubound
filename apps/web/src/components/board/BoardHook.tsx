import { type HookPaint, nightTone } from './view'

interface BoardHookProps {
  x: number // 갈고리 칸 윗면 중심
  y: number
  paints: HookPaint[]
  dim?: number | null // 어둠 값, --veil과 곱함
  opacity?: number
}

const BoardHook = ({ x, y, paints, dim = null, opacity = 1 }: BoardHookProps) => (
  <g transform={`translate(${x} ${y})`} opacity={opacity}>
    {paints.map(({ d, tone, sealed, opacity: thin }, i) => {
      const color = nightTone(tone, dim)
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

export default BoardHook
