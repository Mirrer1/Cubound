import { type Spot3, ladderHead, ladderPose } from '../view'
import { clamp01 } from './curveFrame'
import { type Drag, dragCell } from './hookTimeFrame'
import { TILE, toScreen } from '@/game/iso'
import type { Direction, FloorLadder, LeaningLadder, Point } from '@/game/types'

// 갈고리에 걸린 사다리의 그 순간 모습
export interface LadderPart {
  kind: 'ladder'
  lit: Point // 지금 칸 좌표
  x: number // 화면 자리
  y: number
  level: number
  direction: Direction // 기댔거나 길게 누운 쪽
  fallen: number
}

const DIAGONAL = Math.hypot(TILE.width, TILE.height)

// 선 굵기 px의 반이 차지하는 칸
const halfThick = (px: number) => (px * DIAGONAL) / (2 * TILE.width * TILE.height)

// 벽면을 넘은 둥근 마감은 칸 끝까지
const within = (d: number) => clamp01(d + 0.5) - 0.5

// 선 하나가 바닥을 덮는 네모, wide는 옆으로 반 폭이고 over는 양 끝을 늘인 칸
const strip = ({ x, y }: Point, [a, b]: [Spot3, Spot3], wide: number, over: number): Point[] => {
  const size = Math.hypot(b[0] - a[0], b[1] - a[1])
  const [u, v] = [(b[0] - a[0]) / size, (b[1] - a[1]) / size]
  return (
    [
      [a, -over, -wide],
      [b, over, -wide],
      [b, over, wide],
      [a, -over, wide],
    ] as const
  ).map(([p, d, side]) => ({
    x: x + within(p[0] + d * u - side * v),
    y: y + within(p[1] + d * v + side * u),
  }))
}

// 사다리가 바닥을 덮는 겹치지 않는 네모, 옆대 둘과 그 사이 가로대
export const ladderStrips = (p: Point, direction: Direction, fallen: number): Point[][] => {
  const { rails, rungs, thick } = ladderPose(direction, fallen)
  const rail = halfThick(thick.rail)
  return [
    // 둥근 마감만큼 늘인 옆대 끝
    ...rails.map((line) => strip(p, line, rail, thick.rail / DIAGONAL)),
    ...rungs.map((line) => strip(p, line, halfThick(thick.rung), -rail)),
  ]
}

// 아직 움직이는 그림인 사다리가 앉을 칸, 못 끌려온 것은 제자리
export const ladderSeats = (
  scene: { drags: Drag[]; now: number } | null,
): (FloorLadder | LeaningLadder)[] =>
  (scene?.drags ?? []).flatMap(({ pull, until }) =>
    pull.kind === 'ladder' && scene!.now < until ? [pull.to] : [],
  )

// 갈고리에 걸린 사다리와 그리는 칸, 멈춘 그림으로 바뀌면 제외
export const ladderPieces = (
  { drags, level, now }: { drags: Drag[]; level: number; now: number },
  sinkAt: (x: number, y: number) => number,
) =>
  drags.flatMap(({ pull, x, y, lift, fallen, until }) => {
    if (pull.kind !== 'ladder' || now >= until) return []
    const spot = toScreen({ x, y }, level)
    const part: LadderPart = {
      kind: 'ladder',
      lit: { x, y },
      x: spot.x,
      y: spot.y + sinkAt(x, y) - lift,
      level: level + Math.min(0, lift) / TILE.layer,
      direction: ladderHead(pull.from),
      fallen,
    }
    return [{ cell: dragCell({ x, y }), part }]
  })
