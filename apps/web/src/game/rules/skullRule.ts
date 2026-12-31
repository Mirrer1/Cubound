import type { Direction, GameEvent, GameState, MoveResult, Point, Skull } from '../types'
import { boxLanding } from './boxRule'
import { barAt, hasBox, hasKeg, hasSkull, same, step } from './cellRule'
import { isDark } from './darkRule'
import { isFireBlocked } from './fireRule'
import { floorAt, isBridge, standHeight } from './stateRule'
import { isClosedDoor } from './switchRule'
import { walk } from './walkRule'

// 길이가 같은 길과 같은 칸으로 가는 해골의 앞뒤를 정하는 방향 차례
const SIDES: Direction[] = ['left', 'right', 'up', 'down']

const isBeside = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1

// 큐브는 제자리인 해골 한 칸 옮기기, 구덩이 쪽은 불가
export const shoveSkull = (state: GameState, { x, y }: Point, direction: Direction) => {
  const from = { x, y }
  const level = floorAt(state, from) ?? 0
  const to = step(from, direction)
  const floor = boxLanding(state, to, level)
  if (floor === null || floor < 0) return null

  const pushed = { type: 'skullPushed' as const, from, to }
  return {
    state: { ...state, skulls: state.skulls.map((s) => (same(s, from) ? { ...s, ...to } : s)) },
    event:
      floor < level
        ? { ...pushed, result: 'fell' as const, drop: level - floor }
        : { ...pushed, result: 'slid' as const },
  }
}

// 상자처럼 미는 해골
export const pushSkull = (
  state: GameState,
  skull: Point,
  direction: Direction,
): MoveResult | null => {
  const shoved = shoveSkull(state, skull, direction)
  if (!shoved) return null
  const pushed: GameState = { ...shoved.state, pushes: state.pushes + 1 }
  return walk(pushed, skull, floorAt(state, skull) ?? 0, direction, [shoved.event])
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

// 땅에 놓인 막대, 다리로 놓인 막대는 통과
export const isBarred = (state: GameState, p: Point) => {
  const bar = barAt(state, p)
  return bar >= 0 && !isBridge(state, state.bars[bar])
}

// 걸어 들어갈 수 있는 칸, 같이 걷는 해골이 선 칸은 포함
const isWalkable = (state: GameState, p: Point) =>
  floorAt(state, p) !== null &&
  !same(p, state.player) &&
  !same(p, state.stage.goal) &&
  !hasBox(state, p) &&
  !hasKeg(state, p) &&
  !isBarred(state, p) &&
  !state.ladders.some((l) => same(l, p)) &&
  !isClosedDoor(state, p) &&
  !isFireBlocked(state, p)

const riseOf = (state: GameState, from: Point, to: Point) =>
  (floorAt(state, to) ?? 0) - (floorAt(state, from) ?? 0)

const distance = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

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
      if (!isOpen(from)) continue
      steps[from.y][from.x] = steps[to.y][to.x] + 1
      queue.push(from)
    }
  }
  return ({ x, y }: Point) => steps[y]?.[x] ?? Infinity
}

// 집으로 들어갈 수 있는 옆 칸
const homeDoors = (state: GameState) => {
  const { goal } = state.stage
  return SIDES.map((side) => step(goal, side)).filter((p) => floorAt(state, p) !== null)
}

type WalkEvent = (from: Point, to: Point, rise: number) => GameEvent

// before는 수를 두기 전, start는 해골이 걷기 전
const walkEventOf =
  (before: GameState, start: GameState): WalkEvent =>
  (from, to, rise) => {
    if (!isClosedDoor(before, to)) return { type: 'skullWalked', from, to, rise }
    if (isClosedDoor(start, to))
      return { type: 'skullWalked', from, to, rise, opened: true, bySkull: true }
    return isDark(start)
      ? { type: 'skullWalked', from, to, rise, opened: true }
      : { type: 'skullWalked', from, to, rise, opened: true, dawn: true }
  }

// ends에 가까운 해골부터 한 칸, 길이가 같으면 큐브에 곧게 가까워지는 쪽, 그다음 좌우
const advance = (
  walkEvent: WalkEvent,
  state: GameState,
  walkers: Skull[],
  ends: Point[],
  parked: Point[],
): MoveResult & { lost: Skull[] } => {
  if (walkers.length === 0) return { state, events: [], lost: [] }

  const steps = stepsTo(state, ends, walkers, parked)
  const events: GameEvent[] = []
  let next = state
  walkers
    .filter((from) => steps(from) > 0 && steps(from) < Infinity)
    .map((from) => {
      const near = (side: Direction) => distance(step(from, side), state.player)
      const sides = SIDES.filter((side) => steps(step(from, side)) === steps(from) - 1)
      const [side] = sides.sort((a, b) => near(a) - near(b))
      return { from, side: SIDES.indexOf(side) }
    })
    .sort((a, b) => steps(a.from) - steps(b.from) || a.side - b.side)
    .forEach(({ from, side }) => {
      const to = step(from, SIDES[side])
      if (hasSkull(next, to)) return
      next = {
        ...next,
        skulls: next.skulls.map((s) => (same(s, from) ? { ...s, ...to } : s)),
      }
      events.push(walkEvent(from, to, riseOf(state, from, to)))
    })
  return { state: next, events, lost: walkers.filter((from) => steps(from) === Infinity) }
}

const sideToward = (from: Point, sides: Direction[], player: Point) =>
  [...sides].sort((a, b) => distance(step(from, a), player) - distance(step(from, b), player))[0]

// 큐브까지 길이 없는 해골은 갈 수 있는 칸 중 큐브에 가장 가까운 자리로 한 칸
// 그 자리에 닿았으면 큐브에 가까운 옆 칸으로 한 칸, 다음 수에 되돌아와 오가는 걸음, 사방이 막히면 움찔
const wander = (
  walkEvent: WalkEvent,
  state: GameState,
  lost: Skull[],
  parked: Point[],
): MoveResult => {
  const events: GameEvent[] = []
  let next = state
  lost.forEach((from) => {
    const walls = [...parked, ...next.skulls.filter((s) => !same(s, from))]
    const isOpen = (p: Point) => !walls.some((w) => same(w, p)) && isWalkable(next, p)
    const region = [{ x: from.x, y: from.y }]
    const seen = next.heights.map((row) => row.map(() => false))
    seen[from.y][from.x] = true
    for (const p of region)
      for (const side of SIDES) {
        const q = step(p, side)
        if (seen[q.y]?.[q.x] !== false || !isOpen(q)) continue
        seen[q.y][q.x] = true
        region.push(q)
      }
    const best = Math.min(...region.map((p) => distance(p, next.player)))
    const spots = region.filter((p) => distance(p, next.player) === best)
    const steps = stepsTo(next, spots, [from], walls)
    const sides = SIDES.filter((side) =>
      distance(from, next.player) > best
        ? steps(step(from, side)) === steps(from) - 1
        : isOpen(step(from, side)),
    )
    const side = sideToward(from, sides, next.player)
    if (!side) {
      events.push({ type: 'skullStuck', at: from })
      return
    }
    const to = step(from, side)
    next = { ...next, skulls: next.skulls.map((s) => (same(s, from) ? { ...s, ...to } : s)) }
    events.push(walkEvent(from, to, riseOf(state, from, to)))
  })
  return { state: next, events }
}

// 큐브와 같은 높이인 옆 칸, 없으면 옆 칸 전부
const chaseEnds = (state: GameState) => {
  const sides = SIDES.map((side) => step(state.player, side))
  const level = standHeight(state, state.player)
  const flat = sides.filter((p) => floorAt(state, p) === level)
  return flat.length > 0 ? flat : sides
}

// 어둠에 둔 수마다 한 칸, 보스 해골이 집으로 먼저 걷고 나머지는 큐브 옆으로
// 목표 칸에 선 해골과 이번 수에 못 걸은 보스 해골은 벽
export const walkSkulls = (before: GameState, state: GameState): MoveResult => {
  if (!isDark(before) || state.skulls.length === 0) return { state, events: [] }

  const boss = state.skulls.filter((s) => s.boss)
  const ends = chaseEnds(state)
  const parked = state.skulls.filter((s) => !s.boss && ends.some((e) => same(e, s)))
  const walkEvent = walkEventOf(before, state)
  const led = advance(walkEvent, state, boss, homeDoors(state), parked)
  const chased = advance(
    walkEvent,
    led.state,
    led.state.skulls.filter((s) => !s.boss && !parked.some((p) => same(p, s))),
    ends,
    led.events.length > 0 ? parked : [...parked, ...boss],
  )
  const strayed = wander(walkEvent, chased.state, chased.lost, parked)
  return {
    state: strayed.state,
    events: [...led.events, ...chased.events, ...strayed.events],
  }
}

const sideOf = (from: Point, to: Point) => SIDES.find((side) => same(step(from, side), to))

// 걷는 해골은 가는 쪽, 붙잡은 해골은 큐브 쪽, 나머지는 밀려도 끌려도 밝아져도 보던 쪽
export const gazeSkulls = (state: GameState, events: GameEvent[]): GameState => {
  if (state.skulls.length === 0) return state

  const holding = grabbers(state)
  const pulls = events.flatMap((e) => (e.type === 'hooked' ? e.pulls : []))
  const gazes = state.skulls.flatMap((s) => {
    const pushed = events.find((e) => e.type === 'skullPushed' && same(e.to, s))
    // 튕겨 나온 큐브에 밀린 해골은 밀리기 전까지 걸은 해골
    const stop = pushed?.type === 'skullPushed' && pushed.spotted ? pushed.from : s
    const walked = events.find((e) => e.type === 'skullWalked' && same(e.to, stop))
    const hung = pulls.find((p) => same(p.to, s))
    const was = pushed?.type === 'skullPushed' ? pushed.from : (hung?.from ?? s)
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
