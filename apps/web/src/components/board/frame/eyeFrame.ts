import { AIM, EYE, type SightName } from '../view'
import { clamp01, lerp, smooth } from './curveFrame'
import {
  GAZE,
  THROW,
  type Throw,
  beforeShove,
  landingsOf,
  shovedIn,
  throwSpot,
} from './eyeTimeFrame'
import { KEG, kegStart } from './kegFrame'
import { type NightPhase, nightPhase, nightShift } from './nightFrame'
import { boxPath, has, same, segmentsOf, totalSeconds } from './pathFrame'
import { swing } from './skullFrame'
import { NO_SWAMP, blastMove, hookShotOf, moveSeconds, throwOf, touchAt } from './timeFrame'
import { frontOf } from './tramFrame'
import { TILE } from '@/game/iso'
import { NIGHT_CYCLE, type Sight, barCells, nightBeat, sights, standHeight } from '@/game/rules'
import type { GameEvent, GameState, Guide, Point } from '@/game/types'

// 가리는 물건이 시선 띠에 걸치기 시작해 칸 가운데 설 때까지의 초
const CROSS = 0.15
// 메우는 상자가 다 앉기 전에 시선이 그 칸부터 뻗기 시작하는 초
const SEAT = 0.05
// 시선이 차례로 바뀔 때 한 칸마다 늦는 ms와 끝 칸까지 늦는 ms의 상한, dawn은 어둠이 끝난 수
const SPREAD = { cell: 50, all: 240, dawn: 120 }
// 밝아지는 동안 시선이 나타나기 시작하는 몫, 도는 눈은 거의 다 돈 뒤
const APPEAR = { open: 0.25, turned: 0.75 }
// 재시작에 옛 시선이 사라지고 새 시선이 나타나기 시작하는 몫
const RESET = 0.45

// 빛이 켜진 칸, 들킨 칸과 되짚는 칸에 큐브가 닿는 순간 절반 물드는 때
const flashesOf = (thrown: Throw, now: number) =>
  [{ ...thrown.event.from, at: thrown.from - THROW.pause }, ...landingsOf(thrown)].filter(
    ({ at }) => Math.abs(now - at) < GAZE.red / 2,
  )

const SHUT: Record<NightPhase, number> = { light: 0, pre: EYE.drowsy, dark: 1 }

export interface EyeLook {
  on: boolean
  floor: boolean // 시선이 지날 수 있는 바닥 칸
  angle: number // 보는 쪽 도, AIM과 같은 기준
  shut: number // 눈꺼풀이 옮겨 갈 감긴 몫 0~1
  afloat: boolean // 오르내리는 동안, 어두워지는 수부터 정지
  seen: boolean // 어두운 동안 가이드가 비추는 눈
  lane: string // 이 칸을 지나는 시선 이름, |로 이은 값
  late: number // 시선이 바뀔 때 이 칸이 늦는 ms
  seconds: number // 이 칸 시선이 나타나고 사라지는 초
  flash: boolean // 들킨 칸에 빛이 켜진 동안
}

export const NO_EYE: EyeLook = {
  on: false,
  floor: false,
  angle: 0,
  shut: 0,
  afloat: false,
  seen: false,
  lane: '',
  late: 0,
  seconds: GAZE.ray,
  flash: false,
}

type Lane = Partial<Record<'x' | 'y', 'low' | 'high' | null>>

const sightMemo = new WeakMap<GameState, Sight[]>()

const sightsAt = (state: GameState) => {
  const seen = sightMemo.get(state) ?? sights(state)
  sightMemo.set(state, seen)
  return seen
}

const keyOf = ({ x, y }: Point) => `${x}-${y}`

// 칸마다 지나는 시선 이름, 같은 줄로 겹친 두 시선은 하나
const lanesOf = (seen: Pick<Sight, 'direction' | 'cells'>[]) => {
  const lanes = new Map<string, Lane>()
  for (const { direction, cells } of seen) {
    const { u, v } = AIM[direction]
    const axis = u === 0 ? 'y' : 'x'
    cells.forEach((cell, i) => {
      const lane = lanes.get(keyOf(cell)) ?? {}
      const end = i < cells.length - 1 ? null : u + v > 0 ? 'high' : 'low'
      lanes.set(keyOf(cell), {
        ...lane,
        [axis]: axis in lane && lane[axis] !== end ? null : end,
      })
    })
  }
  return new Map(
    [...lanes].map(([key, lane]) => [
      key,
      Object.entries(lane).map(([axis, end]) => (end ? `${axis}-${end}` : axis) as SightName),
    ]),
  )
}

// 어둠 1수 전에 미리 보여 주는, 도는 눈이 다음에 볼 쪽의 첫 칸
const hintsOf = (state: GameState) =>
  state.stage.rules?.turn && nightPhase(state) === 'pre'
    ? sights({ ...state, moves: state.moves + NIGHT_CYCLE - nightBeat(state) }).flatMap(
        ({ direction, cells }) =>
          cells.slice(0, 1).map((cell) => ({ cell, name: `hint-${direction}` as SightName })),
      )
    : []

// 가리던 것이 비켜 시선이 뻗는 때와 새로 가려 시선이 끊기는 때
const cuesOf = (events: GameEvent[]) => {
  const hook = hookShotOf(events)
  if (hook) return { grow: hook.times.drag + CROSS, cut: hook.times.seated - CROSS }
  if (events.some((e) => e.type === 'exploded')) {
    const gone = kegStart(events, blastMove(events, NO_SWAMP)) + KEG.flash
    return { grow: gone, cut: gone }
  }
  const end = throwOf(events)?.clear ?? moveSeconds(events, NO_SWAMP)
  return { grow: end - CROSS, cut: end - CROSS }
}

// 구덩이를 메우는 상자의 칸과 앉는 때
const fillsOf = (events: GameEvent[]) => {
  const hook = hookShotOf(events)
  const pushed = totalSeconds(segmentsOf(boxPath(events)))
  return [
    ...events.flatMap((e) =>
      e.type === 'pushed' && e.result === 'filled' ? [{ ...e.to, at: pushed }] : [],
    ),
    ...(hook?.event.pulls ?? []).flatMap((pull, i) =>
      pull.kind !== 'bar' && pull.result === 'filled'
        ? [{ ...pull.to, at: hook!.times.seats[i] }]
        : [],
    ),
  ]
}

// 튕겨 나온 큐브에 밀린 것이 아직 제자리인 판과 밀려 간 것이 시선을 바꾸는 때, 안 민 수는 null
const shoveCue = (before: GameState, game: GameState, events: GameEvent[]) => {
  const shoved = shovedIn(events)
  const state = beforeShove(before, game, events)
  if (!shoved || !state) return null
  if (shoved.type === 'barShoved') {
    const was = barCells(shoved.from)
    const end = barCells(shoved.to).find((c) => !has(was, c))!
    return { state, at: touchAt(events, end).arrive! - CROSS }
  }
  const { to, result } = shoved
  return { state, at: touchAt(events, to).arrive! - (result === 'filled' ? SEAT : CROSS) }
}

interface EyeView {
  before: GameState
  game: GameState
  events: GameEvent[]
  moving: boolean
  dropping: boolean
  t: number
  elapsed: number // 이동이 시작한 뒤로 흐른 초
  guide?: Guide
  guideNight?: GameState | null
  guideFrom?: GameState | null // 가이드가 열리거나 닫히기 전 장면
}

// 그 순간 판 전체의 눈 값, 눈이 없는 판은 null
// 눈꺼풀과 시선은 바뀔 값만 정하고 옮겨 가는 연출은 BoardEye 몫, 다음 입력을 기다리게 하지 않는 시계
export const eyeScene = ({
  before,
  game,
  events,
  moving,
  dropping,
  t,
  elapsed,
  guide,
  guideNight = null,
  guideFrom = null,
}: EyeView) => {
  const shown = guideNight ?? game
  const next = sightsAt(shown)
  if (next.length === 0) return null

  const live = moving && !dropping
  const last = moving ? sightsAt(before) : next
  const [from, to] = [nightPhase(moving ? before : (guideFrom ?? shown)), nightPhase(shown)]
  const shift = nightShift(live ? events : [], NO_SWAMP, to)
  // 어둠이 바뀐 몫 0~1, 재시작은 그 연출 전체
  const p = live ? clamp01((elapsed - shift.delay) / (shift.seconds || 1)) : dropping ? t : 1
  const isShifted = !live || elapsed >= shift.delay
  const cues = live ? cuesOf(events) : { grow: 0, cut: 0 }
  const fills = live ? fillsOf(events) : []
  const shove = live && from === 'dark' ? shoveCue(before, game, events) : null
  const first = shove ? sightsAt(shove.state) : next
  const isDawn = from === 'dark' && to !== 'dark' && (!shove || elapsed < shove.at)
  const late = new Map<string, number>()
  const delay = (cells: Point[], kept: number, all = SPREAD.all) => {
    const each = Math.min(SPREAD.cell, all / Math.max(1, cells.length - kept))
    cells.slice(kept).forEach((cell, i) => {
      late.set(keyOf(cell), Math.max(late.get(keyOf(cell)) ?? 0, Math.round(i * each)))
    })
  }
  const seen = next.map((is, i) => {
    const was = last[i]
    const isTurned = was.direction !== is.direction
    const old = shove ? first[i].cells : from === 'dark' ? [] : was.cells
    const now = to === 'dark' ? [] : is.cells
    // 어두워지는 수는 모든 칸이 한꺼번에 옅어지는 시선
    if (to === 'dark') return { ...is, cells: isShifted ? now : old }
    if (isDawn) {
      const { cells } = first[i]
      delay(cells, 0, SPREAD.dawn)
      return { ...is, cells: p >= (isTurned ? APPEAR.turned : APPEAR.open) ? cells : [] }
    }
    if (isTurned && !shove) {
      delay(now, 0)
      return { ...is, cells: p >= RESET ? now : [] }
    }
    const kept = Math.min(old.length, now.length)
    delay(old.length > now.length ? old : now, kept)
    const fill = fills.find((f) => has(now.slice(kept, kept + 1), f))
    const cue = fill ? fill.at - SEAT : now.length > old.length ? cues.grow : cues.cut
    return { ...is, cells: !live || elapsed >= cue ? now : old }
  })
  const lanes = lanesOf(seen)
  for (const { cell, name } of hintsOf(isShifted ? shown : before)) {
    lanes.set(keyOf(cell), [...(lanes.get(keyOf(cell)) ?? []), name])
  }
  const thrown = live ? throwOf(events) : null
  const phase = isShifted ? to : from
  return {
    eyes: next.map(({ x, y, direction }, i) => ({
      x,
      y,
      angle: swing(last[i].direction, direction, smooth(p)),
    })),
    shut: SHUT[phase],
    afloat: phase !== 'dark',
    target: to === 'dark' ? guide?.target : undefined,
    lanes,
    late,
    seconds: isDawn ? GAZE.dawn : GAZE.ray,
    flashes: thrown ? flashesOf(thrown, elapsed) : [],
  }
}

export type EyeScene = NonNullable<ReturnType<typeof eyeScene>>

export const eyeLookOf = (scene: EyeScene | null, p: Point): EyeLook => {
  if (!scene) return NO_EYE
  const { shut, afloat, target, lanes, late, seconds, flashes } = scene
  const eye = scene.eyes.find((e) => same(e, p))
  const lane = lanes.get(keyOf(p))
  return eye
    ? {
        ...NO_EYE,
        on: true,
        angle: eye.angle,
        shut,
        afloat,
        seen: typeof target === 'object' && same(target, p),
      }
    : {
        ...NO_EYE,
        floor: true,
        lane: (lane ?? []).join('|'),
        late: late.get(keyOf(p)) ?? 0,
        seconds: lane ? seconds : GAZE.ray,
        flash: has(flashes, p),
      }
}

// 큐브가 넘어가는 길에 놓인 것
const isHurdle = ({ boxes, kegs, skulls, bars }: GameState, p: Point) =>
  has([...boxes, ...kegs, ...skulls, ...bars.flatMap(barCells)], p)

// 들킨 큐브가 튕겨 나가는 동안의 자리, 앞쪽 높은 칸에 가리는 동안은 뒤 칸의 맨 뒤 순서
export const thrownCube = (prev: GameState, game: GameState, thrown: Throw, now: number) => {
  const { event, rest, last, touch, swerve } = thrown
  const { x, y, cells, risen, lift } = throwSpot(thrown, now)
  // 튕겨 나온 뒤에 터지는 화약통이 깎기 전 높이
  const heights = rest.some((e) => e.type === 'exploded') ? prev.heights : game.heights
  const end = standHeight({ ...game, heights }, event.to)
  const start = end - event.rise
  const topOf = (p: Point) => (same(p, event.to) ? end : start + (isHurdle(game, p) ? 1 : 0))
  const level = lerp(start, end, risen)
  const front = cells.reduce(frontOf)
  const isBelow = level + lift / TILE.layer < topOf(front)
  // 옆으로 비키는 물건과 앞뒤가 뒤바뀌는 큐브, 닿을 때까지는 처음 차례
  const isEarly = swerve?.crossed === true && now >= last && now < touch
  return {
    x,
    y,
    level,
    angle: 0,
    cell: isBelow ? (cells.find((p) => !same(p, front)) ?? front) : front,
    last: isBelow || isEarly,
    under: isEarly,
    lift,
  }
}

// 튕겨 나오는 수에 화면이 비출 자리, 큐브를 따라 앞뒤로 흔들리지 않게 수 전체에 걸친 옮기기
export const thrownView = (before: GameState, game: GameState, t: number) => {
  const p = smooth(t)
  const [from, to] = [before.player, game.player]
  return {
    x: lerp(from.x, to.x, p),
    y: lerp(from.y, to.y, p),
    level: lerp(standHeight(before, from), standHeight(game, to), p),
  }
}
