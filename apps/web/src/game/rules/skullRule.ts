import type { Direction, GameEvent, GameState, MoveResult, Point, Skull } from '../types'
import { boxLanding } from './boxRule'
import { hasBar, hasBox, hasKeg, hasSkull, same, step } from './cellRule'
import { isDark } from './darkRule'
import { isFireBlocked } from './fireRule'
import { floorAt, standHeight } from './stateRule'
import { isClosedDoor } from './switchRule'
import { walk } from './walkRule'

// 길이가 같은 길과 같은 칸으로 가는 해골의 앞뒤를 정하는 방향 차례
const SIDES: Direction[] = ['left', 'right', 'up', 'down']

const isBeside = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1

// 상자처럼 미는 해골, 구덩이 쪽은 막힘
export const pushSkull = (
  state: GameState,
  skull: Point,
  direction: Direction,
): MoveResult | null => {
  const level = floorAt(state, skull) ?? 0
  const to = step(skull, direction)
  const floor = boxLanding(state, to, level)
  if (floor === null || floor < 0) return null

  const next: GameState = {
    ...state,
    skulls: state.skulls.map((s) => (same(s, skull) ? { ...s, ...to } : s)),
    pushes: state.pushes + 1,
  }
  return walk(next, skull, level, direction, [
    floor < level
      ? { type: 'skullPushed', from: skull, to, result: 'fell', drop: level - floor }
      : { type: 'skullPushed', from: skull, to, result: 'slid' },
  ])
}

// 어둠에 큐브 바로 옆 같은 높이에 선 해골, 하나라도 있으면 붙잡힌 큐브
export const grabbers = (state: GameState): Point[] =>
  isDark(state) && !state.cleared
    ? state.skulls.filter(
        (s) =>
          !s.boss &&
          isBeside(s, state.player) &&
          floorAt(state, s) === standHeight(state, state.player),
      )
    : []

// 걸어 들어갈 수 있는 칸, 같이 걷는 해골이 선 칸은 포함
const isWalkable = (state: GameState, p: Point) =>
  floorAt(state, p) !== null &&
  !same(p, state.player) &&
  !same(p, state.stage.goal) &&
  !hasBox(state, p) &&
  !hasKeg(state, p) &&
  !hasBar(state, p) &&
  !state.ladders.some((l) => same(l, p)) &&
  !isClosedDoor(state, p) &&
  !isFireBlocked(state, p)

const riseOf = (state: GameState, from: Point, to: Point) =>
  (floorAt(state, to) ?? 0) - (floorAt(state, from) ?? 0)

// 내려가기는 자유, 한 층 오르기는 그쪽에 기댄 사다리만
const canStep = (state: GameState, from: Point, to: Point) => {
  const rise = riseOf(state, from, to)
  return (
    rise <= 0 ||
    (rise === 1 &&
      state.leaningLadders.some((l) => same(l, from) && same(step(l, l.direction), to)))
  )
}

// ends까지 남은 걸음 수, 멈춰 선 해골 parked는 벽, 길 없는 칸은 Infinity
const stepsTo = (state: GameState, ends: Point[], walkers: Point[], parked: Point[]) => {
  const steps = state.heights.map((row) => row.map(() => Infinity))
  const isOpen = (p: Point) =>
    steps[p.y]?.[p.x] === Infinity && !parked.some((s) => same(s, p)) && isWalkable(state, p)

  const queue = ends.filter(isOpen)
  queue.forEach(({ x, y }) => (steps[y][x] = 0))
  for (const to of queue) {
    if (walkers.every(({ x, y }) => steps[y][x] < Infinity)) break
    for (const side of SIDES) {
      const from = step(to, side)
      if (!isOpen(from) || !canStep(state, from, to)) continue
      steps[from.y][from.x] = steps[to.y][to.x] + 1
      queue.push(from)
    }
  }
  return ({ x, y }: Point) => steps[y]?.[x] ?? Infinity
}

// 집으로 들어갈 수 있는 옆 칸
const homeDoors = (state: GameState) => {
  const { goal } = state.stage
  return SIDES.map((side) => step(goal, side)).filter(
    (p) => floorAt(state, p) !== null && canStep(state, p, goal),
  )
}

// ends에 가까운 해골부터 한 칸, 앞이 막힌 해골은 대기
const advance = (
  before: GameState,
  state: GameState,
  walkers: Skull[],
  ends: Point[],
  parked: Point[],
): MoveResult => {
  if (walkers.length === 0) return { state, events: [] }

  const steps = stepsTo(state, ends, walkers, parked)
  const events: GameEvent[] = []
  let next = state
  walkers
    .filter((from) => steps(from) > 0 && steps(from) < Infinity)
    .map((from) => {
      const closer = (to: Point) => steps(to) === steps(from) - 1 && canStep(state, from, to)
      return { from, side: SIDES.findIndex((side) => closer(step(from, side))) }
    })
    .sort((a, b) => steps(a.from) - steps(b.from) || a.side - b.side)
    .forEach(({ from, side }) => {
      const to = step(from, SIDES[side])
      if (hasSkull(next, to)) return
      next = {
        ...next,
        skulls: next.skulls.map((s) => (same(s, from) ? { ...s, ...to } : s)),
      }
      const rise = riseOf(state, from, to)
      events.push(
        isClosedDoor(before, to)
          ? { type: 'skullWalked', from, to, rise, opened: true }
          : { type: 'skullWalked', from, to, rise },
      )
    })
  return { state: next, events }
}

// 어둠에 둔 수마다 한 칸, 보스 해골이 집으로 먼저 걷고 나머지는 큐브 옆으로
// 큐브 옆에 선 해골과 이번 수에 못 걸은 보스 해골은 벽
export const walkSkulls = (before: GameState, state: GameState): MoveResult => {
  if (!isDark(before) || state.skulls.length === 0) return { state, events: [] }

  const boss = state.skulls.filter((s) => s.boss)
  const parked = state.skulls.filter((s) => !s.boss && isBeside(s, state.player))
  const led = advance(before, state, boss, homeDoors(state), parked)
  const chased = advance(
    before,
    led.state,
    led.state.skulls.filter((s) => !s.boss && !isBeside(s, state.player)),
    SIDES.map((side) => step(state.player, side)),
    led.events.length > 0 ? parked : [...parked, ...boss],
  )
  return { state: chased.state, events: [...led.events, ...chased.events] }
}

const sideOf = (from: Point, to: Point) => SIDES.find((side) => same(step(from, side), to))

// 걷는 해골은 가는 쪽, 붙잡은 해골은 큐브 쪽, 나머지는 밀려도 밝아져도 보던 쪽
export const gazeSkulls = (state: GameState, events: GameEvent[]): GameState => {
  if (state.skulls.length === 0) return state

  const holding = grabbers(state)
  const gazes = state.skulls.flatMap((s) => {
    const walked = events.find((e) => e.type === 'skullWalked' && same(e.to, s))
    const pushed = events.find((e) => e.type === 'skullPushed' && same(e.to, s))
    const was = pushed?.type === 'skullPushed' ? pushed.from : s
    const direction = holding.some((h) => same(h, s))
      ? sideOf(s, state.player)
      : walked?.type === 'skullWalked'
        ? sideOf(walked.from, walked.to)
        : state.gazes.find((g) => same(g, was))?.direction
    return direction ? [{ x: s.x, y: s.y, direction }] : []
  })
  return { ...state, gazes }
}

// 붙잡기 시작한 해골과 놓은 해골
export const holdEvents = (before: GameState, after: GameState): GameEvent[] => {
  if (after.skulls.length === 0) return []
  const held = grabbers(before)
  const holding = grabbers(after)
  const grabbed = holding.filter((s) => !held.some((h) => same(h, s)))
  const released = held.filter((s) => !holding.some((h) => same(h, s)))
  const grab: GameEvent = isDark(before)
    ? { type: 'grabbed', at: grabbed }
    : { type: 'grabbed', at: grabbed, nightfall: true }
  return [
    ...(grabbed.length > 0 ? [grab] : []),
    ...(released.length > 0 ? [{ type: 'released', at: released } as const] : []),
  ]
}
