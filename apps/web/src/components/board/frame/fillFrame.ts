import { has } from './pathFrame'
import type { VineFrame, VineLook } from './vineFrame'
import type { Entity, GameEvent, GameState, Point, VineSpot } from '@/game/types'

// 가려지면 안 되는 상자가 메운 바닥, 길을 다시 짜는 데 쓰는 자리
// 덩굴이 메운 칸은 제외, 넣으면 긴 덩굴 앞의 칸이 줄줄이 흐려지는 탓
export const filledCells = (
  heights: number[][],
  stageHeights: number[][],
  entities: Entity[],
  vines: VineSpot[],
) => {
  const grown = entities.flatMap((e) =>
    e.type === 'vine' ? e.cells.slice(0, vines.find((v) => v.id === e.id)?.grown ?? 0) : [],
  )
  return heights.flatMap((row, y) =>
    row.flatMap((h, x) =>
      h >= 0 && stageHeights[y][x] < 0 && !has(grown, { x, y }) ? [{ x, y }] : [],
    ),
  )
}

// 상자가 한 칸 안으로 들어올 때까지 구덩이로 두는 메우는 칸, 그 뒤로는 먼저 깔리는 바닥
// 덩굴이 올 칸은 상자가 다 가라앉을 때까지 싹 달린 구덩이, 먼저 깔린 바닥이 빈칸으로 보이는 탓
export const fillingCellKey = (
  box: Point | null,
  events: GameEvent[],
  vines: Map<string, VineLook>,
) => {
  const filling = box ? events.find((e) => e.type === 'pushed' && e.result === 'filled') : undefined
  const fillingAt = filling?.type === 'pushed' ? `${filling.to.x}-${filling.to.y}` : null
  return box &&
    filling?.type === 'pushed' &&
    fillingAt &&
    (vines.has(fillingAt) || Math.hypot(box.x - filling.to.x, box.y - filling.to.y) > 1)
    ? fillingAt
    : null
}

// 상자가 내려앉는 동안의 메우는 칸들, 옆 구덩이가 이 칸 쪽 벽을 바닥보다 먼저 세우는 것 방지
export const landingKeys = (
  boxes: Record<'pushed' | 'boxShoved', Point | null>, // 밀린 까닭마다 움직이는 중인 상자
  events: GameEvent[],
) =>
  events
    .flatMap((e) =>
      (e.type === 'pushed' || e.type === 'boxShoved') && e.result === 'filled' && boxes[e.type]
        ? [`${e.to.x}-${e.to.y}`]
        : [],
    )
    .join(' ')

// 큐브가 민 상자로 메운 칸까지 담은 높이, 그 뒤에 나가는 갈고리가 보는 바닥
export const laidHeights = (before: number[][], now: number[][], events: GameEvent[]) => {
  const laid = events.flatMap((e) => (e.type === 'pushed' && e.result === 'filled' ? [e.to] : []))
  return laid.length === 0
    ? before
    : before.map((row, y) => row.map((h, x) => (has(laid, { x, y }) ? now[y][x] : h)))
}

export interface FillView {
  heights: number[][]
  before: Pick<GameState, 'heights'>
  fillingKeys: string // 아직 구덩이로 그리는 메우는 칸들, 칸 키를 띄어 이은 값
}

export const heightNow = ({ heights, before, fillingKeys }: FillView, x: number, y: number) =>
  fillingKeys.split(' ').includes(`${x}-${y}`) ? before.heights[y][x] : heights[y]?.[x]

// 옆 칸이 바닥일 때의 구덩이 벽, 발판 길이나 판이 덜 차오른 덩굴 길 옆은 이어진 구덩이
export const wallHeight = (
  view: FillView & { vineFrame: Map<string, VineFrame>; railDirs: Map<string, string> },
  x: number,
  y: number,
) => {
  const { before, vineFrame, railDirs } = view
  const key = `${x}-${y}`
  const vine = vineFrame.get(key)
  const vinePit =
    vine !== undefined &&
    vine.kind !== 'root' &&
    ((heightNow(view, x, y) ?? -1) < 0 || (vine.kind === 'grown' && vine.rise < 1))
  return railDirs.has(key) || vinePit
    ? -1
    : Math.max(heightNow(view, x, y) ?? -1, before.heights[y]?.[x] ?? -1)
}
