import { TILE } from './iso'
import { barCells, same, waterLevel } from './rules'
import { eachMove } from './solver'
import type { GameEvent, GameState, Point, Stage } from './types'

// 서 있는 높이 standHeight의 한 층짜리 물체를 화면에서 가리는 앞쪽 칸들
export const occludingCells = (
  heights: number[][],
  target: Point,
  standHeight: number,
  boxes: Point[] = [],
) => {
  const cells: Point[] = []

  for (let dy = 0; dy <= 2; dy++) {
    for (let dx = 0; dx <= 2; dx++) {
      if (dx + dy === 0 || Math.abs(dx - dy) > 1) continue

      const x = target.x + dx
      const y = target.y + dy
      const floor = heights[y]?.[x]
      if (floor === undefined) continue

      // 높은 칸에 얹힌 상자는 한 층 높인 높이, 같은 높이 상자는 옆면만 가려 제외
      const raised = floor > standHeight && boxes.some((b) => b.x === x && b.y === y)
      const h = raised ? floor + 1 : floor
      if (h >= standHeight + dx + dy) cells.push({ x, y })
    }
  }

  return cells
}

// 큐브 말고 물체를 가리는 앞쪽 칸, 옆 칸은 반대쪽 옆 칸이나 정면 칸도 물체 윗면 높이 이상일 때만
// 옆 칸 하나는 한쪽 면만 가려 물체가 그대로 보이는 경우
const objectCells = (
  heights: number[][],
  target: Point,
  standHeight: number,
  boxes: Point[] = [],
) => {
  const at = (dx: number, dy: number) => heights[target.y + dy]?.[target.x + dx] ?? -1
  const buried = [at(1, 0), at(0, 1), at(1, 1)].filter((h) => h >= standHeight).length >= 2
  const side = (p: Point) => p.x - target.x + p.y - target.y === 1
  const cells = occludingCells(heights, target, standHeight, boxes)
  return buried ? cells : cells.filter((p) => !side(p))
}

export const fadedCells = (
  shown: number[][],
  cubeCell: Point,
  cubeLevel: number,
  game: GameState,
  filled: Point[],
) => {
  const { boxes, leaningLadders, player } = game
  return [
    ...occludingCells(shown, cubeCell, cubeLevel, boxes),
    // 큐브에서 멀리 떨어져 저 혼자 벽에 묻히는 상자와 얼음 돌과 화약통과 해골과 갈고리와 눈과 메운 바닥, 물에 뜬 것은 윗면보다 한 층 넘게 높은 벽 기준
    ...boxes.flatMap((b, i) =>
      objectCells(
        shown,
        b,
        shown[b.y][b.x] < waterLevel(game, b) ? waterLevel(game, b) + 1 : shown[b.y][b.x] + 1,
        boxes.filter((_, j) => j !== i),
      ),
    ),
    ...game.stones.flatMap((s) =>
      objectCells(
        shown,
        s,
        shown[s.y][s.x] < waterLevel(game, s) ? waterLevel(game, s) + 1 : shown[s.y][s.x] + 1,
        boxes,
      ),
    ),
    // 납작한 메운 바닥은 바로 앞 칸이 두 층 이상 높을 때 가림 기준
    ...filled.flatMap((p) => objectCells(shown, p, shown[p.y][p.x] + 1, boxes)),
    ...[
      ...game.kegs,
      ...game.skulls,
      ...game.stage.entities.filter((e) => e.type === 'hook' || e.type === 'eye'),
    ].flatMap((p) => objectCells(shown, p, shown[p.y][p.x] + 1, boxes)),
    ...game.bars.flatMap((bar) =>
      barCells(bar).flatMap((c) => objectCells(shown, c, bar.level + 1, boxes)),
    ),
    // 큐브에서 멀리 서 있는 숯 벽
    ...(game.stage.fire ?? []).flatMap((row, y) =>
      [...row].flatMap((c, x) =>
        c === '#' && !game.ashes.some((a) => same(a, { x, y }))
          ? objectCells(shown, { x, y }, shown[y][x] + 1, boxes)
          : [],
      ),
    ),
    // 큐브에서 멀면 저 혼자 벽에 묻히는 씨앗과 심은 칸의 나무와 말뚝
    ...[...game.seeds, ...game.planted].flatMap((p) =>
      occludingCells(shown, p, shown[p.y][p.x], boxes),
    ),
    ...leaningLadders
      .filter((l) => (l.direction === 'right' || l.direction === 'down') && same(l, player))
      .flatMap((l) => occludingCells(shown, l, shown[l.y][l.x], boxes)),
  ]
}

export type HiddenKind = 'mushroom' | 'swamp' | 'goal' | 'box' | 'ladder' | 'fill'

export interface Hidden {
  kind: HiddenKind
  target: Point & { h: number }
  cover: Point & { h: number }
  px: number // 앞 칸 윗면이 대상 칸 윗면을 넘어 덮는 화면 높이
}

const marked = (grid: string[] | undefined) =>
  (grid ?? []).flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [{ x, y }] : [])))

// 윗면 높이 oh인 o 칸을 덮는 맵 전체의 앞쪽 칸
const covers = (heights: number[][], kind: HiddenKind, o: Point, oh: number): Hidden[] =>
  heights.flatMap((row, y) =>
    row.flatMap((ch, x) => {
      if (ch < 0 || x < o.x || y < o.y || (x === o.x && y === o.y)) return []
      const px = (ch - oh) * TILE.layer - (x + y - o.x - o.y) * (TILE.height / 2)
      return px > 0 ? [{ kind, target: { ...o, h: oh }, cover: { x, y, h: ch }, px }] : []
    }),
  )

// 스테이지 처음 모습에서 앞쪽 높은 칸에 가리는 물체, 겹침이 큰 순서
export const hiddenObjects = (stage: Stage): Hidden[] => {
  const { heights } = stage
  const targets: [HiddenKind, Point][] = [
    ...marked(stage.mushroom).map((p): [HiddenKind, Point] => ['mushroom', p]),
    ...marked(stage.swamp).map((p): [HiddenKind, Point] => ['swamp', p]),
    ['goal', stage.goal],
    ...stage.entities
      .filter((e) => e.type === 'box' || e.type === 'ladder')
      .map((e): [HiddenKind, Point] => [e.type as HiddenKind, { x: e.x, y: e.y }]),
  ]

  return targets
    .flatMap(([kind, o]) => covers(heights, kind, o, heights[o.y][o.x]))
    .sort((a, b) => b.px - a.px)
}

// 밀거나 튕겨 나오며 밀거나 갈고리로 끌어 상자가 메운 칸
const fillsOf = (events: GameEvent[]): Point[] =>
  events.flatMap((e) => {
    if (e.type === 'pushed' || e.type === 'boxShoved') return e.result === 'filled' ? [e.to] : []
    if (e.type !== 'hooked') return []
    return e.pulls.flatMap((p) => (p.kind === 'box' && p.result === 'filled' ? [p.to] : []))
  })

// 닿을 수 있는 모든 상태에서 상자로 메운 칸이 그 순간 앞쪽 높은 칸에 가리는 경우, 한도를 넘으면 null
export const hiddenFills = (stage: Stage, { maxStates = 1_000_000 } = {}): Hidden[] | null => {
  const found = new Map<string, Hidden>()
  const done = eachMove(
    stage,
    ({ heights }, events) => {
      for (const p of fillsOf(events)) {
        for (const hidden of covers(heights, 'fill', p, heights[p.y][p.x])) {
          const key = `${p.x},${p.y},${hidden.cover.x},${hidden.cover.y}`
          if ((found.get(key)?.px ?? 0) < hidden.px) found.set(key, hidden)
        }
      }
    },
    { maxStates },
  )

  return done ? [...found.values()].sort((a, b) => b.px - a.px) : null
}
