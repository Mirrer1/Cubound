import {
  AIM,
  BAR,
  BAR_HEIGHT,
  HOOK,
  type HookItem,
  type HookPose,
  KEG_HEIGHT,
  SKULL_SIZE,
  STAND_POSE,
  type Spot3,
  chainLength,
  hookBounds,
  ladderHead,
} from '../view'
import { clamp01, easeIn, easeOut, lerp, smooth } from './curveFrame'
import { type LadderPart, ladderPieces, ladderStrips } from './hookLadderFrame'
import {
  BARB,
  type Drag,
  HALF,
  HOOK_SECONDS,
  type HookShot,
  type HookedEvent,
  LIFT,
  apart,
  asideOf,
  dragCell,
  dragSpots,
  dragsAt,
  halfOf,
  hasNoRoom,
  isAlong,
  spin,
} from './hookTimeFrame'
import { TILE, toScreen } from '@/game/iso'
import { barCells, same } from '@/game/rules'
import type { Direction, HookPull, Point, Stage } from '@/game/types'

type ChainItem = Extract<HookItem, { kind: 'chain' }>

// lit은 어둠에서 빛을 재는 칸 좌표, 사슬은 양 끝 자리
export type HookPart = ({ lit: Point } & Exclude<HookItem, ChainItem>) | ChainItem | LadderPart

export interface HookLayers {
  under: HookPart[]
  over: HookPart[]
}

export interface HookScene {
  at: Point
  x: number // 갈고리 칸 윗면 중심의 화면 자리
  y: number
  now: number
  out: boolean // 갈고리가 받침에서 빠져 있는 동안
  level: number
  drags: Drag[]
  cells: Point[] // 나는 갈고리와 끌려오는 것을 그리는 칸
  layers: Map<string, HookLayers>
  bare: string // 구덩이여도 그 수 내내 그리는 칸, 사슬이 지나는 줄과 막대가 쓸고 가는 칸
  filling: string // 상자가 앉기 전까지 구덩이로 두는 칸
}

// 화면 앞쪽으로 쏘는 두 방향
const isFront = (direction: Direction) => direction === 'right' || direction === 'down'

const FACE_ANGLE: Record<Direction, number> = { right: 0, up: -90, down: 90, left: -180 }

// 그 각도로 한 칸 가는 화면 길이 px
const cellLength = (angle: number) => {
  const rad = (angle * Math.PI) / 180
  const [u, v] = [Math.cos(rad), Math.sin(rad)]
  return Math.hypot((u - v) * TILE.width, (u + v) * TILE.height) / 2
}
const CELL = cellLength(0)

// barb는 끝이 받침 쪽을 보게 누운 각도
const TILT = { fly: 25, stuck: 62, barb: 90 }
// 날던 갈고리가 첫 물건 속에서 돌아눕는 깊이 칸, 두 자세 모두 물건 속에 가려지는 깊이
const FLIP = 0.17
// 밑동 높이 px, 막대와 숯 더미와 사다리는 낮은 몸에 끝이 박히는 높이
const BASE = { fly: 9, low: 2.3 }
// 사슬을 밑동 아래로 내려 단 px
const HANG = 1
// 받침에서 뽑히며 떠오르는 px
const PLUCK = 7
// 쏘는 쪽으로 다 돌 때까지 받침에서 난 칸, 가까운 물건은 그 앞까지 길의 몫
const TURN = { cells: 1.6, share: 0.8 }
// 벽이 칸 가운데에서 갈고리 쪽으로 나온 칸
const WALL = { coal: 0.4, side: 0.5 }

// 꿰뚫는 판에 서는 것만
const TALL: Partial<Record<HookPull['kind'], number>> = {
  box: TILE.layer,
  skull: SKULL_SIZE.height,
  keg: KEG_HEIGHT,
  bar: BAR_HEIGHT,
}

// 사슬이 지나는 줄을 막는 것, 갈고리 칸에서 잰 칸 거리
interface Block {
  near: number
  far: number
  first: number // 가까운 끝과 먼 끝을 그리는 칸까지 칸 수
  last: number
}

const blockOf = ({ at, direction }: HookedEvent, { pull, x, y, fallen }: Drag): Block => {
  const s = apart(at, { x, y })
  const half = halfOf(pull, direction, fallen)
  if (pull.kind === 'bar' && isAlong(pull.from.dir, direction)) {
    const [near, far] = [s - half, s + pull.from.length - 1 + half]
    return { near, far, first: Math.round(near + 0.01), last: Math.round(far - 0.01) }
  }
  const cell = apart(at, dragCell({ x, y }))
  // 사다리 너머로는 벽처럼 그릴 것이 없음
  return {
    near: s - half,
    far: pull.kind === 'ladder' ? Infinity : s + half,
    first: cell,
    last: cell,
  }
}

const lengthOf = (a: Spot3, b: Spot3) => Math.hypot(b[0] - a[0], b[1] - a[1])

// 줄을 따라 간 칸
const aheadOf = ([x, y]: Spot3, direction: Direction) => x * AIM[direction].u + y * AIM[direction].v

const between = (a: Spot3, b: Spot3, f: number): Spot3 => [
  lerp(a[0], b[0], f),
  lerp(a[1], b[1], f),
  lerp(a[2], b[2], f),
]

// 길의 f만큼 간 자리와 그때까지 지난 꺾이는 점
const walkTo = (path: Spot3[], f: number) => {
  const sizes = path.slice(1).map((p, i) => lengthOf(path[i], p))
  let left = f * sizes.reduce((sum, d) => sum + d, 0)
  let i = 0
  while (i < sizes.length - 1 && left > sizes[i]) {
    left -= sizes[i]
    i += 1
  }
  const at = between(path[i], path[i + 1], clamp01(left / sizes[i]))
  return { at, passed: path.slice(1, i + 1) }
}

// 면에 bite만큼 박힌 갈고리 밑동까지 칸 거리
const baseBefore = (face: number, bite: number) =>
  face - (hookBounds(lerp(TILT.fly, TILT.stuck, bite), 1).ahead[1] - HOOK.bite * bite) / CELL

// 사슬이 나오는 받침 구멍
const SOCKET: Spot3 = [HOOK.post.u, HOOK.post.v, HOOK.post.top - HANG]

interface Hook {
  at: Spot3
  pose: HookPose
  barbed: boolean // 꿰뚫고 돌아누운 자세
  bite: number
  lit: Point // 갈고리 칸에서 잰 자리
  chain: Spot3[] // 받침 구멍에서 밑동까지 사슬이 꺾이는 점
}

interface Target {
  last?: Drag // 갈고리가 박힌 맨 끝 물건
  near: number // 물건이나 벽 가운데에서 박히는 면까지 칸
  low: boolean // 낮은 몸에 박히는 것
  through: Spot3[] // 여럿을 꿰뚫을 때 물건마다 앞뒤 면 한가운데
}

// 그 순간의 갈고리
const hookNow = ({ shot, now, sinkAt }: HookView, { last, near, low, through }: Target): Hook => {
  const { event, times } = shot
  const { direction, reach } = event
  const { u, v } = AIM[direction]
  const { rise, stick, free } = HOOK_SECONDS
  const miss = event.end === 'miss'
  const bite = miss
    ? 0
    : smooth(clamp01(now < times.free ? (now - times.hit) / stick : 1 - (now - times.free) / free))
  const lift = last ? Math.max(0, last.lift) - (sinkAt?.(last.x, last.y) ?? 0) : 0
  const face = (last ? apart(event.at, last) : reach) - near
  const [entry, exit] = [through[0], through.at(-1)]
  const s = miss
    ? reach
    : exit
      ? aheadOf(exit, direction) + lerp(BARB.out, BARB.caught, bite)
      : baseBefore(face, bite)
  const z = exit ? exit[2] : Math.max(BASE.low, (low ? BASE.low : BASE.fly) + lift)

  const leaving = now < times.hit
  const since = leaving ? now - times.start : times.home - now
  const whole = leaving ? times.hit - times.start : times.home - times.free
  const wait = leaving ? 0 : rise / 2
  const q = clamp01((since - wait) / (whole - wait))
  const flown = leaving && !miss ? (easeIn(q) + smooth(q)) / 2 : smooth(q)
  const { post } = HOOK
  const aside = last ? asideOf(last, direction) : { x: 0, y: 0 }
  const path: Spot3[] = [
    [post.u, post.v, post.top + PLUCK * smooth(clamp01(since / rise))],
    ...through,
    // 빈손은 받침에서 줄과 나란한 자리, 박힐 때는 면 한가운데
    miss
      ? [u === 0 ? post.u : u * s, v === 0 ? post.v : v * s, z]
      : [u * s + aside.x, v * s + aside.y, z],
  ]
  const { at, passed } = walkTo(path, flown)
  const spun = Math.min(TURN.cells, lengthOf(path[0], path[1]) * TURN.share)
  const turned = easeOut(clamp01(lengthOf(path[0], at) / spun))
  const ahead = Math.max(0, aheadOf(at, direction))
  const barbed = exit !== undefined && ahead > aheadOf(entry, direction) + FLIP
  return {
    at,
    pose: barbed
      ? { angle: FACE_ANGLE[direction] + 180, tilt: TILT.barb, fly: 1 }
      : {
          angle: lerp(HOOK.stand, FACE_ANGLE[direction], turned),
          tilt: lerp(TILT.fly, TILT.stuck, bite) * flown,
          fly: turned,
        },
    barbed,
    bite,
    lit: { x: u * ahead, y: v * ahead },
    chain: [SOCKET, ...[...passed, at].map(([x, y, h]): Spot3 => [x, y, h - HANG])],
  }
}

interface HookView {
  shot: HookShot
  now: number // 수가 시작된 뒤 초
  stage: Stage
  heights: number[][] // 갈고리가 나갈 때 칸 높이
  sinkAt?: (x: number, y: number) => number // 무너지는 칸이 내려앉은 px
}

export interface HookLook {
  on: boolean // 갈고리 쇠판이 깔린 칸
  out: boolean // 갈고리가 받침에서 빠져 있는 동안, 빈 받침과 사슬은 움직이는 그림 몫
  behind: boolean // 오른 칸에 걸친 것보다 먼저 그리는 차례
}

export const NO_HOOK: HookLook = { on: false, out: false, behind: false }

// 갈고리 칸의 그 순간 모습, movers는 이 칸 차례에 그리는 움직이는 것의 자리
export const hookLookOf = (scene: HookScene | null, p: Point, movers: Point[]): HookLook => ({
  on: true,
  out: scene !== null && scene.out && same(scene.at, p),
  behind: movers.some((m) => m.x > p.x + 0.01),
})

// 떠서 오는 물건이 바닥에 닿았을 때 차지하는 모양, 칸 좌표
const footprints = (drag: Drag): Point[][] => {
  const { pull, turn } = drag
  if (pull.kind === 'ladder') return ladderStrips(drag, ladderHead(pull.from), drag.fallen)
  const spots = dragSpots(drag)
  const [tail, head] = [spots[0], spots[spots.length - 1]]
  const [long, wide] =
    pull.kind === 'bar'
      ? [(spots.length - 1) / 2 + BAR.reach, BAR.base.width / 2]
      : [HALF[pull.kind], HALF[pull.kind]]
  const [hx, hy] = pull.kind === 'bar' && AIM[pull.from.dir].u === 0 ? [wide, long] : [long, wide]
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([a, b]) => {
    const p = spin({ x: a * hx, y: b * hy }, turn)
    return { x: (tail.x + head.x) / 2 + p.x, y: (tail.y + head.y) / 2 + p.y }
  })
  return [corners]
}

// 볼록한 모양에서 칸 하나 안에 든 부분
const inCell = (corners: Point[], cell: Point) =>
  (['x', 'y'] as const)
    .flatMap((axis) => [1, -1].map((side) => ({ axis, side })))
    .reduce(
      (list, { axis, side }) =>
        list.flatMap((p, i) => {
          const q = list[(i + 1) % list.length]
          const [a, b] = [p, q].map((c) => 0.5 - (c[axis] - cell[axis]) * side)
          const t = a / (a - b)
          return [
            ...(a >= 0 ? [p] : []),
            ...(a >= 0 !== b >= 0 ? [{ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) }] : []),
          ]
        }),
      corners,
    )

const rowsBetween = (list: number[]) => {
  const first = Math.round(Math.min(...list))
  const last = Math.round(Math.max(...list) - 1e-6)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

// 모양이 걸친 칸
const cellsUnder = (corners: Point[]) => {
  const rows = rowsBetween(corners.map((p) => p.y))
  return rowsBetween(corners.map((p) => p.x)).flatMap((x) => rows.map((y) => ({ x, y })))
}

const keysOf = (cells: Point[]) => cells.map((p) => `${p.x}-${p.y}`).join(' ')

// 사슬이 지나는 줄과 막대가 쓸고 가는 칸
const sweptCells = ({ at, direction, reach, pulls }: HookedEvent) => {
  const { u, v } = AIM[direction]
  const ahead = (p: Point, n: number) => ({ x: p.x + u * n, y: p.y + v * n })
  const line = Array.from({ length: reach }, (_, i) => ahead(at, i + 1))
  const bars = pulls.flatMap((pull) =>
    pull.kind === 'bar'
      ? Array.from({ length: apart(pull.from, pull.to) + 1 }, (_, i) =>
          barCells(pull.from).map((p) => ahead(p, -i)),
        ).flat()
      : [],
  )
  return [...line, ...bars]
}

// 나는 갈고리와 사슬, 끌려오는 물건의 그 순간 모습
export const hookScene = (view: HookView): HookScene => {
  const { shot, now, stage, heights, sinkAt = () => 0 } = view
  const { event, times } = shot
  const { at, direction, reach, end } = event
  const { u, v } = AIM[direction]
  const front = isFront(direction)
  const level = heights[at.y][at.x]
  const drags = dragsAt(shot, now)
  const layers = new Map<string, HookLayers>()
  const put = (cell: Point, layer: keyof HookLayers, part: HookPart) => {
    const key = `${cell.x}-${cell.y}`
    const known = layers.get(key) ?? { under: [], over: [] }
    known[layer].push(part)
    layers.set(key, known)
  }
  const cellAt = (index: number): Point => ({ x: at.x + u * index, y: at.y + v * index })
  // 걸친 칸과 앞 칸 차례로 그리는 칸, 같은 깊이는 나중 칸이 먼저 그려져 막대는 화면 앞쪽 조각부터 넣는 순서
  const cells = drags.flatMap((drag) => {
    const { pull } = drag
    const list = cellsUnder([...footprints(drag).flat(), ...dragSpots(drag).map(dragCell)])
    if (pull.kind !== 'bar') return list
    const axis = AIM[pull.from.dir].u === 0 ? 'y' : 'x'
    return list.sort((a, b) => b[axis] - a[axis])
  })
  const scene = {
    at,
    ...toScreen(at, level),
    now,
    out: now >= times.start && now < times.home,
    level,
    drags,
    cells,
    layers,
    bare: keysOf(sweptCells(event)),
    filling: keysOf(
      drags.flatMap(({ pull, seat }) =>
        pull.kind !== 'bar' && pull.result === 'filled' && now < seat ? [pull.to] : [],
      ),
    ),
  }

  for (const drag of drags) {
    if (drag.pull.kind === 'skull' || drag.lift <= 0) continue
    for (const corners of footprints(drag)) {
      for (const cell of cellsUnder(corners)) {
        const spots = inCell(corners, cell)
        if (heights[cell.y]?.[cell.x] !== level || spots.length < 3) continue
        put(cell, 'under', {
          kind: 'shadow',
          lit: cell,
          sink: sinkAt(cell.x, cell.y),
          spots: spots.map((p) => [p.x - at.x, p.y - at.y]),
          opacity: (0.25 * drag.lift) / LIFT.height,
        })
      }
    }
  }
  for (const { cell, part } of ladderPieces(scene, sinkAt)) put(cell, 'over', part)
  if (!scene.out) return scene
  if (hasNoRoom(event)) {
    const [x, y, z] = SOCKET
    const near = Math.min(now - times.start, times.home - now)
    const up = PLUCK * smooth(clamp01(near / HOOK_SECONDS.hop))
    if (up > 0.01) put(at, 'over', { kind: 'chain', from: SOCKET, to: [x, y, z + up], left: 0 })
    put(at, 'over', { kind: 'hook', lit: at, at: [x, y, z + HANG + up], pose: STAND_POSE })
    cells.push(at)
    return scene
  }

  const target = cellAt(reach)
  const coal = end === 'wall' && stage.fire?.[target.y]?.[target.x] === '#'
  // 갈고리가 빠진 뒤에는 빠질 때 뜬 자리
  const held = dragsAt(shot, Math.min(now, times.free))
  const last = held.at(-1)
  const blocks = held.map((drag) => blockOf(event, drag))
  const near = last ? halfOf(last.pull, direction, last.fallen) : coal ? WALL.coal : WALL.side
  const through = (held.length > 1 ? held : []).flatMap(({ pull, x, y, lift }, i) => {
    const z = lift - sinkAt(x, y) + (TALL[pull.kind] ?? 0) / 2 + HANG
    return [blocks[i].near, blocks[i].far].map((d): Spot3 => [u * d, v * d, z])
  })
  const kind = last?.pull.kind
  const low = coal || kind === 'bar' || kind === 'ladder'
  const hook = hookNow(view, { last, near, low, through })
  const s = hook.at[0] * u + hook.at[1] * v
  const path = hook.chain
  const solids = [
    ...blocks,
    ...(end === 'wall' ? [{ near: reach - near, far: Infinity, first: reach, last: reach }] : []),
  ]
  const most = end === 'wall' ? reach - 1 : reach
  // 앞쪽 방향은 먼 물건이, 뒤쪽 방향은 가까운 물건이 화면 앞
  const place = (own: number, prev?: Block, next?: Block) => {
    const [lo, hi] = [prev?.last ?? 0, Math.min(most, next?.first ?? Infinity)]
    const index = Math.min(hi, Math.max(lo, own))
    const under = front ? index === next?.first : index === lo
    return { cell: cellAt(index), layer: under ? ('under' as const) : ('over' as const) }
  }
  const around = (d: number) => ({
    prev: solids.findLast((b) => b.far <= d),
    next: solids.find((b) => b.near >= d),
  })

  // 끝이 박힌 면이 보이는 쪽, 앞면에 박히면 뒤쪽 방향이고 뒷면에 걸리면 앞쪽 방향, 사다리는 박힐 면이 없는 예외
  if (hook.bite > 0 && front === hook.barbed && kind !== 'ladder') {
    const struck = solids[solids.length - 1]
    const plane = hook.barbed ? struck.far : struck.near
    const face = (plane - s) * (hook.barbed ? -CELL : CELL)
    const spot =
      end === 'wall'
        ? place(Math.round(s + hookBounds(hook.pose.tilt, 1).ahead[0] / CELL + 1e-6))
        : { cell: cellAt(hook.barbed ? struck.last : struck.first), layer: 'over' as const }
    put(spot.cell, spot.layer, {
      kind: 'mark',
      lit: { x: at.x + u * plane, y: at.y + v * plane },
      at: hook.at,
      pose: { ...hook.pose, span: [-Infinity, face] },
    })
  }

  // 사슬이 지난 앞뒤 면 중 화면에 보이는 쪽
  path.slice(1, -1).forEach((spot, i) => {
    if ((i % 2 === 1) !== front) return
    const block = blocks[Math.floor(i / 2)]
    const cell = cellAt(front ? block.last : block.first)
    put(cell, 'over', { kind: 'hole', lit: cell, at: spot, angle: FACE_ANGLE[direction] })
  })

  let left = path.slice(1).reduce((sum, p, i) => sum + chainLength(path[i], p), 0)
  path.slice(1).forEach((to, i) => {
    const from = path[i]
    const size = chainLength(from, to)
    const [d0, d1] = [from, to].map((p) => p[0] * u + p[1] * v)
    const stops = [
      ...Array.from({ length: Math.max(0, Math.ceil(d1 - 0.5)) }, (_, k) => k + 0.5),
      ...solids.flatMap((b) => [b.near, b.far]),
    ]
      .map((d) => (d - d0) / (d1 - d0))
      .filter((f) => f > 1e-6 && f < 1 - 1e-6)
    const ends = [0, ...stops.sort((a, b) => a - b), 1]
    ends.slice(1).forEach((f1, k) => {
      const f0 = ends[k]
      const d = lerp(d0, d1, (f0 + f1) / 2)
      if ((f1 - f0) * size < 0.01 || solids.some((b) => d > b.near && d < b.far)) return
      const own = d < 0.5 ? 0 : Math.round(d)
      const { prev, next } = around(d)
      const layer: keyof HookLayers = front ? 'over' : 'under'
      const spot = own === 0 ? { cell: at, layer } : place(own, prev, next)
      put(spot.cell, spot.layer, {
        kind: 'chain',
        from: between(from, to, f0),
        to: between(from, to, f1),
        left: left - size * f1,
      })
    })
    left -= size
  })

  const lit = { x: at.x + hook.lit.x, y: at.y + hook.lit.y }
  // 줄 쪽으로 도는 동안은 줄 방향으로 짧은 앞뒤 범위, 돌아누우면 반대쪽
  const facing = Math.cos(((hook.pose.angle - FACE_ANGLE[direction]) * Math.PI) / 180)
  const unit = cellLength(hook.pose.angle) / (hook.barbed ? -1 : Math.max(0.01, facing))
  const ends = hookBounds(hook.pose.tilt, 1).ahead.map((px) => s + px / unit)
  const [rear, tip] = [Math.min(...ends), Math.max(...ends)]
  const edges = [rear, ...solids.flatMap((b) => [b.near, b.far]), tip]
  for (let i = 0; i < edges.length; i += 2) {
    const [from, to] = [Math.max(rear, edges[i]), Math.min(tip, edges[i + 1])]
    if (to - from < 1e-6) continue
    const spot = place(
      front ? Math.max(1, Math.round(to - 1e-6)) : Math.round(from + 1e-6),
      solids[i / 2 - 1],
      solids[i / 2],
    )
    const span = [from, to].map((d) => (d - s) * unit)
    cells.unshift(spot.cell)
    put(spot.cell, spot.layer, {
      kind: 'hook',
      lit,
      at: hook.at,
      pose:
        from > rear || to < tip
          ? { ...hook.pose, span: [Math.min(...span), Math.max(...span)] }
          : hook.pose,
    })
  }
  return scene
}
