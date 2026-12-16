import type { Direction, GameEvent, GameState, MoveResult, Point, Stage } from '../types'
import { hasBox, hasSkull, same, step } from './cellRule'

const SIDES: Direction[] = ['up', 'right', 'down', 'left']

export const FLAME = 4

export const fireAt = (stage: Stage, { x, y }: Point) => stage.fire?.[y]?.[x]

const has = (list: Point[], p: Point) => list.some((q) => same(q, p))

export const readSparks = (stage: Stage): Point[] =>
  (stage.fire ?? []).flatMap((row, y) => [...row].flatMap((c, x) => (c === '*' ? [{ x, y }] : [])))

// 서 있는 숯 벽과 불붙은 숯과 꼬리 불의 통행 불가
export const isFireBlocked = (state: GameState, p: Point) =>
  (fireAt(state.stage, p) === '#' && !has(state.ashes, p)) ||
  has(state.burning, p) ||
  has(state.trail, p)

// 불이 번질 숯, 상자와 해골과 기댄 사다리가 올라선 칸은 제외
export const isFresh = (state: GameState, p: Point) => {
  const c = fireAt(state.stage, p)
  return (
    (c === '#' || c === '=') &&
    !has(state.burning, p) &&
    !has(state.ashes, p) &&
    !hasBox(state, p) &&
    !hasSkull(state, p) &&
    !state.leaningLadders.some((l) => same(l, p))
  )
}

// 수 끝의 불, 켜기와 번지기와 재, 큐브가 선 불붙은 숯은 떠날 때까지 유지, torched는 이번 수에 큐브가 불을 옮긴 숯 벽
export const burnFire = (state: GameState, torched: Point[] = []): MoveResult => {
  if (!state.stage.fire) return { state, events: [] }

  const { player } = state
  const kindled = hasBox(state, player) ? undefined : state.sparks.find((s) => same(s, player))
  const caught: { from: Point; to: Point }[] = []

  const devouring = state.stage.rules?.devour === true

  // 같은 높이 숯으로만, 삼키는 판은 이어진 숯 끝까지 한 수에
  const spread = (start: Point) => {
    const queue = [start]
    for (const from of queue) {
      for (const to of SIDES.map((side) => step(from, side))) {
        if (!isFresh(state, to) || state.heights[to.y][to.x] !== state.heights[from.y][from.x]) {
          continue
        }
        if (caught.some((c) => same(c.to, to)) || has(torched, to)) continue
        caught.push({ from, to })
        if (devouring) queue.push(to)
      }
    }
  }

  if (kindled) spread(kindled)
  state.burning.forEach(spread)
  state.trail.forEach(({ x, y }) => spread({ x, y }))

  const ashed = state.burning.filter((b) => !same(b, player))
  if (!kindled && caught.length === 0 && ashed.length === 0 && torched.length === 0) {
    return { state, events: [] }
  }

  const bridges = ashed.filter((p) => fireAt(state.stage, p) === '=')
  const heights =
    bridges.length === 0
      ? state.heights
      : state.heights.map((row, y) => row.map((h, x) => (has(bridges, { x, y }) ? -1 : h)))

  // 재가 되는 불 옆 같은 높이 숯 중 상자나 해골이나 기댄 사다리가 덮어 못 붙은 칸, 꺼지는 연출 몫
  const smothered = [...ashed, ...(kindled ? [kindled] : [])].flatMap((from) =>
    SIDES.map((side) => step(from, side)).filter((to) => {
      const c = fireAt(state.stage, to)
      return (
        (c === '#' || c === '=') &&
        !has(state.burning, to) &&
        !has(state.ashes, to) &&
        state.heights[to.y][to.x] === state.heights[from.y][from.x] &&
        (hasBox(state, to) || hasSkull(state, to) || state.leaningLadders.some((l) => same(l, to)))
      )
    }),
  )
  const ash = smothered.length > 0 ? { cells: ashed, smothered } : { cells: ashed }

  const events: GameEvent[] = [
    ...(kindled ? [{ type: 'kindled' as const, at: kindled }] : []),
    ...caught.map(({ from, to }) => ({ type: 'caught' as const, from, to })),
    ...(ashed.length > 0 || smothered.length > 0 ? [{ type: 'ashed' as const, ...ash }] : []),
  ]

  return {
    state: {
      ...state,
      heights,
      sparks: kindled ? state.sparks.filter((s) => !same(s, kindled)) : state.sparks,
      burning: [
        ...state.burning.filter((b) => same(b, player)),
        ...torched,
        ...caught.map((c) => c.to),
      ],
      ashes: [...state.ashes, ...ashed],
    },
    events,
  }
}
