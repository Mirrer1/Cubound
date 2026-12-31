import BoardHook from './BoardHook'
import { type EyeLook, GAZE } from './frame'
import { EYE, EYE_LOOP, EYE_MS, eyeBall, eyePlate, irisPaints } from './view'
import { useGlide } from '@/hooks/useGlide'
import { useLoop } from '@/hooks/useLoop'

interface BoardEyeProps extends Pick<EyeLook, 'angle' | 'shut' | 'afloat' | 'seen'> {
  x: number
  y: number
  tier: number
  dim: number | null // 어둠 값, --veil과 곱함
}

const BoardEye = ({ x, y, tier, dim, angle, shut, afloat, seen }: BoardEyeProps) => {
  const bob = useLoop(EYE_LOOP, EYE_MS, 0, afloat, GAZE.lid * 1000)
  const lid = useGlide(shut, GAZE.lid)
  const faint = useGlide(seen ? EYE.faint : 0, GAZE.ray)
  const veil = dim === null ? null : dim * (1 - faint)

  return (
    <>
      <BoardHook x={x} y={y} paints={eyePlate(tier, angle)} dim={veil} />
      <g ref={bob}>
        <BoardHook x={x} y={y} paints={[...eyeBall(angle), ...irisPaints(angle, lid)]} dim={veil} />
      </g>
    </>
  )
}

export default BoardEye
