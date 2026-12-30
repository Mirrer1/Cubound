import type { Direction, GameEvent, GameState, HookPull, MoveResult, Point } from '../types'
import { pullBar } from './barRule'
import { boxLanding } from './boxRule'
import { barAt, barCells, hasBox, hasKeg, hasSkull, same, step } from './cellRule'
import { isFireBlocked } from './fireRule'
import { kegLanding } from './kegRule'
import { ladderAt, ladderLanding, laidAt } from './ladderRule'
import { floorAt, isBridge, rawHeight } from './stateRule'
import { isClosedDoor } from './switchRule'

type Kind = HookPull['kind']

type Hit = {
  kind: Kind
  cell: Point
  bar: number // bars 순서, 막대가 아니면 -1
}

type Pulled = {
  state: GameState
  pull: HookPull
}

// 사슬이 닿는 칸 수
const REACH = 6

const isHook = (state: GameState, p: Point) =>
  state.stage.entities.some((e) => e.type === 'hook' && same(e, p))

const isSwitch = (state: GameState, p: Point) =>
  state.stage.entities.some((e) => e.type === 'switch' && same(e, p))

// 사슬이 닿는 판 안 칸, 가까운 차례
const lineFrom = (state: GameState, at: Point, direction: Direction) => {
  const line: Point[] = []
  let p = step(at, direction)
  while (line.length < REACH && rawHeight(state, p) !== undefined) {
    line.push(p)
    p = step(p, direction)
  }
  return line
}

// 땅에 놓인 막대의 bars 순서, 없거나 다리면 -1
const groundBarAt = (state: GameState, p: Point) => {
  const bar = barAt(state, p)
  return bar >= 0 && !isBridge(state, state.bars[bar]) ? bar : -1
}

// 사슬이 박히는 칸, 구덩이와 낮은 칸은 통과
const isWall = (state: GameState, p: Point, level: number) => {
  const h = rawHeight(state, p) ?? -1
  const bar = groundBarAt(state, p)
  return (
    h > level ||
    (bar >= 0 && state.bars[bar].level > level) ||
    (h === level && (isClosedDoor(state, p) || isFireBlocked(state, p)))
  )
}

// 갈고리와 같은 높이에 선 것
const hitAt = (state: GameState, cell: Point, level: number): Hit | null => {
  const bar = groundBarAt(state, cell)
  if (bar >= 0) return state.bars[bar].level === level ? { kind: 'bar', cell, bar } : null
  if (floorAt(state, cell) !== level) return null
  if (hasBox(state, cell)) return { kind: 'box', cell, bar }
  if (hasSkull(state, cell)) return { kind: 'skull', cell, bar }
  if (ladderAt(state, cell)) return { kind: 'ladder', cell, bar }
  return hasKeg(state, cell) ? { kind: 'keg', cell, bar } : null
}

// 밀 때처럼 앉을 수 있는 가장 가까운 칸, 구덩이는 상자 한정
const seatOf = (state: GameState, kind: Kind, seats: Point[], level: number) => {
  const landing = kind === 'keg' ? kegLanding : kind === 'ladder' ? ladderLanding : boxLanding
  for (const to of seats) {
    const floor = landing(state, to, level)
    if (floor !== null && (floor >= 0 || kind === 'box')) return { to, floor }
  }
  return null
}

const dragItem = (
  state: GameState,
  kind: Exclude<Kind, 'bar' | 'ladder'>,
  from: Point,
  seats: Point[],
  level: number,
): Pulled => {
  const { to, floor } = seatOf(state, kind, seats, level) ?? { to: from, floor: level }
  if (floor < 0) {
    const heights = state.heights.map((row, y) =>
      y === to.y ? row.map((h, x) => (x === to.x ? level : h)) : row,
    )
    return {
      state: { ...state, heights, boxes: state.boxes.filter((b) => !same(b, from)) },
      pull: { kind, from, to, result: 'filled' },
    }
  }

  const carry = <T extends Point>(list: T[]) =>
    list.map((p) => (same(p, from) ? { ...p, ...to } : p))
  return {
    state: {
      ...state,
      boxes: carry(state.boxes),
      skulls: carry(state.skulls),
      kegs: carry(state.kegs),
    },
    pull:
      floor < level
        ? { kind, from, to, result: 'fell', drop: level - floor }
        : { kind, from, to, result: 'slid' },
  }
}

// 벽에 기댄 사다리도 떨어져 끌려오고, 놓일 칸이 없으면 기댄 채
const dragLadder = (state: GameState, cell: Point, seats: Point[], level: number): Pulled => {
  const from = ladderAt(state, cell)!
  const seat = seatOf(state, 'ladder', seats, level)
  if (!seat) return { state, pull: { kind: 'ladder', from, to: from, result: 'slid' } }

  const to = laidAt(from, seat.to)
  return {
    state: {
      ...state,
      ladders: [...state.ladders.filter((l) => l !== from), to],
      leaningLadders: state.leaningLadders.filter((l) => l !== from),
    },
    pull:
      seat.floor < level
        ? { kind: 'ladder', from, to, result: 'fell', drop: level - seat.floor }
        : { kind: 'ladder', from, to, result: 'slid' },
  }
}

const dragBar = (
  state: GameState,
  { bar, cell }: Hit,
  direction: Direction,
  most: number,
): Pulled => {
  const from = state.bars[bar]
  const placed = pullBar(state, bar, direction, most)
  return placed
    ? {
        state: placed.state,
        pull: { kind: 'bar', bar, cell, from, to: placed.to, ...placed.marks },
      }
    : { state, pull: { kind: 'bar', bar, cell, from, to: from } }
}

const cellsOf = (pull: HookPull, side: 'from' | 'to'): Point[] =>
  pull.kind === 'bar' ? barCells(pull[side]) : [pull[side]]

// 큐브가 갈고리 칸에 새로 들어선 수의 사슬, before는 수를 두기 전
export const shoot = (before: GameState, state: GameState, direction: Direction): MoveResult => {
  const at = state.player
  if (same(before.player, at) || !isHook(state, at) || hasBox(state, at)) {
    return { state, events: [] }
  }

  const level = floorAt(state, at) ?? 0
  const line = lineFrom(state, at, direction)
  const wall = line.findIndex((p) => isWall(state, p, level))
  const caught = (wall < 0 ? line : line.slice(0, wall))
    .flatMap((p) => hitAt(state, p, level) ?? [])
    // 길게 누운 막대는 가까운 칸 하나
    .filter((hit, i, hits) => hit.kind !== 'bar' || hit.bar !== hits[i - 1]?.bar)
  const hits = state.stage.rules?.pierce ? caught : caught.slice(0, 1)

  let next = state
  let seat = 0
  const pulls: HookPull[] = []
  for (const hit of hits) {
    const seats = line.slice(seat, line.indexOf(hit.cell))
    const pulled =
      hit.kind === 'bar'
        ? dragBar(next, hit, direction, seats.length)
        : hit.kind === 'ladder'
          ? dragLadder(next, hit.cell, seats, level)
          : dragItem(next, hit.kind, hit.cell, seats, level)
    next = pulled.state
    pulls.push(pulled.pull)
    const covered = cellsOf(pulled.pull, 'to')
    seat = line.findLastIndex((p) => covered.some((c) => same(c, p))) + 1
  }

  const last = hits.at(-1)
  const end = last ? 'caught' : wall < 0 ? 'miss' : 'wall'
  // 사슬 끝이 닿는 칸, 빈손은 갈고리와 같은 높이의 마지막 땅, 누를 듯 보이는 스위치는 제외
  const tip = last
    ? line.indexOf(last.cell)
    : wall < 0
      ? line.findLastIndex((p) => floorAt(state, p) === level && !isSwitch(state, p))
      : wall
  return { state: next, events: [{ type: 'hooked', at, direction, reach: tip + 1, end, pulls }] }
}

// 끌려온 것이 새로 덮은 칸
export const landings = (events: GameEvent[]): Point[] =>
  events.flatMap((e) =>
    e.type === 'hooked'
      ? e.pulls.flatMap((pull) => {
          const left = cellsOf(pull, 'from')
          return cellsOf(pull, 'to').filter((p) => !left.some((q) => same(q, p)))
        })
      : [],
  )
