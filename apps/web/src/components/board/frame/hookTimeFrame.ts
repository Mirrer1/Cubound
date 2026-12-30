import { AIM, BAR, CUBE, HOOK, KEG_SHAPE, SKULL_SIZE, ladderGrip, ladderHead } from '../view'
import { clamp01, easeIn, lerp, smooth } from './curveFrame'
import { TILE } from '@/game/iso'
import { barCells, same } from '@/game/rules'
import type { Direction, GameEvent, GameState, HookPull, Point } from '@/game/types'

export type HookedEvent = Extract<GameEvent, { type: 'hooked' }>

// 갈고리가 나갔다 돌아오는 초, 수 길이를 바꿀 때 고치는 유일한 묶음
export const HOOK_SECONDS = {
  rise: 0.06, // 받침에서 뽑혀 오르는 동안과 꽂히는 동안
  fly: 0.11, // 받침에서 면까지, 칸마다 flyCell
  flyCell: 0.055,
  stick: 0.06,
  hold: 0.1, // 벽이나 빈손에서 멈춘 동안
  drag: 0.21, // 끌림과 빈손 돌아옴, 칸마다 dragCell
  dragCell: 0.09,
  settle: 0.09,
  fill: 0.17,
  fall: 0.128, // 낮은 칸으로 떨어짐, 한 층 넘으면 층마다 fallLayer
  fallLayer: 0.05,
  free: 0.07, // 면에서 빠짐, 받침으로 돌아가는 처음 구간
  back: 0.18, // 바로 앞 칸에서 받침까지, 더 먼 칸마다 backCell
  backCell: 0.055,
  pierce: 0.28, // 여럿을 꿰뚫고 돌아올 때의 back과 backCell
  pierceCell: 0.12,
  hop: 0.12, // 제자리에서 들썩일 때 오르는 동안과 내리는 동안
}

export interface HookShot {
  event: HookedEvent
  times: HookTimes
}

export interface HookTimes {
  start: number // 받침에서 빠지는 때
  hit: number // 면에 닿거나 빈손으로 멈춘 때
  drag: number // 끌리기 시작하는 때
  down: number // 다 끌려온 때
  lands: number[] // 물건마다 내려앉기 시작하는 때
  seats: number[] // 물건마다 다 앉은 때
  seated: number // 모두 앉은 때
  free: number // 면에서 빠져 돌아가기 시작하는 때
  home: number // 받침에 꽂힌 때
  end: number // 받침에 꽂히고 모두 앉은 때
}

// 끌리는 동안 뜬 높이 px와 다 떠오르는 초
export const LIFT = { height: 8, rise: 0.14 }

// 끝이 꽂혀 끌려오는 막대의 반대쪽 끝이 가장 늦게 출발하는 몫, 멀리 끌려올수록 이른 출발
const TRAIL = 0.4

// 벽에서 떨어진 사다리가 눕는 초, 한 칸 끌리는 시간
const TOPPLE = HOOK_SECONDS.drag + HOOK_SECONDS.dragCell

// 여럿을 꿰뚫고 맨 끝 물건 뒷면에 되돌아 걸린 갈고리, 밑동이 그 면에서 나간 칸
export const BARB = { out: 0.09, caught: -0.04 }

// 꿰인 물건에서 다 빠진 갈고리 밑동이 그 면에서 떨어진 칸, 첫 물건은 다시 선 갈고리
const CLEAR = { first: 0.3, rest: 0.4 }

export const HALF = { box: CUBE / 2, skull: SKULL_SIZE.head / 2, keg: KEG_SHAPE.body / 2 }

export const isAlong = (a: Direction, b: Direction) => (AIM[a].u === 0) === (AIM[b].u === 0)

// 사슬이 걸린 칸 가운데에서 갈고리 쪽 면까지 칸 거리, 사다리는 가까운 가로대나 옆대까지
export const halfOf = (pull: HookPull, direction: Direction, fallen = 1) => {
  if (pull.kind === 'ladder') return ladderGrip(ladderHead(pull.from), direction, fallen).near
  if (pull.kind !== 'bar') return HALF[pull.kind]
  return isAlong(pull.from.dir, direction) ? BAR.reach - BAR.body.inset / 2 : BAR.body.width / 2
}

// 옆벽에 기댄 사다리가 선 쪽으로 갈고리가 줄에서 비킨 칸
export const asideOf = ({ pull, fallen }: Drag, direction: Direction): Point =>
  pull.kind === 'ladder'
    ? ladderGrip(ladderHead(pull.from), direction, fallen).aside
    : { x: 0, y: 0 }

export const apart = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

// 사슬이 걸린 칸
const caughtAt = (pull: HookPull): Point => (pull.kind === 'bar' ? pull.cell : pull.from)

export const isDragged = (pull: HookPull) => apart(pull.from, pull.to) > 0

// 앉으며 낮은 데로 내려가는 층 수, 메우는 상자는 한 층
const sinkOf = (pull: HookPull) =>
  pull.kind === 'bar'
    ? pull.from.level - pull.to.level
    : pull.result === 'filled'
      ? 1
      : (pull.drop ?? 0)

const landSeconds = (pull: HookPull) => {
  const layers = sinkOf(pull)
  if (pull.kind !== 'bar' && pull.result === 'filled') return HOOK_SECONDS.fill
  return layers > 0
    ? HOOK_SECONDS.fall + HOOK_SECONDS.fallLayer * (layers - 1)
    : HOOK_SECONDS.settle
}

// 앉으며 갈고리를 두고 내려가는 물건
const sinks = (pull: HookPull) =>
  sinkOf(pull) > 0 || (pull.kind === 'bar' && (pull.bridge === true || pull.tip === true))

// 바로 앞이 벽이나 못 끄는 물건이거나 빈손으로 갈 땅이 없어 제자리에서 들썩이는 갈고리
export const hasNoRoom = ({ at, end, reach, pulls }: HookedEvent) =>
  end === 'caught'
    ? apart(at, caughtAt(pulls[0])) === 1 && !pulls.some(isDragged)
    : reach === (end === 'wall' ? 1 : 0)

// 끌려온 물건의 사슬이 걸린 칸까지 칸 수
const seatOf = ({ at }: HookedEvent, pull: HookPull) =>
  apart(at, caughtAt(pull)) - apart(pull.from, pull.to)

// 꿰뚫은 갈고리가 빠져나오며 물건마다 내려앉기 시작하는 때
const landsOf = (event: HookedEvent, free: number, home: number) => {
  const { direction, pulls } = event
  const { u, v } = AIM[direction]
  const { post } = HOOK
  const nears = pulls.map((pull) => seatOf(event, pull) - halfOf(pull, direction))
  const last = pulls[pulls.length - 1]
  const long = last.kind === 'bar' && isAlong(last.from.dir, direction) ? last.from.length - 1 : 0
  const end = seatOf(event, last) + long + halfOf(last, direction) + BARB.out
  const from = post.u * u + post.v * v
  const slant = Math.hypot(nears[0] - from, post.u * v + post.v * u)
  // 받침에서 줄 위 d칸까지 가는 길, 첫 물건 앞면까지는 비스듬한 길
  const wayTo = (d: number) =>
    d < nears[0] ? (slant * (d - from)) / (nears[0] - from) : slant + d - nears[0]
  return nears.map((near, i) => {
    const f = clamp01(wayTo(near - (i === 0 ? CLEAR.first : CLEAR.rest)) / wayTo(end))
    // 돌아오는 smooth 곡선의 역함수
    const q = 0.5 - Math.sin(Math.asin(1 - 2 * f) / 3)
    return lerp(home - HOOK_SECONDS.rise / 2, free, q)
  })
}

// start는 큐브가 갈고리 칸에 다 올라서고 같은 수에 민 것도 멈춘 때
export const hookTimes = (event: HookedEvent, start: number): HookTimes => {
  const { pulls, reach, end } = event
  const { fly, flyCell, stick, hold, drag, dragCell, back, backCell, pierce, pierceCell, hop } =
    HOOK_SECONDS
  if (hasNoRoom(event)) {
    const top = start + hop
    return {
      start,
      hit: top,
      drag: top,
      down: top,
      lands: pulls.map(() => top),
      seats: pulls.map(() => top),
      seated: top,
      free: top,
      home: top + hop,
      end: top + hop,
    }
  }
  const miss = end === 'miss'
  const last = pulls.at(-1)
  const far = Math.max(0, ...pulls.map((pull) => apart(pull.from, pull.to)))
  // 물건 앞면보다 멀리 칸 가운데까지 가는 빈손의 한 칸 몫
  const hit = start + fly + flyCell * (miss ? reach + 1 : reach)
  const pulling = hit + (miss ? 0 : stick)
  const down = pulling + (far > 0 ? drag + dragCell * far : 0)
  // 내려가는 물건과 꿰인 물건은 앉기 전에 빼는 갈고리
  const early = pulls.length > 1 || (last && sinks(last))
  const freeing = far === 0 ? pulling + hold : last && !early ? down + landSeconds(last) : down
  const [first, cell] = pulls.length > 1 ? [pierce, pierceCell] : [back, backCell]
  // 끌고 온 것이 없으면 물건을 끌고 올 때와 같은 빠르기
  const home =
    freeing +
    (last && far > 0
      ? first + cell * (seatOf(event, last) - 1)
      : drag + dragCell * (miss ? reach : reach - 1))
  const lands = pulls.length > 1 ? landsOf(event, freeing, home) : pulls.map(() => down)
  const seats = pulls.map((pull, i) => (isDragged(pull) ? lands[i] + landSeconds(pull) : pulling))
  const seated = Math.max(pulling, ...seats)
  return {
    start,
    hit,
    drag: pulling,
    down,
    lands,
    seats,
    seated,
    free: freeing,
    home,
    end: Math.max(home, seated),
  }
}

const cellsOfPull = (pull: HookPull, side: 'from' | 'to') =>
  pull.kind === 'bar' ? barCells(pull[side]) : [pull[side]]

// 끌린 것이 그 칸을 떠나는 때와 앉는 때, 닿지 않으면 null
export const hookTouch = ({ event, times }: HookShot, p: Point) => {
  let arrive: number | null = null
  let leave: number | null = null
  event.pulls.forEach((pull, i) => {
    const [was, is] = (['from', 'to'] as const).map((side) =>
      cellsOfPull(pull, side).some((c) => same(c, p)),
    )
    if (was && !is) leave = times.drag
    if (is && !was) arrive = times.seats[i]
  })
  return { arrive, leave }
}

export interface Drag {
  pull: HookPull
  x: number // 지금 칸 좌표, 막대는 사슬이 걸린 칸 자리
  y: number
  lift: number // 갈고리 칸 바닥에서 뜬 px, 낮은 데로 내려가면 음수
  turn: number // 꽂힌 칸을 축으로 막대가 돈 라디안
  fallen: number // 벽에 기댄 사다리가 누운 몫 0~1, 그 밖은 1
  land: number
  seat: number
  until: number // 멈춘 그림으로 바뀌는 때, 갈고리가 꽂힌 때나 낮은 데 앉은 때
}

// 늦게 나서 같은 때 앉는 반대쪽 끝이 뒤처진 만큼 돈 라디안, 가운데가 꽂히거나 길게 누운 막대는 0
const trailOf = (pull: HookPull, direction: Direction, p: number) => {
  if (pull.kind !== 'bar') return 0
  const cells = barCells(pull.from)
  const [tail, head] = [cells[0], cells[cells.length - 1]]
  const [a, b] = [apart(tail, pull.cell), apart(head, pull.cell)]
  if (a === b) return 0
  const [end, long] = a > b ? [tail, a] : [head, b]
  const { u, v } = AIM[direction]
  const side = ((end.x - pull.cell.x) * v - (end.y - pull.cell.y) * u) / long
  const far = apart(pull.from, pull.to)
  const late = TRAIL * Math.min(1, long / far)
  const behind = far * (smooth(p) - smooth(clamp01((p - late) / (1 - late))))
  return side * Math.asin(behind / long)
}

export const dragsAt = ({ event, times }: HookShot, now: number): Drag[] => {
  const p = times.down > times.drag ? clamp01((now - times.drag) / (times.down - times.drag)) : 0
  const gone = smooth(p)
  const up = smooth(clamp01((now - times.drag) / LIFT.rise))
  return event.pulls.map((pull, i) => {
    const from = caughtAt(pull)
    const [land, seat] = [times.lands[i], times.seats[i]]
    const landed = now <= land ? 0 : easeIn(clamp01((now - land) / (seat - land)))
    const leaned = pull.kind === 'ladder' && 'direction' in pull.from
    const toppled = isDragged(pull) ? smooth(clamp01((now - times.drag) / TOPPLE)) : 0
    return {
      pull,
      x: lerp(from.x, from.x + pull.to.x - pull.from.x, gone),
      y: lerp(from.y, from.y + pull.to.y - pull.from.y, gone),
      lift: isDragged(pull) ? lerp(LIFT.height * up, -sinkOf(pull) * TILE.layer, landed) : 0,
      turn: isDragged(pull) ? trailOf(pull, event.direction, p) : 0,
      fallen: leaned ? toppled : 1,
      land,
      seat,
      until: pull.kind !== 'bar' && pull.result !== 'slid' ? seat : times.end,
    }
  })
}

export const spin = ({ x, y }: Point, angle: number): Point => ({
  x: x * Math.cos(angle) - y * Math.sin(angle),
  y: x * Math.sin(angle) + y * Math.cos(angle),
})

// 지금 차지한 칸마다 가운데 자리
export const dragSpots = ({ pull, x, y, turn }: Drag): Point[] => {
  const from = caughtAt(pull)
  return cellsOfPull(pull, 'from').map((c) => {
    const p = spin({ x: c.x - from.x, y: c.y - from.y }, turn)
    return { x: x + p.x, y: y + p.y }
  })
}

// 다 앉기 전까지 앞 칸 가림을 떠나기 전 자리로 재는 목록과 아직 비어 보이는 도착 칸
export const dragFade = (shot: HookShot | null, now: number, before: GameState) => {
  const pulls = shot && now < shot.times.seated ? shot.event.pulls.filter(isDragged) : []
  const kinds = pulls.map((pull) => pull.kind)
  return {
    lists: {
      ...(kinds.includes('box') && { boxes: before.boxes }),
      ...(kinds.includes('keg') && { kegs: before.kegs }),
      ...(kinds.includes('skull') && { skulls: before.skulls }),
      ...(kinds.includes('bar') && { bars: before.bars }),
    },
    to: pulls.flatMap((pull) => (pull.kind === 'bar' ? [] : [pull.to])),
  }
}

// 걸친 두 칸 중 화면 앞 칸
export const dragCell = ({ x, y }: Point): Point => ({
  x: Math.ceil(x - 1e-6) + 0,
  y: Math.ceil(y - 1e-6) + 0,
})

// 통로로 보내는 끌려오는 상자나 화약통, 멈춘 그림으로 바뀌면 제외
export const pulledFrames = (
  { drags, level, now }: { drags: Drag[]; level: number; now: number },
  kind: 'box' | 'keg',
) =>
  drags.flatMap(({ pull, x, y, lift, until }) =>
    pull.kind === kind && now < until
      ? [
          {
            x,
            y,
            level: level + Math.min(0, lift) / TILE.layer,
            lift: Math.max(0, lift),
            from: pull.from,
            to: pull.to,
            cell: dragCell({ x, y }),
          },
        ]
      : [],
  )
