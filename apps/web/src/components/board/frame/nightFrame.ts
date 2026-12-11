import {
  BAR,
  CUBE,
  NIGHT_PRE,
  type NightLight,
  TRAM,
  VEIL_STEPS,
  type VeilBlock,
  cellVeil,
  coverPath,
  lightReach,
  pileLumps,
  pileVeil,
  veilMiddle,
  veilPoint,
} from '../view'
import { clamp01, easeIn, easeOut } from './curveFrame'
import { FIRE } from './fireFrame'
import { totalSeconds } from './pathFrame'
import { SHADOW_SECONDS, fallProgress, shadowProgress, shadowSeconds } from './shadowFrame'
import { swampTime } from './swampFrame'
import { type SwampTime, durationOf, moveSeconds, playerSegments } from './timeFrame'
import { TILE, toScreen } from '@/game/iso'
import {
  DARK_FROM,
  NIGHT_CYCLE,
  isNightStage,
  nightBeat,
  rawHeight,
  same,
  standHeight,
} from '@/game/rules'
import type { GameEvent, GameState, Point } from '@/game/types'

export type NightPhase = 'light' | 'pre' | 'dark'

// 박자 자리 3은 어둠 1수 전, 4와 5는 어둠
export const nightPhase = (state: GameState): NightPhase => {
  const beat = nightBeat(state)
  return beat >= DARK_FROM ? 'dark' : beat === DARK_FROM - 1 ? 'pre' : 'light'
}

// NIGHT 숫자, 밝을 때는 다음 어둠까지 남은 수, 어두울 때는 남은 어둠 수
export const nightDisplay = (game: GameState | null) => {
  if (!game || !isNightStage(game.stage)) return null
  const beat = nightBeat(game)
  return {
    left: beat >= DARK_FROM ? NIGHT_CYCLE - beat : DARK_FROM - beat,
    phase: nightPhase(game),
  }
}

// 멈춘 판의 어둠 그림 상태, keep은 막 세기 0인 그림, lit은 빛 지도까지 그린 그림, drop은 뗀 상태
export type NightHold = 'keep' | 'lit' | 'drop'

// 멈춘 판에서 바꿀 어둠 그림 상태, 어둠 2수 전 keep, 1수 전 lit, 밝은 수 drop, 어둠 동안 null
export const nightHold = (state: GameState): NightHold | null => {
  if (!isNightStage(state.stage)) return null
  const beat = nightBeat(state)
  if (beat >= DARK_FROM) return null
  return beat === DARK_FROM - 1 ? 'lit' : beat === DARK_FROM - 2 ? 'keep' : 'drop'
}

const GUIDE_FADE = 0.3
// 빛보다 높은 벽 옆면이 받는 빛의 몫
const WALL_LIGHT = 0.5
// 빛보다 한 층 낮은 칸 윗면이 받는 빛의 몫
const LOW_LIGHT = 0.6
// 빛과 같거나 낮은 칸 옆면이 받는 빛의 몫
const DROP_LIGHT = 0.6
// 높은 벽 옆면을 비추는 낮은 빛의 칸 거리, 1.5칸부터 줄어 2칸에서 꺼짐
const WALL_REACH = { from: 1.5, to: 2 }

// 판 칸 어둠 세기가 한 수 동안 옮겨 가는 값과 시간
export interface NightBeat {
  from: number // 수 처음 어둠 세기 0~1
  to: number
  seconds: number
  delay: number
  ease: string
}

// 다리가 사라지는 가이드 단계에 보여 줄 어둠 장면, 박자만 첫 어둠 수로 옮긴 판
export const guideNightOf = (game: GameState, guideId: string | undefined): GameState | null =>
  guideId === 'shadowFade' && isNightStage(game.stage)
    ? { ...game, moves: game.moves + ((DARK_FROM - nightBeat(game) + NIGHT_CYCLE) % NIGHT_CYCLE) }
    : null

// 어둠이 바뀌는 초, 큐브가 닿는 때가 끝이고 큐브가 제자리인 수는 그 수 연출 전체
// 닿은 뒤 이어지는 불 번짐과 무너짐은 안 기다림, 판 전체를 다시 칠하는 무거운 장면이 길어지는 문제 방지(21-9 36수)
const shiftSeconds = (events: GameEvent[], swamp: SwampTime) => {
  const all = durationOf(events, swamp)
  const arrive = swamp.lead + totalSeconds(playerSegments(events)) + swamp.tail
  return arrive > 0 ? Math.min(all, arrive) : all
}

// 게임 화면 바탕색과 1수 전 막, 그 수의 움직임 동안 바뀌어 큐브 도착에 맞춰 끝남
export const nightVeils = (prev: GameState | null, game: GameState, events: GameEvent[]) => {
  if (!isNightStage(game.stage)) return null
  const phase = nightPhase(game)
  // 가이드가 닫혀 어둠이 걷히는 때처럼 이동이 없는 바뀜도 짧게 이어 바꿈
  const swamp = swampTime(prev, game)
  // 되돌림과 메움이 있는 수는 이동 뒤에 걷히는 칸 막과 같은 때
  const settle = shadowSeconds(events) > 0
  const seconds = settle
    ? SHADOW_SECONDS
    : events.length > 0
      ? shiftSeconds(events, swamp)
      : GUIDE_FADE
  const delay = settle ? moveSeconds(events, swamp) : 0
  // 어두워질 때도 처음에 확 바뀌고 끝에 잦아듦, 처음에 천천히 가다 끝에 확 바뀌면 끊겨 보임
  const ease = 'ease-out'
  const curve = `${seconds}s ${ease} ${delay}s`
  const front = phase === 'pre' ? NIGHT_PRE : 0
  const dark = phase === 'dark'
  return {
    phase,
    seconds,
    // 1수 전 막은 어둠이 내리는 수에 칸 어둠과 같은 곡선으로 걷혀 밝아졌다 어두워지는 출렁임 없음
    front: { opacity: front, transition: `opacity ${curve}` },
    back: {
      '--night-seconds': `${seconds}s`,
      '--night-delay': `${delay}s`,
      '--night-ease': ease,
      backgroundColor: dark ? 'var(--color-night)' : 'var(--color-base-bg)',
      transition: `background-color ${curve}, border-color ${curve}`,
    },
    // 판 칸 어둠 세기, 바탕과 같은 시간과 곡선
    field: {
      from: nightPhase(prev ?? game) === 'dark' ? 1 : 0,
      to: dark ? 1 : 0,
      seconds,
      delay,
      ease: ease,
    } satisfies NightBeat,
  }
}

// 그림자 다리 진하기, 1수 전은 반
const BRIDGE: Record<NightPhase, number> = { light: 0, pre: 0.5, dark: 1 }

const braziers = (game: GameState): Point[] =>
  (game.stage.fire ?? []).flatMap((row, y) =>
    [...row].flatMap((c, x) => (c === '@' ? [{ x, y }] : [])),
  )

const lightHeight = (state: GameState, p: Point) => ({
  h: standHeight(state, p),
  boxed: state.boxes.some((q) => same(q, p)),
})

// 큐브, 타는 숯, 화로의 빛, 이번 수에 켜지거나 꺼지는 숯은 세기를 이어 바꿈
const nightLights = (
  prev: GameState | null,
  game: GameState,
  t: number,
  cube: { x: number; y: number; level?: number },
  settled?: number, // 큐브 빛을 출발 칸 0이나 도착 칸 1에 둔 값
  dropping = false, // 다시 시작해 내려앉는 중, 큐브가 아직 안 온 자리에 큐브 빛을 안 켬
  lifting = false, // 이 수 끝에 어둠이 걷힘, 떠나는 칸 빛을 끄지 않음(꺼졌다 밝아지면 그 칸 물건이 까맣게 깜빡임)
  warped = false, // 짝 칸으로 건너는 수
  lighting = t, // 새로 붙는 불빛의 진행도
): NightLight[] => {
  const before = prev?.burning ?? game.burning
  const has = (list: Point[], p: Point) => list.some((q) => same(q, p))
  const spot = (p: Point, weight: number) => ({
    ...p,
    ...lightHeight(game, p),
    wide: false,
    weight,
  })
  // 칸에 붙은 큐브 빛, 도착 칸은 가는 내내 켜져 도착할 때 다 켜지고 떠나는 칸은 뒤 절반에 꺼지는 바뀜
  const from = prev?.player ?? game.player
  const to = game.player
  const arrived = settled ?? snap(cubeArrived(prev, game, cube, warped))
  // 떠나는 칸 빛은 폭발에 깎이기 전 높이 기준
  const cubeLight = (p: Point, flame: number, weight: number) => ({
    ...p,
    ...lightHeight(same(p, to) ? game : (prev ?? game), p),
    wide: flame > 0,
    weight,
    cube: true,
  })
  // 큐브가 떠나는 칸에 이번 수에 붙는 불, 그 칸 큐브 빛 대신 처음부터 다 켠 불빛
  // 큐브 빛이 꺼지는 사이 불빛을 0부터 켜면 다리가 한 번 어두워졌다 밝아졌고, 둘을 겹치면 더 밝아졌음(21-1 31수)
  const catching =
    !dropping && !lifting && has(game.burning, from) && !has(before, from) && !same(from, to)
  // 제자리에서 든 불을 숯에 옮기는 수, 넓던 큐브 빛은 숯에 불이 붙는 동안 줄어듦
  // 수 처음에 바로 좁히면 넓은 빛에 보이던 벽이 한 번에 까매졌음(21-3 7수)
  const handing =
    !dropping && prev !== null && same(from, to) && prev.flame > 0 && game.flame !== prev.flame
  const cubeLights = dropping
    ? []
    : [
        cubeLight(to, game.flame, arrived),
        ...(handing ? [cubeLight(from, prev.flame, 1 - snap(t))] : []),
        ...((arrived < 1 || lifting) && !catching
          ? [
              cubeLight(
                from,
                prev?.flame ?? game.flame,
                lifting ? 1 : Math.min(1, (1 - arrived) * 2),
              ),
            ]
          : []),
      ]
  // 어둠이 걷히는 수의 불빛은 수 처음 세기, 걷히는 내내 불빛 둘레 칸 빛 지도를 다시 그리는 무거운 장면 방지
  const kindled = lifting ? 0 : snap(t)
  return [
    ...cubeLights,
    ...game.burning.map((p) =>
      spot(p, has(before, p) || (catching && same(p, from)) ? 1 : lifting ? 0 : snap(lighting)),
    ),
    // 꺼지는 불빛은 재가 되기 전 높이 기준
    ...before
      .filter((p) => !has(game.burning, p))
      .map((p) => ({ ...spot(p, 1 - kindled), ...lightHeight(prev ?? game, p) })),
    ...braziers(game).map((p) => spot(p, 1)),
  ]
}

interface NightInput {
  prev: GameState | null
  game: GameState
  events: GameEvent[]
  t: number
  cube: { x: number; y: number; level?: number } // 지금 그려지는 큐브 자리, level은 서 있는 높이
  dropping?: boolean // 다시 시작해 내려앉는 중
  hold?: NightHold // 멈춘 판에서 정한 어둠 그림 상태
}

// 칸 윗면과 옆면 빛 지도, fall은 옆면 빛 중 위에서 오는 몫 0~1, 그만큼 아래로 어두워짐
// rise는 칸 윗면에서 아래 빛까지 층 수, 아래 빛 몫은 거기서 위로 어두워짐
interface Veil {
  top: number[]
  sides: number[]
  fall?: number
  rise?: number
}

export interface NightScene {
  field: number // 칸 막 세기 몫, 칸 막은 field × 빛 지도 값
  bridge: number // 그림자 다리 진하기
  veilOf: (p: Point, h: number) => Veil // 칸 윗면과 옆면 빛 지도, 8x8 또는 고른 값 하나
  settledVeilOf: (settled: number) => (p: Point, h: number) => Veil // 큐브 빛을 출발 칸 0에서 도착 칸 1 사이 어디에 둔 빛 지도
  edgeVeilOf: (edge: number) => (p: Point, h: number) => Veil // 수 처음 0이나 수 끝 1의 빛 지도, 큐브 빛과 불빛 모두 그때 세기
  arrived: number // 큐브가 간 몫 0~1, 1/8로 끊지 않은 값
  sinking: Point[] // 밝아질 때 다리에서 빠져 메우는 상자 칸
  sink: number // 그 상자가 내려간 층 0~1
}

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
const mixVeil = (a: number[], b: number[], t: number) => {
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

// 구르는 큐브를 따라가는 덮개, 세기는 출발 칸의 처음 빛에서 도착 칸의 끝 빛으로 이어 바꿈
export const cubeCover = (
  night: NightScene,
  prev: GameState | null,
  game: GameState,
  scene: {
    cube: { x: number; y: number; level: number; lift: number }
    cubeCell: Point
    cubeFaces: { points: string }[]
    cubeSink: number
  },
): MovingCover => {
  const { cube } = scene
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

// 타지 않은 숯 벽 더미가 얹힌 칸
const heldBy = (game: GameState, q: Point) => {
  const at = { x: Math.round(q.x), y: Math.round(q.y) }
  return (game.stage.fire?.[at.y]?.[at.x] ?? '.') === '#' && !game.ashes.some((a) => same(a, at))
}

// 칸의 보이는 앞 옆면이 딱 한 층인지, 앞 두 칸 중 낮은 칸과의 높이 차
const shortSides = (game: GameState, q: Point, h: number) => {
  const x = Math.round(q.x)
  const y = Math.round(q.y)
  const front = Math.min(game.heights[y + 1]?.[x] ?? -1, game.heights[y]?.[x + 1] ?? -1)
  // 앞 칸이 같거나 높아 옆면이 안 보이는 칸은 제외, 받침 윗면 앞 꼭짓점만 숯 밑에 회색으로 튀어나와 보였음(21-3 39수)
  return h - front === 1
}

// 숯 벽 칸 받침 타일이 가장 어두워지는 값, 숯 덩이(칸 밝은 쪽 절반)보다 한 단계 어둡게
const HELD_STEP = 0.35
// 숯 벽 칸 받침은 다른 타일처럼 빛 지도 그라데이션, 다만 숯보다 한 단계 어두운 값보다 까매지지 않음
// 빛 지도대로만 두면 받침 앞쪽과 옆면이 까매 숯이 떠 보였음(21-2 38수)
// 앞 칸보다 1층 이하로 높은 칸만(옆면이 짧은 칸), 옆면이 길게 내려가는 숯 기둥은 빛 지도대로
// 기둥까지 하면 빛 밖 기둥 옆면이 통째로, 윗면만 해도 먼 기둥 윗면이 평평하게 보였음(21-3 6수, 54수)
const helds = new WeakMap<object, Veil>()
const heldVeil = (veil: Veil) => {
  const hit = helds.get(veil)
  if (hit) return hit
  const pile = pileVeil(veil.top)
  const floor = pile + (1 - pile) * HELD_STEP
  const clamp = (list: number[]) =>
    list.some((v) => v > floor) ? list.map((v) => Math.min(v, floor)) : list
  const top = clamp(veil.top)
  const sides = veil.sides === veil.top ? top : clamp(veil.sides)
  const out =
    top === veil.top && sides === veil.sides
      ? veil
      : { top, sides, fall: veil.fall, rise: veil.rise }
  helds.set(veil, out)
  return out
}

// 두 빛 지도의 빛을 더한 어둠, 빛이 없는 쪽(어둠 1)은 그대로
const addLight = (a: number[], b: number[]): number[] => {
  if (a.length === 1 && b.length === 1) return [Math.max(0, a[0] + b[0] - 1)]
  const n = VEIL_STEPS * VEIL_STEPS
  const at = (list: number[], k: number) => (list.length === 1 ? list[0] : list[k])
  const out = Array.from({ length: n }, (_, k) => Math.max(0, at(a, k) + at(b, k) - 1))
  return out.every((v) => v === out[0]) ? [out[0]] : out
}

// 큐브가 출발 칸에서 도착 칸까지 간 몫 0~1
const cubeArrived = (
  prev: GameState | null,
  game: GameState,
  cube: { x: number; y: number; level?: number },
  warped = false,
) => {
  const from = prev?.player ?? game.player
  const to = game.player
  // 짝 칸으로 건너면 큐브가 출구에 나타날 때 켜짐, 간 거리로 재면 입구로 걷는 동안 먼 출구가 미리 켜짐
  if (warped) return clamp01(1 - Math.hypot(cube.x - to.x, cube.y - to.y))
  const span = Math.hypot(to.x - from.x, to.y - from.y)
  const walked = Math.hypot(cube.x - from.x, cube.y - from.y)
  // 낮은 칸으로 떨어지는 수는 떨어진 높이까지 간 몫에 넣어 바닥에 닿을 때 다 켜짐
  // 가로 거리만 재면 큐브가 아직 떠 있는 동안 도착 칸이 다 켜짐
  const top = standHeight(prev ?? game, from)
  const drop = top - standHeight(game, to)
  if (prev && drop > 0 && cube.level !== undefined) {
    const fell = Math.min(drop, Math.max(0, top - cube.level))
    return clamp01((walked + fell) / (span + drop))
  }
  return span === 0 ? 1 : clamp01(walked / span)
}

// 빛이 1/8칸씩 옮겨 가는 자리, 그 사이에는 칸 막을 다시 안 그림
const snap = (v: number) => Math.round(v * VEIL_STEPS) / VEIL_STEPS

// 칸 하나의 윗면과 옆면 빛 지도
// 칸보다 낮은 빛은 윗면에 닿지 않고 옆면만 비춤
// 거의 까만 옆면은 다 까맣게, 어둠 96%쯤 남은 벽 옆면끼리 모서리가 희미한 선으로 보였음(21-3 4수)
const SIDE_BLACK = 0.95
// 바뀔 값이 없으면 같은 배열, 윗면과 같은 옆면은 빈 글자로 넘겨 한 덩이로 그림
const darkSides = (values: number[]) => {
  if (!values.some((v) => v >= SIDE_BLACK && v < 1)) return values
  const out = values.map((v) => (v >= SIDE_BLACK ? 1 : v))
  return out.every((v) => v === out[0]) ? [out[0]] : out
}

// 옆면 빛 중 위 빛의 몫, 켜고 끄면 낮은 빛이 막 켜지는 수에 깊은 벽이 한 번에 고른 밝기로 바뀌었음(21-4 22수)
const fromAbove = (upper: number[], sides: number[]) => {
  const lit = (list: number[]) => list.reduce((sum, v) => sum + 1 - v, 0) / list.length
  const all = lit(sides)
  return all === 0 ? 1 : Math.round(Math.min(1, lit(upper) / all) * 20) / 20
}

const litVeil = (lights: NightLight[], q: Point, h: number) => {
  // 빛보다 낮은 칸은 층마다 LOW_LIGHT씩 덜 밝게, 상자 위 빛의 층 셈은 상자 밑 땅 기준
  const above = lights
    .filter((l) => l.h >= h)
    .map((l) => {
      const ground = l.boxed ? l.h - 1 : l.h
      return ground > h ? { ...l, weight: l.weight * LOW_LIGHT ** (ground - h) } : l
    })
  const high = above.length < lights.length
  const wall = (share: number) => (v: number) => 1 - (1 - v) * share
  // 빛보다 높은 벽의 옆면은 바닥보다 덜 밝게, 바닥만큼 밝으면 빛 기둥처럼 보임
  // 낮은 빛 몫만 덜 밝게 더해, 큐브가 내려가는 수에 낮은 빛이 막 켜질 때 벽 옆면이 한 번에 바뀌지 않음
  // 면이 보는 쪽 빛만 그 면을 비춤, 칸 뒤 빛이 구덩이 안쪽 벽까지 밝혔음(21-4 28수)
  // 위 빛은 같은 줄까지, 벽보다 낮은 빛은 면 앞 칸부터
  const sideOf = (list: NightLight[], reach: number) => {
    const n = VEIL_STEPS
    const facing = (axis: 'x' | 'y') =>
      list
        .map((l) => ({ ...l, weight: l.weight * clamp01(reach + l[axis] - q[axis]) }))
        .filter((l) => l.weight > 0)
    const grid = (list: number[]) => (list.length === 1 ? Array<number>(n * n).fill(list[0]) : list)
    const left = grid(cellVeil(facing('y'), q.x, q.y))
    const right = grid(cellVeil(facing('x'), q.x, q.y))
    const out = left.map((v, k) => {
      if (k % n < n - 1) return v
      return Math.floor(k / n) < n - 1 ? right[k] : Math.min(v, right[k])
    })
    return out.every((v) => v === out[0]) ? [out[0]] : out
  }
  // 벽 옆면에 닿는 낮은 빛은 바로 옆과 대각선 칸 빛까지, 불 든 큐브의 넓은 빛이 두 칸 너머 높은 벽 옆면 끝만 비춰
  // 윗면은 까만 채 판자가 떠 보였음(21-3 31수)
  const near = (l: NightLight) => {
    const d = Math.max(Math.abs(l.x - q.x), Math.abs(l.y - q.y))
    return {
      ...l,
      weight: l.weight * clamp01((WALL_REACH.to - d) / (WALL_REACH.to - WALL_REACH.from)),
    }
  }
  // 옆면은 빛 높이와 상관없이 벽 몫, 낮은 칸으로 떨어지는 벽이 바닥만큼 밝으면 같은 층으로 읽힘
  const upper = sideOf(above, 1).map(wall(DROP_LIGHT))
  const lows = lights.filter((l) => l.h < h).map(near)
  const sides = high ? addLight(upper, sideOf(lows, 0).map(wall(WALL_LIGHT))) : upper
  const top = cellVeil(above, q.x, q.y)
  const reached = lows.filter((l) => l.weight > 0)
  const rise = reached.length > 0 ? h - Math.max(...reached.map((l) => l.h)) : 0
  return { top, sides: darkSides(sides), fall: high ? fromAbove(upper, sides) : 1, rise }
}

// 빛 지도 저장, 칸에서 본 닿는 빛들의 자리, 넓이, 세기, 높이와 판 끝 변이 같으면 같은 값
// 빛은 1/8칸씩 옮겨 가 여러 프레임과 여러 칸이 한 값을 씀, 빛이 안 닿는 칸은 다 같은 열쇠
// 빛보다 높은 칸 여부는 안 닿는 빛까지 따져 옆면 셈이 저장 전과 같음
const VEIL_CACHE_SIZE = 4000
const veilCache = new Map<string, Veil>()

// 빛과 칸 사이가 빛보다 높은 벽으로 막힌 경우, 두 칸 떨어진 칸만 사이 칸이 있음
// 사이가 두 칸에 걸치면 둘 다 높을 때만 막힘
const shaded = (game: GameState, l: NightLight, q: Point) => {
  const [x, y] = [Math.round(q.x), Math.round(q.y)]
  if (Math.max(Math.abs(x - l.x), Math.abs(y - l.y)) < 2) return false
  const [mx, my] = [(l.x + x) / 2, (l.y + y) / 2]
  const xs = [...new Set([Math.floor(mx), Math.ceil(mx)])]
  const ys = [...new Set([Math.floor(my), Math.ceil(my)])]
  return xs.every((cx) => ys.every((cy) => (rawHeight(game, { x: cx, y: cy }) ?? -1) > l.h))
}

const veilKey = (lights: NightLight[], q: Point, h: number) => {
  const flag = (on: boolean | undefined) => (on ? 1 : 0)
  let key = `${flag(lights.some((l) => l.h < h))}`
  for (const l of lights) {
    const [dx, dy] = [l.x - q.x, l.y - q.y]
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= lightReach(l.wide)) continue
    key += `|${dx},${dy},${flag(l.wide)},${l.weight},${flag(l.cube)},${l.h - h},${flag(l.boxed)}`
  }
  return key
}

// 수 처음과 끝 빛 지도 사이 값, 겹친 두 빛이 다른 빠르기로 바뀌어 수 도중 칸이 어두워졌다 밝아지는 일렁임 방지
const betweens = new Map<string, Veil>()
const between = (now: [string, Veil], start: [string, Veil], end: [string, Veil]) => {
  const [key, veil] = now
  if (key === start[0] || key === end[0]) return veil
  const id = `${key}~${start[0]}~${end[0]}`
  const hit = betweens.get(id)
  if (hit) return hit
  const at = (list: number[], k: number) => (list.length === 1 ? list[0] : list[k])
  const fit = (list: number[], a: number[], b: number[]) => {
    const size = Math.max(list.length, a.length, b.length)
    const out = Array.from({ length: size }, (_, k) =>
      Math.min(Math.max(at(list, k), Math.min(at(a, k), at(b, k))), Math.max(at(a, k), at(b, k))),
    )
    if (out.every((v, k) => v === at(list, k))) return list
    return out.every((v) => v === out[0]) ? [out[0]] : out
  }
  const top = fit(veil.top, start[1].top, end[1].top)
  const sides = fit(veil.sides, start[1].sides, end[1].sides)
  const out =
    top === veil.top && sides === veil.sides
      ? veil
      : { top, sides, fall: veil.fall, rise: veil.rise }
  if (betweens.size >= VEIL_CACHE_SIZE) betweens.clear()
  betweens.set(id, out)
  return out
}

export const nightScene = ({
  prev,
  game,
  events,
  t,
  cube,
  dropping = false,
  hold,
}: NightInput): NightScene | null => {
  if (!isNightStage(game.stage)) return null
  const from = nightPhase(prev ?? game)
  const to = nightPhase(game)
  if (to === 'light' && (hold === 'drop' || (from === 'light' && hold !== 'keep'))) return null

  // 되돌림과 메움이 있는 수는 이동 뒤에 걷힘
  const swamp = swampTime(prev, game)
  const move = moveSeconds(events, swamp)
  const elapsed = t * durationOf(events, swamp)
  const shift = events.length > 0 ? shiftSeconds(events, swamp) : 0
  const p =
    shadowSeconds(events) > 0
      ? shadowProgress(elapsed, move)
      : shift > 0
        ? clamp01(elapsed / shift)
        : t
  const e = to === 'pre' ? p : easeOut(p)
  const mix = (a: number, b: number) => a + (b - a) * e
  const fieldOf = (phase: NightPhase) => (phase === 'dark' ? 1 : 0)

  const lit = from === 'dark' || to === 'dark' || hold === 'lit'
  // 어둠이 내리는 수는 떠난 칸 빛 없는 수 끝 빛 배치, 어두워진 뒤 떠난 칸 빛이 늦게 꺼지는 넓은 빛 방지
  // 수 첫 장면은 앞 빛 배치, 빛 지도 바꾸기와 어둠 전환 시작이 한 장면에 겹치는 무거운 장면 방지
  const endLights = from !== 'dark' && to === 'dark' && t > 0
  // 짝 칸으로 건너거나 폭발에 옆 칸으로 밀리는 수, 큐브 빛이 도착 칸에 다가갈 때 켜짐
  // (밀리는 수를 간 거리로 재면 터지기를 기다리는 동안 밀려갈 칸이 미리 켜짐)
  const warped = events.some(
    (e) =>
      e.type === 'warped' || (e.type === 'blasted' && !same(e.to, prev?.player ?? game.player)),
  )
  const field = mix(fieldOf(from), fieldOf(to))
  // 불씨를 켜는 수의 새 불빛은 큐브가 닿은 뒤 불꽃이 붙는 몫, 길어진 수에서 불꽃보다 늦게 밝아지는 빛 방지
  const arrive = swamp.lead + totalSeconds(playerSegments(events)) + swamp.tail
  const lighting = events.some((e) => e.type === 'kindled')
    ? clamp01((elapsed - arrive) / FIRE.kindle)
    : t
  const rawVeil = (all: NightLight[], q: Point, h: number): [string, Veil] => {
    const lights = all.filter((l) => !shaded(game, l, q))
    // 같은 빛 배치는 저장한 값, 빛 밖 칸과 빛이 안 옮겨 간 프레임은 다시 안 셈
    const key = veilKey(lights, q, h)
    const hit = veilCache.get(key)
    const veil = hit ?? litVeil(lights, q, h)
    if (!hit) {
      if (veilCache.size >= VEIL_CACHE_SIZE) veilCache.clear()
      veilCache.set(key, veil)
    }
    return [key, veil]
  }
  const veilFor =
    (all: NightLight[], edges?: [NightLight[], NightLight[]]) => (q: Point, h: number) => {
      if (!lit) return { top: [1], sides: [1] }
      const now = rawVeil(all, q, h)
      const veil = edges ? between(now, rawVeil(edges[0], q, h), rawVeil(edges[1], q, h)) : now[1]
      return heldBy(game, q) && shortSides(game, q, h) ? heldVeil(veil) : veil
    }
  const edgeLights = (edge: number) =>
    lit ? nightLights(prev, game, edge, cube, edge, dropping, to === 'light', warped) : []
  // 도착 칸 큐브 빛과 새로 붙는 불빛의 세기는 큐브가 닿은 몫, 떠나는 칸 빛은 제외
  const arrivingLights = () => {
    const arrived = snap(cubeArrived(prev, game, cube, warped))
    return nightLights(prev, game, 1, cube, arrived, dropping, false, warped, arrived).filter(
      (light) => !light.cube || same(light, game.player),
    )
  }

  return {
    field,
    bridge: mix(BRIDGE[from], BRIDGE[to]),
    veilOf: veilFor(
      lit
        ? endLights
          ? arrivingLights()
          : nightLights(prev, game, t, cube, undefined, dropping, to === 'light', warped, lighting)
        : [],
      lit && !endLights && t > 0 && t < 1 ? [edgeLights(0), edgeLights(1)] : undefined,
    ),
    settledVeilOf: (settled) =>
      veilFor(
        lit
          ? nightLights(prev, game, t, cube, settled, dropping, to === 'light', warped, lighting)
          : [],
      ),
    edgeVeilOf: (edge) => veilFor(edgeLights(edge)),
    arrived: cubeArrived(prev, game, cube, warped),
    sinking: events.flatMap((ev) => (ev.type === 'shadowFilled' ? [ev.at] : [])),
    sink: easeIn(fallProgress(elapsed, move)),
  }
}
