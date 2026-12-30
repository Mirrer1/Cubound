import { type TopTilt, ladderLines, ladderPose, ladderTone, nightTone } from './view'
import type { Direction } from '@/game/types'

interface BoardLadderProps {
  x: number
  y: number
  scale?: number
  direction?: Direction // 있으면 그 방향 높은 칸에 기댄 모습
  fallen?: number // 기댄 0에서 그 방향으로 길게 누운 1까지
  tilt?: TopTilt // 들고 있는 사다리가 기운 큐브를 따라 기울 때
  dim?: number | null // 어둠 칸에서 색을 직접 어둡게 할 칸 어둠 값, 상자와 같음
}

const BoardLadder = ({
  x,
  y,
  scale = 1,
  direction,
  fallen = direction ? 0 : 1,
  tilt,
  dim = null,
}: BoardLadderProps) => {
  const pose = ladderPose(direction ?? 'right', fallen)
  const { rails, rungs } = ladderLines({ x, y }, pose, scale, tilt)
  const tone = ladderTone(fallen)
  const railStyle = {
    stroke: nightTone(tone.rail, dim),
    strokeWidth: pose.thick.rail * scale,
    strokeLinecap: 'round' as const,
  }
  const rungStyle = {
    stroke: nightTone(tone.rung, dim),
    strokeWidth: pose.thick.rung * scale,
    strokeLinecap: 'round' as const,
  }

  return (
    <g>
      {rails.map(([a, b], i) => (
        <line key={`rail-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={railStyle} />
      ))}
      {rungs.map(([a, b], i) => (
        <line key={`rung-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={rungStyle} />
      ))}
    </g>
  )
}

export default BoardLadder
