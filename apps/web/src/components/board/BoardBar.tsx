import { type ReactNode, useId } from 'react'

import { Pool } from './BoardFire'
import { type BarFace, type BarPiece, barTone, barTop, flatLook, nightTone } from './view'
import type { Point } from '@/game/types'
import { useLoop } from '@/hooks/useLoop'

// 달궈진 채 기다리는 막대의 아주 약한 숨쉬기
const BREATH: Keyframe[] = [{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }]
const BREATH_MS = 2400

// 기다리는 동안 숨쉬기 아래에 깔리는 빛
const WAIT_HEAT = 0.8

export interface BarFade {
  from: Point // 꼬리 받침 끝 화면 자리
  to: Point // 머리 받침 끝 화면 자리
  near: number // 꼬리 끝 어둠 값
  far: number // 머리 끝 어둠 값
}

interface BoardBarProps {
  piece: BarPiece
  opacity: number
  heat: number
  waiting: boolean
  dim?: number | null // 어둠에서 밑 평면을 칠할 어둠 값, --veil과 곱함
  fade?: BarFade | null // 어둠에서 면을 꼬리에서 머리까지 이어 칠할 어둠 값
  children?: ReactNode // 막대 윗면에만 드리우는 그림
}

const BoardBar = ({
  piece,
  opacity,
  heat,
  waiting,
  dim = null,
  fade = null,
  children,
}: BoardBarProps) => {
  const breath = useLoop(BREATH, BREATH_MS)
  const clipId = useId()
  const maskId = useId()
  const fadeId = useId()
  const topId = useId()
  const flats = piece.flats.map(flatLook)
  const under = waiting ? heat * WAIT_HEAT : heat
  const faceFill = (face: BarFace, warmth: number, id: string) =>
    fade ? `url(#${id})` : nightTone(barTone(face, warmth), dim)
  const gradients = (warmth: number, prefix: string) =>
    fade
      ? piece.faces.map((face, i) => (
          <linearGradient
            key={`${prefix}${i}`}
            id={`${fadeId}${prefix}${i}`}
            gradientUnits="userSpaceOnUse"
            x1={fade.from.x}
            y1={fade.from.y}
            x2={fade.to.x}
            y2={fade.to.y}
          >
            <stop offset={0} style={{ stopColor: nightTone(barTone(face, warmth), fade.near) }} />
            <stop offset={1} style={{ stopColor: nightTone(barTone(face, warmth), fade.far) }} />
          </linearGradient>
        ))
      : null

  return (
    <g opacity={opacity} mask={piece.covers ? `url(#${maskId})` : undefined}>
      {piece.covers && (
        <mask id={maskId} maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
          <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="white" />
          {piece.covers.map((points) => (
            <polygon key={points} points={points} fill="black" />
          ))}
        </mask>
      )}
      {fade && (
        <defs>
          {gradients(under, 'u')}
          {waiting && heat > 0 && gradients(heat, 'h')}
        </defs>
      )}
      {flats.map((look, i) => (
        <polygon
          key={i}
          points={piece.flats[i].points}
          opacity={look.opacity}
          style={{ fill: nightTone(look.fill, dim) }}
        />
      ))}
      {piece.pool && heat > 0 && (
        <Pool x={piece.pool.x} y={piece.pool.y} scale={0.95} opacity={0.1 * heat} />
      )}
      {piece.clip && (
        <clipPath id={clipId}>
          <polygon points={piece.clip} />
        </clipPath>
      )}
      <g clipPath={piece.clip ? `url(#${clipId})` : undefined}>
        {piece.faces.map((face, i) => (
          <polygon
            key={i}
            points={face.points}
            style={{ fill: faceFill(face, under, `${fadeId}u${i}`) }}
          />
        ))}
      </g>
      {waiting && heat > 0 && (
        <g ref={breath} clipPath={piece.clip ? `url(#${clipId})` : undefined}>
          {piece.faces.map((face, i) => (
            <polygon
              key={i}
              points={face.points}
              style={{ fill: faceFill(face, heat, `${fadeId}h${i}`) }}
            />
          ))}
        </g>
      )}
      {children && (
        <>
          <clipPath id={topId}>
            <polygon points={barTop(piece)} />
          </clipPath>
          <g clipPath={`url(#${topId})`}>{children}</g>
        </>
      )}
    </g>
  )
}

export default BoardBar
