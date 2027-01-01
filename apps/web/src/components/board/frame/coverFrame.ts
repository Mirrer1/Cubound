import {
  BAR,
  CUBE,
  SKULL_SIZE,
  TRAM,
  VEIL_STEPS,
  type VeilBlock,
  coverPath,
  pileLumps,
  screen,
  veilMiddle,
  veilPoint,
} from '../view'
import { clamp01, lerp } from './curveFrame'
import type { HookPart, HookScene } from './hookFrame'
import type { LadderPart } from './hookLadderFrame'
import { dragCell } from './hookTimeFrame'
import { type NightScene } from './nightFrame'
import { TILE, toScreen } from '@/game/iso'
import { same, standHeight, step } from '@/game/rules'
import type { GameEvent, GameState, Point } from '@/game/types'

export interface NightCell {
  veil: string // 윗면 빛 지도 8x8 또는 하나를 쉼표로 이음
  sides: string // 옆면 빛 지도, 윗면과 같으면 빈 글자
  cover: string // 물건 모양 덮개 블록마다 x y 폭 높이, 쉼표로 이음
  depth: number // 칸 옆면 높이 px
  openLeft: boolean // 왼쪽 앞 칸이 낮거나 없음
  openRight: boolean // 오른쪽 앞 칸이 낮거나 없음
  openBackLeft: boolean // 왼쪽 뒤 칸이 없거나 구덩이
  openBackRight: boolean // 오른쪽 뒤 칸이 없거나 구덩이
  hole: string // 지나가는 상자 모양 경로, 바닥 막에서 잘라 냄
  fall: number // 옆면 빛 중 위에서 오는 몫 0~1
  rise: number // 칸 윗면에서 아래 빛까지 층 수
}

const BLOCK: VeilBlock = { x: 0, y: 0, width: TILE.width * CUBE, height: TILE.layer }

// 남은 숯 벽 더미는 덩이마다, 상자와 화약통은 블록 하나, 밀려 가는 상자와 큐브는 그림이 덮개를 데려감
const coverOf = (
  game: GameState,
  p: Point,
  moving: Point | null,
  dropping = false,
): VeilBlock[] => {
  const pile = (game.stage.fire?.[p.y]?.[p.x] ?? '.') === '#'
  if (pile && !game.ashes.some((q) => same(q, p)))
    return pileLumps((p.x + p.y) % 2 === 1).map((l) => ({
      x: ((l.u - l.v) * TILE.width) / 2,
      y: ((l.u + l.v) * TILE.height) / 2 - l.z,
      width: TILE.width * l.scale,
      height: l.height,
    }))
  // 다시 시작해 내려앉는 상자는 덮개 없이 제 색으로 나타남, 판이 같이 밝아지는 중
  const box = !dropping && game.boxes.some((q) => same(q, p)) && !(moving && same(moving, p))
  // 밀려 가는 화약통은 그림을 따라가는 덮개, 도착 칸에 미리 덮개를 깔면 검은 네모가 먼저 보임
  const block = box || game.kegs.some((q) => same(q, p) && !(moving && same(moving, p)))
  return block ? [BLOCK] : []
}

// 저장한 빛 지도의 쉼표 글자, 같은 값은 프레임마다 다시 잇지 않음
const joins = new WeakMap<number[], string>()
const joined = (values: number[]) => {
  const hit = joins.get(values)
  if (hit !== undefined) return hit
  const text = values.join(',')
  joins.set(values, text)
  return text
}

// 두 빛 지도를 t만큼 섞음, 고른 값끼리는 하나로
export const mixVeil = (a: number[], b: number[], t: number) => {
  const q = (v: number) => Math.round(v * 50) / 50
  if (a.length === 1 && b.length === 1) return [q(a[0] + (b[0] - a[0]) * t)]
  const grid = (list: number[]) =>
    list.length === 1 ? Array<number>(VEIL_STEPS * VEIL_STEPS).fill(list[0]) : list
  const [ga, gb] = [grid(a), grid(b)]
  const out = ga.map((v, i) => q(v + (gb[i] - v) * t))
  return out.every((v) => v === out[0]) ? [out[0]] : out
}

// 오르내리는 중인 칸은 위아래 두 층 빛 지도를 간 몫만큼 섞음
// 정수 높이로만 재면 깎여 내려앉는 벽이 빛보다 높은 칸으로 까맣다가 다 내려온 순간 툭 밝아졌음(21-4 39수)
const veilBetween = (night: NightScene, p: Point, h: number) => {
  const lo = Math.floor(h)
  const frac = h - lo
  if (frac < 0.001) return night.veilOf(p, lo)
  const [low, high] = [night.veilOf(p, lo), night.veilOf(p, lo + 1)]
  const top = mixVeil(low.top, high.top, frac)
  const same = low.sides === low.top && high.sides === high.top
  return {
    top,
    sides: same ? top : mixVeil(low.sides, high.sides, frac),
    fall: (low.fall ?? 0) + ((high.fall ?? 0) - (low.fall ?? 0)) * frac,
    rise: (low.rise ?? 0) + ((high.rise ?? 0) - (low.rise ?? 0)) * frac,
  }
}

export const nightCellOf = (
  night: NightScene,
  game: GameState,
  p: Point,
  h: number,
  moving: MovingCover[],
  dropping = false,
): NightCell => {
  const { top, sides, fall, rise } = veilBetween(night, p, h)
  const veil = joined(top)
  return {
    veil,
    sides: sides === top || joined(sides) === veil ? '' : joined(sides),
    cover: coverOf(game, p, moving.find((m) => same(m.to, p))?.to ?? null, dropping)
      .map((b) => [b.x, b.y, b.width, b.height].join(' '))
      .join(','),
    depth: h * TILE.layer + TILE.lip,
    openLeft: (game.heights[p.y + 1]?.[p.x] ?? -1) < h,
    openRight: (game.heights[p.y]?.[p.x + 1] ?? -1) < h,
    openBackLeft: (game.heights[p.y]?.[p.x - 1] ?? -1) < 0,
    openBackRight: (game.heights[p.y - 1]?.[p.x] ?? -1) < 0,
    hole: moving.find((m) => m.cells.some((q) => same(q, p)))?.d ?? '',
    fall: fall ?? 0,
    rise: rise ?? 0,
  }
}

export interface MovingCover {
  to: Point
  cells: Point[] // 상자가 지나며 바닥 막에서 상자 모양을 잘라 낼 칸
  d: string
  opacity: number
}

// 움직이는 발판, 상자처럼 한 색으로 칠하고 지나는 칸 바닥 막에서 발판 모양을 잘라 냄
// 칸마다 그리는 막은 칸 밖으로 미끄러진 발판 부분을 못 덮어 하얗게 샘, opacity는 칠할 어둠 값
// 세기는 출발 칸 가운데 값에서 도착 칸 가운데 값으로 간 만큼
export const tramCover = (
  night: NightScene,
  frame: {
    x: number
    y: number
    depth: number
    level: number
    from: Point
    to: Point
    cell: Point
  },
): MovingCover => {
  const at = (p: Point) => {
    const s = toScreen(p, 0)
    return { x: s.x, y: s.y - frame.level * TILE.layer }
  }
  const [a, b] = [at(frame.from), at(frame.to)]
  const span = Math.hypot(b.x - a.x, b.y - a.y)
  const gone = span === 0 ? 1 : clamp01(Math.hypot(frame.x - a.x, frame.y - a.y) / span)
  // 발판이 지금 있는 자리의 빛, 출발 칸과 도착 칸 값 사이로 이으면 큐브 빛이 도착한 뒤에야 한꺼번에 밝아짐
  const at_ = {
    x: frame.from.x + (frame.to.x - frame.from.x) * gone,
    y: frame.from.y + (frame.to.y - frame.from.y) * gone,
  }
  return {
    to: frame.cell,
    cells: [frame.from, frame.to, frame.cell],
    d: tramOutline(frame.x, frame.y, frame.depth),
    opacity: veilMiddle(night.veilOf(at_, frame.level).top),
  }
}

// 발판(판과 밑 몸통)을 감싸는 겹침 없는 한 둘레, 막을 evenodd로 잘라 두 블록을 따로 넣으면 겹친 곳이 다시 덮임
// 둘레를 반 점 안으로 들여 막이 발판 테두리를 살짝 덮게, 딱 맞추면 테두리로 밑 레일이 가늘게 비침
const tramOutline = (x: number, y: number, depth: number) => {
  const e = 0.5
  const hd = (TILE.width * TRAM.deck) / 2 - e
  const qd = hd / 2
  const hs = (TILE.width * TRAM.skirt) / 2 - e
  const qs = hs / 2
  const top = y + e
  const deckBottom = y + TRAM.thickness
  // 판 밑면 V자 위에서 몸통 옆면이 만나는 높이
  const meet = deckBottom + qd * (1 - hs / hd)
  const bottom = y + depth - e
  const points = [
    [x, top - qd],
    [x + hd, top],
    [x + hd, deckBottom],
    [x + hs, meet],
    [x + hs, bottom],
    [x, bottom + qs],
    [x - hs, bottom],
    [x - hs, meet],
    [x - hd, deckBottom],
    [x - hd, top],
  ]
  return `M${points.map(([px, py]) => `${px},${py}`).join(' ')}Z`
}

// 밀려 가는 상자를 따라가는 덮개, 세기는 상자가 지금 걸친 자리의 빛 지도 가운데 값
export const movingBoxCover = (
  night: NightScene,
  frame: { x: number; y: number; to: Point; cell: Point },
  box: { x: number; y: number; level: number },
  events: GameEvent[],
): MovingCover => ({
  to: frame.to,
  cells: [frame.cell, ...events.flatMap((e) => (e.type === 'pushed' ? [e.from, e.to] : []))],
  d: coverPath(frame.x, frame.y + TILE.layer, [BLOCK]),
  opacity: pushedBoxVeil(night, box, events),
})

// 밀려 가는 화약통을 따라가는 덮개, 세기는 출발 칸의 처음 빛에서 도착 칸의 끝 빛으로 간 몫만큼
// 지금 자리 칸 빛을 쓰면 1/8칸씩 끊기는 큐브 빛 따라 밝기가 오락가락해 깜빡였음(21-4 46수)
export const movingKegCover = (
  night: NightScene,
  frame: { x: number; y: number; to: Point; from: Point; cell: Point; grid: Point; level: number },
): MovingCover => {
  const h = Math.round(frame.level)
  const span = Math.hypot(frame.to.x - frame.from.x, frame.to.y - frame.from.y)
  const gone =
    span === 0
      ? 1
      : clamp01(Math.hypot(frame.grid.x - frame.from.x, frame.grid.y - frame.from.y) / span)
  const start = veilMiddle(night.settledVeilOf(0)(frame.from, h).top)
  const end = veilMiddle(night.settledVeilOf(1)(frame.to, h).top)
  return {
    to: frame.to,
    cells: [frame.from, frame.to, frame.cell],
    d: coverPath(frame.x, frame.y, [BLOCK]),
    opacity: start + (end - start) * gone,
  }
}

const SKULL_BLOCK: VeilBlock = {
  x: 0,
  y: 0,
  width: TILE.width * SKULL_SIZE.head,
  height: SKULL_SIZE.height,
}

type VeilOf = (p: Point, h: number) => { top: number[] }

// 두 칸에 걸친 자리의 빛, 칸 가운데 값끼리 거리만큼 섞은 값
export const litBetween = (veilOf: VeilOf, { x, y }: Point, level: number) => {
  const back = { x: Math.floor(x + 1e-6), y: Math.floor(y + 1e-6) }
  const [a, b] = [back, dragCell({ x, y })].map((p) => veilMiddle(veilOf(p, level).top))
  return a === b ? a : lerp(a, b, clamp01(x - back.x + (y - back.y)))
}

// 빛 지도 눈금 사이까지 섞은 그 자리의 어둠 값, 칸 경계에서도 이어진 값
export const litAt = (veilOf: VeilOf, { x, y }: Point, level: number) => {
  const [gx, gy] = [x, y].map((n) => (n + 0.5) * VEIL_STEPS - 0.5)
  const [i, j] = [Math.floor(gx), Math.floor(gy)]
  const value = (a: number, b: number) => {
    const [px, py] = [a, b].map((n) => (n + 0.5) / VEIL_STEPS - 0.5)
    const cell = { x: Math.round(px), y: Math.round(py) }
    return veilPoint(veilOf(cell, level).top, px - cell.x, py - cell.y)
  }
  const row = (b: number) => lerp(value(i, b), value(i + 1, b), gx - i)
  return lerp(row(j), row(j + 1), gy - j)
}

export interface HookFade {
  from: [number, number] // 사슬 조각 양 끝의 화면 자리, 갈고리 칸 윗면 중심에서 잰 px
  to: [number, number]
  dims: number[] // 그 사이를 고르게 나눈 자리마다 어둠 값
}

const FADE_STEPS = 4

// 나는 갈고리와 사슬의 어둠 값, 빛이 바뀌는 사슬 조각은 양 끝까지 이어 칠할 값
export const hookLit = (
  veilOf: VeilOf,
  { at, level }: Pick<HookScene, 'at' | 'level'>,
  part: Exclude<HookPart, LadderPart>,
): number | HookFade => {
  if (part.kind !== 'chain') return litAt(veilOf, part.lit, level)
  const { from, to } = part
  const dims = Array.from({ length: FADE_STEPS + 1 }, (_, i) => {
    const [u, v] = [0, 1].map((axis) => lerp(from[axis], to[axis], i / FADE_STEPS))
    return litAt(veilOf, { x: at.x + u, y: at.y + v }, level)
  })
  return dims.every((dim) => dim === dims[0])
    ? dims[0]
    : { from: screen(from), to: screen(to), dims }
}

// 걸친 두 칸과 두 층 사이의 어둠 값
const litNear = ({ veilOf }: Pick<NightScene, 'veilOf'>, at: Point, level: number) => {
  const low = Math.floor(level + 1e-6)
  const [below, above] = [low, low + 1].map((h) => litBetween(veilOf, at, h))
  return lerp(below, above, clamp01(level - low))
}

// 갈고리에 걸린 사다리의 어둠 값, 기댄 만큼은 기댄 칸 빛과 견준 밝은 쪽
export const ladderLit = (
  night: Pick<NightScene, 'veilOf'>,
  { lit, level, direction, fallen }: LadderPart,
) => {
  const own = litNear(night, lit, level)
  if (fallen >= 1) return own
  const wall = litBetween(night.veilOf, step(lit, direction), level + 1)
  return lerp(Math.min(own, wall), own, fallen)
}

// 갈고리에 끌려오는 것의 어둠 값, 지금 걸친 두 칸의 빛이라 앉은 뒤 멈춘 그림과 같은 값
// 갈고리 판은 모든 바닥이 제 색을 직접 어둡게 해 잘라 낼 막 제외
export const draggedCover = (
  night: NightScene,
  to: Point,
  { level, ...at }: Point & { level: number },
): MovingCover => ({ to, cells: [], d: '', opacity: litNear(night, at, level) })

// 걸어가거나 밀려 가는 해골을 따라가는 덮개, 세기는 출발 칸 값에서 도착 칸 값으로 간 몫만큼
// 걷기는 상자처럼 출발 칸 수 처음 빛과 도착 칸 수 끝 빛 사이, 밀리기는 화약통처럼 큐브 빛만 출발 칸과 도착 칸에 둔 빛 사이
export const movingSkullCover = (
  night: NightScene,
  frame: {
    x: number
    y: number
    from: Point
    to: Point
    cell: Point
    grid: Point
    fromLevel: number
    toLevel: number
    pushed: boolean
  },
  late = false, // 갈고리를 기다려 늦게 걷는 해골, 출발 칸 지금 빛에서 시작
): MovingCover => {
  const span = Math.hypot(frame.to.x - frame.from.x, frame.to.y - frame.from.y)
  const gone =
    span === 0
      ? 1
      : clamp01(Math.hypot(frame.grid.x - frame.from.x, frame.grid.y - frame.from.y) / span)
  const [startOf, endOf] = frame.pushed
    ? [night.settledVeilOf(0), night.settledVeilOf(1)]
    : [late ? night.veilOf : night.edgeVeilOf(0), night.edgeVeilOf(1)]
  const start = veilMiddle(startOf(frame.from, frame.fromLevel).top)
  const end = veilMiddle(endOf(frame.to, frame.toLevel).top)
  return {
    to: frame.to,
    cells: [frame.from, frame.to, frame.cell],
    d: coverPath(frame.x, frame.y, [SKULL_BLOCK]),
    opacity: start + (end - start) * gone,
  }
}

// 구르는 큐브를 따라가는 덮개, 세기는 출발 칸의 처음 빛에서 도착 칸의 끝 빛으로 이어 바꿈
export const cubeCover = (
  night: NightScene,
  scene: {
    cube: { x: number; y: number; level: number; lift: number }
    cubeCell: Point
    cubeFaces: { points: string }[]
    cubeSink: number
  },
): MovingCover => {
  const { cube } = scene
  const { prev, game } = night.leg
  const dy = scene.cubeSink - cube.lift
  const d = scene.cubeFaces
    .map(({ points }) => {
      const shifted = points.split(' ').map((pt) => {
        const [x, y] = pt.split(',').map(Number)
        return `${x},${y + dy}`
      })
      return `M${shifted.join(' ')}Z`
    })
    .join(' ')
  const from = prev?.player ?? game.player
  const to = game.player
  // 출발과 도착은 각 칸에 선 높이로 잼, 지금 높이로 재면 사다리로 한 층 오르는 도중 출발 칸 빛이 발밑보다 낮은 빛이 되어 큐브가 잠깐 까매졌음(21-3 54수)
  const startH = prev ? standHeight(prev, from) : Math.round(cube.level)
  const endH = standHeight(game, to)
  // 큐브 빛과 같은 도착 몫, 짝 칸으로 건너면 출구에 나타날 때
  const gone = night.arrived
  const start = veilMiddle(night.settledVeilOf(0)(from, startH).top)
  const end = veilMiddle(night.settledVeilOf(1)(to, endH).top)
  return {
    to: scene.cubeCell,
    cells: [from, to, scene.cubeCell],
    d,
    opacity: start + (end - start) * gone,
  }
}

// 밀리는 상자 어둠은 출발 칸의 수 처음 빛에서 도착 칸의 수 끝 빛으로 이어 바꿈, 큐브 빛과 옮겨 붙는 불빛이 칸 사이에서 나뉘는 출렁임 방지
const pushedBoxVeil = (
  night: NightScene,
  box: { x: number; y: number; level: number },
  events: GameEvent[],
) => {
  const h = Math.round(box.level)
  const push = events.find((e) => e.type === 'pushed')
  if (push?.type !== 'pushed') return veilMiddle(night.veilOf({ x: box.x, y: box.y }, h).top)
  const span = Math.hypot(push.to.x - push.from.x, push.to.y - push.from.y)
  const gone = span === 0 ? 1 : clamp01(Math.hypot(box.x - push.from.x, box.y - push.from.y) / span)
  const start = veilMiddle(night.edgeVeilOf(0)(push.from, h).top)
  const end = veilMiddle(night.edgeVeilOf(1)(push.to, h).top)
  return start + (end - start) * gone
}

// 밝아질 때 다리에서 빠져 가라앉는 상자의 덮개, 그 칸 바닥 막에서 상자 모양을 잘라 냄
export const sinkingBoxCovers = (night: NightScene, game: GameState): MovingCover[] =>
  night.sinking.map((p) => {
    const h = game.heights[p.y][p.x]
    const { x, y } = toScreen(p, h)
    return {
      to: p,
      cells: [p],
      d: coverPath(x, y + night.sink * TILE.layer, [BLOCK]),
      opacity: veilMiddle(night.veilOf(p, h).top),
    }
  })

// 그림자 다리 칸이 빛을 받은 몫, 어둠에만 0보다 큼
// 끊지 않은 큐브 빛으로 재서 매 프레임 이어 바뀜
export const bridgeLight = (night: NightScene | null, p: Point, level: number) =>
  night ? (1 - veilMiddle(night.settledVeilOf(night.arrived)(p, level).top)) * night.field : 0

// 막대 꼬리와 머리 끝 자리의 어둠 값, 수 처음 자리 빛에서 끝 자리 빛으로 큐브가 간 몫만큼
export const barVeils = (
  night: NightScene,
  ends: { from: Point[]; to: Point[] },
  level: number,
  fall: { level: number; p: number } | null = null,
): [number, number] => {
  const tips = (list: Point[], settled: number, h: number) => {
    const [tail, head] = [list[0], list[list.length - 1]]
    const span = Math.hypot(head.x - tail.x, head.y - tail.y) || 1
    const ux = (head.x - tail.x) / span
    const uy = (head.y - tail.y) / span
    const veil = night.settledVeilOf(settled)
    return [
      { x: tail.x - ux * BAR.reach, y: tail.y - uy * BAR.reach },
      { x: head.x + ux * BAR.reach, y: head.y + uy * BAR.reach },
    ].map((tip) => {
      const cell = { x: Math.round(tip.x), y: Math.round(tip.y) }
      return veilPoint(veil(cell, h).top, tip.x - cell.x, tip.y - cell.y)
    })
  }
  // 떨어지는 막대는 지금 빛으로 처음 높이에서 닿을 높이까지 내려간 몫만큼
  const [a, b] = fall
    ? [tips(ends.from, night.arrived, fall.level), tips(ends.to, night.arrived, level)]
    : [tips(ends.from, 0, level), tips(ends.to, 1, level)]
  const k = fall ? fall.p : night.arrived
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
}

// 그림자 다리 위에 멈춘 상자와 덮개, 칸 중심 화면 자리와 다리 높이로 셈
export const stillBoxCover = (
  night: NightScene,
  cell: { x: number; y: number; p: Point },
  level: number,
) => {
  const top = cell.y - (level + 1) * TILE.layer
  return {
    top,
    d: coverPath(cell.x, top + TILE.layer, [BLOCK]),
    opacity: veilMiddle(night.veilOf(cell.p, level).top),
  }
}
