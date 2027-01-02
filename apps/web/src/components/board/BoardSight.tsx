import { type RefCallback, useState } from 'react'

import BoardHook from './BoardHook'
import { type EyeLook, GAZE } from './frame'
import { FLASH, SIGHT, type SightName, sightsOf } from './view'
import { useFade } from '@/hooks/useFade'

interface RayProps {
  name: SightName
  on: boolean
  late: number
  seconds: number
  from: number // 처음 그려질 때의 진하기
}

const Ray = ({ name, on, late, seconds, from }: RayProps) => {
  const shown = { fillOpacity: on ? 1 : 0 }
  const ref = useFade(shown.fillOpacity, seconds * 1000, from, 1, late, 'fillOpacity')

  return (
    <g ref={ref} style={shown}>
      {SIGHT[name].map(({ d, tone, opacity }, i) => (
        <path key={i} d={d} fill={tone} opacity={opacity} />
      ))}
    </g>
  )
}

interface FlashProps {
  on: boolean
  dim: number | null
}

// 들킨 칸의 빛, 판 연출이 먼저 끝나도 마저 옅어지는 시계
const Flash = ({ on, dim }: FlashProps) => {
  const shown = { fillOpacity: on ? 1 : 0 }
  const seconds = on ? GAZE.red : GAZE.fade
  const ref = useFade(shown.fillOpacity, seconds * 1000, 0, 1, 0, 'fillOpacity')

  return (
    <g ref={ref} style={shown}>
      <BoardHook x={0} y={0} paints={FLASH} dim={dim} />
    </g>
  )
}

interface BoardSightProps extends Pick<EyeLook, 'lane' | 'late' | 'seconds' | 'flash'> {
  x: number
  y: number
  dim: number | null // 어둠 값, --veil과 곱함
  fade?: { opacity: number }
  fadeRef?: RefCallback<Element>
}

// 눈이 보는 칸의 그늘과 들킨 칸의 빛, 한 번 지나간 시선은 옅어지는 동안에도 유지
const BoardSight = ({ x, y, dim, fade, fadeRef, lane, late, seconds, flash }: BoardSightProps) => {
  const now = sightsOf(lane)
  const [first] = useState(now)
  const [met, setMet] = useState(now)
  const fresh = now.filter((name) => !met.includes(name))
  if (fresh.length > 0) setMet([...met, ...fresh])
  const [wasLit, setWasLit] = useState(flash)
  if (flash && !wasLit) setWasLit(true)

  return (
    <>
      {(met.length > 0 || wasLit) && (
        <g ref={fadeRef} transform={`translate(${x} ${y})`} style={fade}>
          {met.map((name) => (
            <Ray
              key={name}
              name={name}
              on={now.includes(name)}
              late={late}
              seconds={seconds}
              from={first.includes(name) ? 1 : 0}
            />
          ))}
          {wasLit && <Flash on={flash} dim={dim} />}
        </g>
      )}
    </>
  )
}

export default BoardSight
