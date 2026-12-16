import { useMemo } from 'react'

import { type SkullPose, chatterLoops, skullEyeOpacity, skullFill, skullShape } from './view'
import { useLoop } from '@/hooks/useLoop'

interface BoardSkullProps {
  x: number
  y: number // 발밑 칸 윗면 가운데
  pose: SkullPose
  boss: boolean
  glow: number // 어둠 속 눈 점 세기
  hop: number // 바닥에서 뜬 px
  ground?: number // 그림자 진하기
  night: number | null // 어둠에서 칠을 어둡게 할 칸 어둠 값, --veil과 곱함
  chatter?: { at: number; cycle: number } | null // 턱 딱딱 분위기 연출의 바퀴 안 시작 ms와 바퀴 ms
}

const BoardSkull = ({
  x,
  y,
  pose,
  boss,
  glow,
  hop,
  ground = 1,
  night,
  chatter = null,
}: BoardSkullProps) => {
  const shape = skullShape(pose, chatter !== null)
  const cycle = chatter?.cycle ?? 1
  const at = chatter?.at ?? 0
  const loops = useMemo(() => chatterLoops(cycle), [cycle])
  const jaw = useLoop(loops.jaw, cycle, at, chatter !== null)
  const body = useLoop(loops.body, cycle, at, chatter !== null)

  return (
    <g transform={`translate(${x} ${y})`} data-skull={boss ? 'boss' : undefined}>
      <path d={shape.shadow.d} fill="black" fillOpacity={shape.shadow.opacity * ground} />
      <g transform={hop !== 0 ? `translate(0 ${-hop})` : undefined}>
        <g ref={body}>
          {shape.gap && <path d={shape.gap.d} style={{ fill: skullFill(shape.gap, night) }} />}
          <g ref={jaw}>
            {shape.jaw.map((piece, i) => (
              <path key={i} d={piece.d} style={{ fill: skullFill(piece, night) }} />
            ))}
          </g>
          {shape.head.map((piece, i) => (
            <path key={i} d={piece.d} style={{ fill: skullFill(piece, night) }} />
          ))}
          {shape.eyes && (
            <path
              d={shape.eyes}
              style={{ fill: 'var(--color-skull-eye)', opacity: skullEyeOpacity(glow) }}
            />
          )}
        </g>
      </g>
    </g>
  )
}

export default BoardSkull
