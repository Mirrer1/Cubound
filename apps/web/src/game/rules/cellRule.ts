import type { Bar, Direction, GameState, Point, Stage } from '../types'
import { waterLevel } from './sluiceRule'

const OFFSETS: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}

export const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y

export const step = (p: Point, direction: Direction) => ({
  x: p.x + OFFSETS[direction].x,
  y: p.y + OFFSETS[direction].y,
})

// 아무것도 못 들어가는 말뚝과 눈 칸
export const isSolid = (stage: Stage, p: Point) =>
  stage.entities.some((e) => (e.type === 'post' || e.type === 'eye') && same(e, p))

export const hasBox = (state: GameState, p: Point) => state.boxes.some((box) => same(box, p))

export const hasKeg = (state: GameState, p: Point) => state.kegs.some((keg) => same(keg, p))

export const hasSkull = (state: GameState, p: Point) => state.skulls.some((s) => same(s, p))

// 꼬리 끝부터 머리 끝까지의 막대 칸
export const barCells = (bar: Bar): Point[] =>
  Array.from({ length: bar.length }, (_, i) => ({
    x: bar.x + OFFSETS[bar.dir].x * i,
    y: bar.y + OFFSETS[bar.dir].y * i,
  }))

// 칸을 차지한 막대의 bars 순서, 없으면 -1
export const barAt = (state: GameState, p: Point) =>
  state.bars.findIndex(({ x, y, dir, length }) => {
    const along = OFFSETS[dir]
    const i = (p.x - x) * along.x + (p.y - y) * along.y
    return i >= 0 && i < length && p.x === x + along.x * i && p.y === y + along.y * i
  })

export const hasBar = (state: GameState, p: Point) => barAt(state, p) >= 0

export const isWater = (state: GameState, { x, y }: Point) => {
  const h = state.stage.heights[y]?.[x]
  return h !== undefined && h >= 0 && h < waterLevel(state, { x, y })
}

export const hasStone = (state: GameState, p: Point) => state.stones.some((s) => same(s, p))

// 돌 하나가 맞닿은 물 칸을 얼리는지, 뜬 돌은 물 높이, 땅 위 돌은 칸 높이가 그 칸 물 높이와 같은 경우
export const freezes = (state: GameState, stone: Point, p: Point) =>
  Math.abs(stone.x - p.x) + Math.abs(stone.y - p.y) === 1 &&
  (isWater(state, stone) ? waterLevel(state, stone) : state.heights[stone.y][stone.x]) ===
    waterLevel(state, p)

// 얼음 돌 둘레의 물 칸, 소용돌이 판정은 whirlpoolRule과의 순환 탓에 엔티티 칸 기준
export const isFrozen = (state: GameState, p: Point) =>
  isWater(state, p) &&
  !state.stage.entities.some((e) => e.type === 'whirlpool' && same(e, p)) &&
  state.stones.some((s) => freezes(state, s, p))

export const isOpenWater = (state: GameState, p: Point) => isWater(state, p) && !isFrozen(state, p)

// 언 칸 위에 밀려 올라선 상자, 언 칸의 나머지 상자는 얼어붙은 배
export const isIced = (state: GameState, p: Point) => state.iced.some((q) => same(q, p))
