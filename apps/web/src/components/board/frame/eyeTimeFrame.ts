import { BAR, CUBE, KEG_SHAPE } from '../view'
import { clamp01, easeIn, easeOut, glide, lerp, smooth } from './curveFrame'
import { same } from '@/game/rules'
import type { GameEvent, GameState, Point } from '@/game/types'

export type Spotted = Extract<GameEvent, { type: 'spotted' }>
export type CargoShoved = Extract<GameEvent, { type: 'boxShoved' | 'kegShoved' }>
type Shoved = CargoShoved | Extract<GameEvent, { type: 'skullPushed' | 'barShoved' }>

// 들킨 큐브가 튕겨 나가는 초, 한 칸은 바람과 폭발에 밀려 가는 칸과 같은 빠르기
export const THROW = {
  cell: 0.3,
  hop: 0.34, // 되짚으며 이어 튕기는 한 칸
  land: 0.6, // 그 칸에 내려앉으며 줄어든 빠르기, 평균 기준
  perCell: 0.18, // 물건을 넘는 길에서 한 칸 넘는 칸 하나의 몫
  perLayer: 0.1,
  pause: 0.06, // 다 들어선 뒤 튕겨 나가기 전까지 멈춘 몫
}

// 눈꺼풀이 옮겨 가고 눈이 돌고 시선이 나타나는 초, 들킨 칸이 물들고 옅어지는 초
// dawn은 어둠이 걷히며 시선이 나타나는 초, 판 전체를 다시 칠하는 무거운 장면들보다 긴 시간
export const GAZE = { lid: 0.36, turn: 0.42, ray: 0.22, dawn: 0.42, red: 0.2, fade: 0.4 }

// 새로 뻗은 시선이 닿은 뒤에 칸이 물들게 늦추는 초, 밝아진 수와 구덩이를 메운 수
export const REACH = { dawn: 0.08, filled: 0.15 }

// 튕겨 나온 큐브에 밀린 상자와 화약통의 초, sink는 낮은 칸으로 떨어지기 시작하는 때
const SHOVE = { slide: 0.3, fill: 0.34, fall: 0.32, perLayer: 0.05, sink: 0.16 }

// 뒤가 막힌 물건이 옆으로 비키는 초와 그 자리로 드는 큐브의 초
const SWERVE = {
  box: 0.36,
  keg: 0.36,
  skull: 0.33,
  late: 0.1, // 뒤로 밀릴 때보다 늦게 내려가고 멈추는 몫
  cube: 0.42,
  lead: 0.185, // 큐브가 닿기 전에 물건이 먼저 비키는 초
}

// 튕겨 나가며 뜨는 px와 꼭대기가 평평한 정도, far는 물건을 넘는 길
const ARC = { near: { top: 10, flat: 2 }, far: { top: 36, flat: 3 } }

export interface Swerve {
  kind: 'skull' | 'box' | 'keg'
  late: number // 뒤로 밀릴 때보다 늦게 내려가고 멈추는 초
  to: Point // 물건이 가는 칸
  crossed: boolean // 물건이 비키는 동안 큐브와 앞뒤가 뒤바뀌는 쪽
}

export interface Throw {
  event: Spotted
  own: GameEvent[] // 들키기 전까지의 이벤트
  rest: GameEvent[] // 튕겨 나온 뒤의 이벤트
  clear: number // 큐브가 다 서고 시선을 가리던 것이 다 비킨 때
  from: number // 튕겨 나가기 시작하는 때
  hops: Hop[]
  last: number // 마지막 칸으로 튕기는 때
  hit: number // 도착 칸에 선 것이 밀리기 시작하는 때, 없으면 to
  touch: number // 큐브 앞면이 그것에 닿는 때, 없으면 to
  to: number // 다 튕겨 나온 때
  swerve: Swerve | null // 뒤가 막힌 물건을 옆으로 튕기는 수
}

// 넘어가는 길이 꺾는 칸 앞뒤로 둥글게 도는 칸
const CORNER = 0.3
// 튕겨 나간 큐브의 앞면이 도착 칸에 선 것에 닿는 남은 칸, 막대는 길이 쪽 끝과 옆면
export const CONTACT = {
  skull: 0.595,
  box: CUBE,
  keg: (CUBE + KEG_SHAPE.body) / 2,
  barEnd: CUBE / 2 + BAR.reach,
  barSide: (CUBE + BAR.base.width) / 2,
}

const KIND = { boxShoved: 'box', kegShoved: 'keg', skullPushed: 'skull' } as const

// 바닥에 안 닿고 한 번에 튕겨 가는 길
interface Hop {
  legs: { from: Point; to: Point; start: number; length: number; u: number; v: number }[]
  length: number
  rise: number
  start: number // 튕겨 나가기 시작한 뒤로 이 길에 들어서는 초
  seconds: number
  into: number // 이 길 평균 빠르기에 견준 들어서고 나가는 빠르기, 앞뒤로 이어지는 쪽은 같은 빠르기
  out: number
}

const legsOf = (path: Point[]) => {
  let start = 0
  return path.slice(1).map((to, i) => {
    const from = path[i]
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
    const leg = {
      from,
      to,
      start,
      length,
      u: (to.x - from.x) / length,
      v: (to.y - from.y) / length,
    }
    start += length
    return leg
  })
}

// 한 칸마다 내려앉아 다시 튕기는 길, 물건을 넘는 수는 한 번에 가는 길 하나
const hopsOf = ({ from, via, to, rise, over }: Spotted, swerve: Swerve | null): Hop[] => {
  const path = [from, ...via, to]
  const paths = over ? [path] : path.slice(1).map((end, i) => [path[i], end])
  let start = 0
  return paths.map((cells, i) => {
    const isLast = i === paths.length - 1
    const legs = legsOf(cells)
    const length = legs.reduce((sum, leg) => sum + leg.length, 0)
    const first = paths.length > 1 ? THROW.hop : THROW.cell
    const seconds =
      (isLast && swerve ? SWERVE.cube : first) +
      THROW.perCell * Math.max(0, length - 1) +
      (isLast ? THROW.perLayer * Math.abs(rise) : 0)
    const hop = {
      legs,
      length,
      rise: isLast ? rise : 0,
      start,
      seconds,
      into: i > 0 ? (THROW.land * seconds) / THROW.hop : 0,
      out: isLast ? 0 : THROW.land,
    }
    start += seconds
    return hop
  })
}

// 가로로 나아가는 구간, 먼저 뜨는 몫이나 끝에 내려앉는 몫을 뺀 나머지
const strideOf = ({ rise }: Hop) =>
  rise > 0 ? { from: 0.1, span: 0.9 } : { from: 0, span: rise < 0 ? 0.9 : 1 }

// 큐브가 s초에 간 칸
const goneAt = (hop: Hop, s: number) => {
  const { from, span } = strideOf(hop)
  const t = clamp01((s / hop.seconds - from) / span)
  return hop.length * glide(t, hop.rise > 0 ? 0 : hop.into, hop.out)
}

// 큐브가 물건까지 남은 칸이 left가 되는 초
const reachAt = (hop: Hop, left: number) => {
  let [low, high] = [0, hop.seconds]
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2
    if (hop.length - goneAt(hop, middle) > left) low = middle
    else high = middle
  }
  return high
}

const contactOf = (shoved: Shoved) =>
  shoved.type === 'barShoved'
    ? shoved.pivot
      ? CONTACT.barSide
      : CONTACT.barEnd
    : CONTACT[KIND[shoved.type]]

// from에 튕겨 나가기 시작하는 큐브의 길과 때, 옆으로 튕기는 물건
export const flightOf = (event: Spotted, rest: GameEvent[], from: number) => {
  const shoved = shovedIn(rest)
  const swerve = shoved ? swerveOf(event, shoved) : null
  const hops = hopsOf(event, swerve)
  const hop = hops.at(-1)!
  const last = from + hop.start
  const to = last + hop.seconds
  const touch = shoved ? last + reachAt(hop, contactOf(shoved)) : to
  const hit = swerve ? Math.max(from, touch - SWERVE.lead) : touch
  return { from, hops, last, hit, touch, to, swerve }
}

// 되짚는 칸과 거기 내려앉았다 다시 튕기는 때
export const landingsOf = ({ hops, from }: Pick<Throw, 'hops' | 'from'>) =>
  hops.slice(1).map(({ legs, start }) => ({ ...legs[0].from, at: from + start }))

const bend = (a: Point, b: Point, c: Point, u: number): Point => ({
  x: lerp(lerp(a.x, b.x, u), lerp(b.x, c.x, u), u),
  y: lerp(lerp(a.y, b.y, u), lerp(b.y, c.y, u), u),
})

export interface ThrowSpot extends Point {
  cells: Point[] // 걸친 칸
  risen: number // 층 차이를 오르내린 몫 0~1
  lift: number // 떠오른 px
}

// d칸 간 자리와 걸친 칸
const spotOn = ({ legs }: Hop, d: number): Pick<ThrowSpot, 'x' | 'y' | 'cells'> => {
  const index = legs.findLastIndex((leg) => leg.start <= d)
  const { from, start, length, u, v } = legs[index]
  const at = d - start
  const step = Math.min(Math.floor(at), length - 1)
  const cells = [step, step + 1].map((n) => ({ x: from.x + u * n, y: from.y + v * n }))
  // 앞이나 뒤 구간과 이어지는 모퉁이
  const turn = at < CORNER ? index : length - at < CORNER ? index + 1 : 0
  if (turn > 0 && turn < legs.length) {
    const [into, out] = [legs[turn - 1], legs[turn]]
    const corner = out.from
    const spot = bend(
      { x: corner.x - into.u * CORNER, y: corner.y - into.v * CORNER },
      corner,
      { x: corner.x + out.u * CORNER, y: corner.y + out.v * CORNER },
      (d - out.start + CORNER) / (2 * CORNER),
    )
    return { ...spot, cells }
  }
  return { x: from.x + u * at, y: from.y + v * at, cells }
}

// 튕겨 나가는 동안의 자리, 벽에 닿기 전에 다 오르고 벽에서 벗어나며 내려앉는 높이
export const throwSpot = (thrown: Throw, now: number): ThrowSpot => {
  const { event, hops, from, to } = thrown
  const hop = hops.findLast(({ start }) => from + start <= now) ?? hops[0]
  const isLast = hop === hops.at(-1)
  const s = Math.max(0, now - from - hop.start)
  const p = clamp01(s / hop.seconds)
  const gone = goneAt(hop, s)
  const arc = event.over ? ARC.far : ARC.near
  return {
    ...spotOn(hop, gone),
    risen: !isLast
      ? 0
      : event.rise > 0
        ? glide(clamp01(p / 0.5), hop.into, 0)
        : easeIn(clamp01(1 - (to - now) / (0.45 * hop.seconds))),
    lift: arc.top * (1 - Math.abs((2 * gone) / hop.length - 1) ** arc.flat),
  }
}

// 튕겨 나온 큐브에 밀린 것
export const shovedIn = (events: GameEvent[]) =>
  events.find(
    (e): e is Shoved =>
      e.type === 'boxShoved' ||
      e.type === 'kegShoved' ||
      e.type === 'barShoved' ||
      (e.type === 'skullPushed' && e.spotted === true),
  )

const befores = new WeakMap<GameEvent[], GameState>()

const unshoved = (before: GameState, game: GameState, shoved: Shoved): GameState => {
  if (shoved.type === 'barShoved') {
    const bars = game.bars.map((bar, i) => (i === shoved.bar ? shoved.from : bar))
    return { ...game, bars, held: before.held }
  }
  const { type, from, to, result } = shoved
  const back = <T extends Point>(list: T[]) =>
    list.map((item) => (same(item, to) ? { ...item, ...from } : item))
  if (type === 'skullPushed') return { ...game, skulls: back(game.skulls) }
  if (type === 'kegShoved') return { ...game, kegs: back(game.kegs) }
  const heights = game.heights.map((row, y) =>
    row.map((h, x) => (result === 'filled' && same({ x, y }, to) ? before.heights[y][x] : h)),
  )
  return { ...game, heights, boxes: [...game.boxes.filter((b) => !same(b, to)), from] }
}

// 튕겨 나온 큐브에 밀린 것이 아직 제자리인 판, 안 민 수는 null
export const beforeShove = (before: GameState, game: GameState, events: GameEvent[]) => {
  const shoved = shovedIn(events)
  if (!shoved) return null
  const state = befores.get(events) ?? unshoved(before, game, shoved)
  befores.set(events, state)
  return state
}

// 큐브가 날아온 쪽과 직각으로 밀린 물건, 뒤로 밀린 물건은 null
const swerveOf = ({ from, via, to }: Spotted, shoved: Shoved): Swerve | null => {
  if (shoved.type === 'barShoved') return null
  const before = via.at(-1) ?? from
  const [u, v] = [to.x - before.x, to.y - before.y]
  const [dx, dy] = [shoved.to.x - shoved.from.x, shoved.to.y - shoved.from.y]
  if (dx * u + dy * v !== 0) return null
  return {
    kind: KIND[shoved.type],
    late: SWERVE.late,
    to: shoved.to,
    crossed: u + v !== dx + dy,
  }
}

// 옆으로 튕기는 물건이 간 몫 0~1
export const swerveGone = ({ swerve, hit }: Pick<Throw, 'swerve' | 'hit'>, now: number) =>
  swerve ? glide(clamp01((now - hit) / SWERVE[swerve.kind]), 0.5, 0) : 0

export const shoveSeconds = ({ result, drop = 1 }: CargoShoved) =>
  result === 'filled'
    ? SHOVE.fill
    : result === 'fell'
      ? SHOVE.fall + SHOVE.perLayer * (drop - 1)
      : SHOVE.slide

// 밀리기 시작해 s초가 지난 상자나 화약통이 간 몫 0~1과 내려간 층 수
export const shoveSpot = (event: CargoShoved, s: number) => {
  const { result, drop = 1 } = event
  const all = shoveSeconds(event)
  const slide = result === 'filled' ? SHOVE.fill : SHOVE.slide
  return {
    gone: easeOut(clamp01(s / slide)),
    sunk:
      result === 'filled'
        ? smooth(clamp01((2 * s) / all - 1))
        : result === 'fell'
          ? drop * easeIn(clamp01((s - SHOVE.sink) / (all - SHOVE.sink)))
          : 0,
  }
}
