import type { Direction, Entity, Entry, GameEvent, GameState, MoveResult, Point } from '../types'
import { shoveBar } from './barRule'
import { shoveBox } from './boxRule'
import { barAt, hasBox, hasKeg, hasSkull, same, step } from './cellRule'
import { crumble } from './crackRule'
import { NIGHT_CYCLE, isDark, nightBeat } from './darkRule'
import { isFireBlocked } from './fireRule'
import { shoveKeg } from './kegRule'
import { isBarred, shoveSkull } from './skullRule'
import { floorAt, standHeight } from './stateRule'
import { isClosedDoor, lifts } from './switchRule'
import { arrive } from './walkRule'

type Eye = Extract<Entity, { type: 'eye' }>

type Step = Extract<GameEvent, { type: 'moved' | 'fell' | 'climbed' }>

export interface Sight extends Point {
  direction: Direction
  cells: Point[] // 보이는 칸, 눈에서 가까운 차례
}

const CLOCKWISE: Direction[] = ['up', 'right', 'down', 'left']

const turned = (direction: Direction, quarters: number) =>
  CLOCKWISE[(CLOCKWISE.indexOf(direction) + quarters) % 4]

const has = (list: Point[], p: Point) => list.some((q) => same(q, p))

const isStep = (e: GameEvent): e is Step =>
  e.type === 'moved' || e.type === 'fell' || e.type === 'climbed'

const eyesOf = (state: GameState) => state.stage.entities.filter((e): e is Eye => e.type === 'eye')

// 그 수에 바라보는 쪽, 도는 판은 지나간 어둠마다 한 번씩 시계 방향
const facing = (state: GameState, eye: Eye, moves: number) =>
  state.stage.rules?.turn ? turned(eye.dir, Math.floor(moves / NIGHT_CYCLE)) : eye.dir

const along = (eye: Point, direction: Direction, isOpen: (p: Point) => boolean) => {
  const cells: Point[] = []
  for (let p = step(eye, direction); isOpen(p); p = step(p, direction)) cells.push(p)
  return cells
}

const isHiding = (state: GameState, p: Point) =>
  hasBox(state, p) ||
  hasSkull(state, p) ||
  hasKeg(state, p) ||
  isBarred(state, p) ||
  isClosedDoor(state, p) ||
  isFireBlocked(state, p)

// 눈마다 바라보는 쪽과 보이는 칸
export const sights = (state: GameState): Sight[] =>
  eyesOf(state).map((eye) => {
    const { x, y } = eye
    const level = state.heights[y][x]
    const direction = facing(state, eye, state.moves)
    const isOpen = (p: Point) => floorAt(state, p) === level && !isHiding(state, p)
    return { x, y, direction, cells: along(eye, direction, isOpen) }
  })

const sightOn = (state: GameState, p: Point) => sights(state).find(({ cells }) => has(cells, p))

// 뜬 눈에 큐브가 보이는 자리
export const isSpotted = (state: GameState) => sightOn(state, state.player) !== undefined

// 가리는 것과 무관한 눈앞 길, 발판은 오르내린 두 높이 모두 포함
const isInLane = (state: GameState, p: Point, moves: number) =>
  !hasBox(state, p) &&
  eyesOf(state).some((eye) => {
    const level = state.heights[eye.y][eye.x]
    const isLevel = (q: Point) =>
      floorAt(state, q) === level ||
      lifts(state.stage).some((l) => same(l, q) && [0, 1].includes(level - state.heights[q.y][q.x]))
    return has(along(eye, facing(state, eye, moves), isLevel), p)
  })

// 이 어둠이 끝날 때 바라볼 길에 들어서기 전 칸, 길 안에서만 걸은 수는 앞 값 유지
const entryOf = (before: GameState, after: GameState, events: GameEvent[]): Entry | null => {
  const dawn = before.moves + NIGHT_CYCLE - nightBeat(before)
  if (!isInLane(after, after.player, dawn)) return null
  // 이번 수에 무너져 길에서 빠진 칸도 길 안
  const isOutside = (p: Point) => [before, after].every((state) => !isInLane(state, p, dawn))
  const entered = events.filter(isStep).findLast((e) => isOutside(e.from))
  if (!entered) return before.entry
  const { from, to } = entered
  return { ...from, direction: CLOCKWISE.find((side) => same(step(from, side), to)) }
}

const isFree = (state: GameState, p: Point) =>
  !isHiding(state, p) && !same(p, state.stage.goal) && !has(state.ladders, p) && !sightOn(state, p)

type Shoved = Extract<GameEvent, { type: 'skullPushed' | 'boxShoved' | 'kegShoved' | 'barShoved' }>

interface Exit {
  state: GameState
  path: Point[] // 들킨 칸부터 튕겨 나온 칸까지 이웃한 칸
  shoved?: Shoved
  lost?: true
}

type Shove = Pick<Exit, 'state' | 'shoved'>

// 같은 높이로 이어진 가장 가까운 빈칸, 거리가 같으면 heading의 오른쪽, 왼쪽, 앞, 뒤 차례
const nearest = (state: GameState, heading: Direction): Exit => {
  const level = floorAt(state, state.player)
  const paths = [[state.player]]
  for (const path of paths) {
    for (const quarters of [1, 3, 0, 2]) {
      const q = step(path.at(-1)!, turned(heading, quarters))
      if (floorAt(state, q) !== level || paths.some((other) => same(other.at(-1)!, q))) continue
      if (isFree(state, q)) return { state, path: [...path, q], lost: true }
      paths.push([...path, q])
    }
  }
  return { state, path: [state.player, state.player], lost: true }
}

// 한 칸 민 것, 고정된 것은 null
const shoveOnce = (state: GameState, p: Point, heading: Direction): Shove | null => {
  if (hasSkull(state, p)) {
    const skull = shoveSkull(state, p, heading)
    return skull && { state: skull.state, shoved: { ...skull.event, spotted: true } }
  }
  if (hasKeg(state, p)) {
    const keg = shoveKeg(state, p, heading)
    const pushed = keg?.events.find((e) => e.type === 'kegPushed')
    return keg && pushed ? { state: keg.state, shoved: { ...pushed, type: 'kegShoved' } } : null
  }
  if (isBarred(state, p)) {
    const index = barAt(state, p)
    const level = Math.max(floorAt(state, state.player) ?? 0, floorAt(state, p) ?? 0)
    const bar = state.bars[index].level === level ? shoveBar(state, index, p, heading) : null
    return bar && { state: bar.state, shoved: { ...bar.event, type: 'barShoved' } }
  }
  const box = hasBox(state, p) ? shoveBox(state, p, heading) : null
  const pushed = box?.events.find((e) => e.type === 'pushed')
  return box && pushed ? { state: box.state, shoved: { ...pushed, type: 'boxShoved' } } : null
}

// 튕겨 나온 큐브가 p에 서며 한 칸 민 것, 뒤가 막혔으면 오른쪽, 왼쪽 차례, 막대는 뒤로만, 못 서면 null
const shoveOff = (state: GameState, p: Point, heading: Direction) =>
  (isBarred(state, p) ? [0] : [0, 1, 3])
    .map((quarters) => shoveOnce(state, p, turned(heading, quarters)))
    .find((shove) => shove !== null && !isSpotted({ ...shove.state, player: p })) ?? null

// 눈앞 길 위의 칸 at에서 heading 쪽 옆 칸으로 나오기, 못 서는 칸이면 null
const besideOf = (
  after: GameState,
  at: Point,
  heading: Direction,
): (Shove & { to: Point }) | null => {
  const state = { ...after, player: { x: at.x, y: at.y } }
  const to = step(at, heading)
  const floor = floorAt(state, to)
  const level = floorAt(state, state.player) ?? 0
  if (floor === null || floor > level) return null

  // 윗면에 그대로 서는 낮은 땅의 상자
  const isMounted = hasBox(state, to) && floor < level
  if (isHiding(state, to) && !isMounted) {
    const shoved = shoveOff(state, to, heading)
    return shoved && { ...shoved, to }
  }
  return isSpotted({ ...state, player: to }) ? null : { state, to }
}

interface Stand extends Point {
  axis: Direction // 옆 칸의 오른쪽, 왼쪽 차례를 재는 쪽
}

const headingTo = (from: Point, to: Point) =>
  CLOCKWISE.find((side) => {
    const { x, y } = step({ x: 0, y: 0 }, side)
    return x === Math.sign(to.x - from.x) && y === Math.sign(to.y - from.y)
  })

// from 다음 칸부터 to까지 곧은 줄의 칸
const lineOf = (from: Point, to: Point) => {
  const heading = headingTo(from, to)
  const cells: Point[] = []
  if (!heading) return cells
  for (let p = step(from, heading); !same(p, to); p = step(p, heading)) cells.push(p)
  return [...cells, to]
}

// 들킨 칸에서 처음 들어선 corner까지 되짚는 칸, 두 길이 만나는 칸에서 한 번 꺾는 줄
const trailOf = (from: Point, corner: Point, axis: Direction): Stand[] => {
  const isUpright = axis === 'up' || axis === 'down'
  const cross = isUpright ? { x: from.x, y: corner.y } : { x: corner.x, y: from.y }
  return [
    ...lineOf(from, cross).map((p) => ({ ...p, axis })),
    ...lineOf(cross, corner).map((p) => ({ ...p, axis: headingTo(cross, corner)! })),
  ]
}

// 선 칸, 온 길을 되짚는 칸, 앞 칸 차례로 옆 칸이 열린 첫 칸에서 나오는 길, 옆 칸은 들어온 쪽, 반대쪽 차례
// 들어온 쪽이 길 안이거나 모르면 시선의 오른쪽, 왼쪽 차례, 그래도 없으면 막힌 칸을 넘어 들어서기 전 칸
const exitOf = (state: GameState, entry: Entry | null, sight: Sight): Exit => {
  const { player } = state
  const axis = sight.direction
  const level = floorAt(state, player)
  const home = entry?.direction && turned(entry.direction, 2)
  const outside = entry && !sightOn(state, entry) ? entry : null
  const isOpen = (p: Point) =>
    floorAt(state, p) === level && !isHiding(state, p) && !same(p, state.stage.goal)
  const corner = entry?.direction ? step(entry, entry.direction) : player
  const trail = trailOf(player, corner, axis)
  const blocked = trail.findIndex((p) => !isOpen(p))
  const stands = [{ ...player, axis }, ...(blocked < 0 ? trail : trail.slice(0, blocked))]
  const ahead = (
    trail.length > 0 ? [turned(headingTo(player, trail[0])!, 2)] : [axis, turned(axis, 2)]
  )
    .map((heading): Stand => ({ ...step(player, heading), axis }))
    .filter(isOpen)

  const leave = (at: Stand) => {
    const sides = [turned(at.axis, 1), turned(at.axis, 3)]
    const isHomeward = home && (sides.includes(home) || (outside && same(step(at, home), outside)))
    return (isHomeward ? [home, ...sides.filter((side) => side !== home)] : sides)
      .map((heading) => besideOf(state, at, heading))
      .find((exit) => exit !== null)
  }
  for (const route of [
    ...stands.map((_, i) => stands.slice(0, i + 1)),
    ...ahead.map((p) => [stands[0], p]),
  ]) {
    const exit = leave(route.at(-1)!)
    if (exit) return { ...exit, path: [...route, exit.to] }
  }

  if (outside && home && floorAt(state, outside) !== null) {
    const isBlocked = isHiding(state, outside) && !hasBox(state, outside)
    const shove = isBlocked ? shoveOff(state, outside, home) : { state }
    if (shove) return { ...shove, path: [player, ...trail, outside] }
  }
  return nearest(state, axis)
}

const spottedEvent = (
  before: GameState,
  { state, path, lost }: Exit,
): Extract<GameEvent, { type: 'spotted' }> => {
  const cells = path.map(({ x, y }) => ({ x, y }))
  const [from, to] = [cells[0], cells.at(-1)!]
  const passed = cells.slice(1, -1)
  const isOver = passed.some(
    (p) => floorAt(state, p) !== floorAt(before, from) || isHiding(state, p),
  )
  return {
    type: 'spotted',
    from,
    to,
    via: passed,
    rise: standHeight(state, to) - standHeight(before, from),
    ...(isOver && { over: true }),
    ...(lost && { lost }),
  }
}

// 눈을 뜬 동안 시선에 든 수, 밀린 물건과 이동 1회만 남기고 원래대로, 밀린 물건이 길을 터 원래 칸도 보이면 그 옆 빈칸
export const bounce = (before: GameState, acted: GameState, events: GameEvent[]): MoveResult => {
  const { player: from, moves, dirUses } = acted
  const to = before.player
  const kept = acted.pushes > before.pushes ? { ...acted, cleared: false } : before
  const state = { ...kept, player: to, moves, dirUses }
  const sight = sightOn(state, to)
  const isBeside = (p: Point) => floorAt(state, p) === floorAt(state, to) && isFree(state, p)
  const side = [1, 3]
    .map((quarters) => step(to, turned(headingTo(from, to)!, quarters)))
    .find(isBeside)
  const exit: Exit = !sight
    ? { state, path: [from, to] }
    : side
      ? { state, path: [from, to, side] }
      : nearest({ ...state, player: from }, sight.direction)
  return {
    state: { ...state, player: exit.path.at(-1)! },
    events: [...events.filter((e) => e.type !== 'pickedUp'), spottedEvent(acted, exit)],
  }
}

// 수 끝에 뜬 눈이 본 큐브의 튕김, 내려선 칸도 걸어 들어간 것처럼 닳고 줍는 칸
export const settleEyes = (
  before: GameState,
  after: GameState,
  events: GameEvent[],
): MoveResult => {
  if (eyesOf(after).length === 0) return { state: after, events: [] }

  const entry = entryOf(before, after, events)
  const turns = after.stage.rules?.turn === true
  const isDawn = isDark(before) && !isDark(after)
  const awoke: GameEvent[] = isDawn ? [{ type: 'awoke', ...(turns && { turned: true }) }] : []
  const sight = isDark(after) || after.cleared ? undefined : sightOn(after, after.player)
  if (!sight) {
    // 도는 눈은 밝아질 때마다 다음에 바라볼 길로 새로 세는 칸
    const renewed = turns && nightBeat(after) === 0
    return { state: { ...after, entry: renewed ? null : entry }, events: awoke }
  }

  const exit = exitOf(after, entry, sight)
  const spotted = spottedEvent(after, exit)
  const last = { ...exit.state, player: exit.path.at(-2)! }
  const landed = arrive(last, spotted.to, sight.direction, spotted)
  const worn = crumble(after, { ...landed.state, moves: after.moves, entry: null })
  return {
    state: worn.state,
    events: [...awoke, ...landed.events, ...(exit.shoved ? [exit.shoved] : []), ...worn.events],
  }
}
