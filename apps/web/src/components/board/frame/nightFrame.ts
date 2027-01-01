import { NIGHT_PRE, type NightLight } from '../view'
import { clamp01, easeIn, easeOut } from './curveFrame'
import { GAZE } from './eyeTimeFrame'
import { FIRE } from './fireFrame'
import { blastAt } from './kegFrame'
import { totalSeconds } from './pathFrame'
import { SHADOW_SECONDS, fallProgress, shadowProgress, shadowSeconds } from './shadowFrame'
import { SKULL, dawnAt, isLateDawn, nightfallAt, walkFrom } from './skullFrame'
import { swampTime } from './swampFrame'
import {
  type SwampTime,
  blastMove,
  durationOf,
  hookShotOf,
  moveSeconds,
  playerSegments,
  restSeconds,
  throwOf,
} from './timeFrame'
import { type Veil, cubeArrived, nightLights, snap, veilMap } from './veilFrame'
import { DARK_FROM, NIGHT_CYCLE, isDark, isNightStage, nightBeat, same } from '@/game/rules'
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

// 밝은 판을 어둡게 보여 주는 가이드
const DARKENING = new Set(['shadowFade', 'eyeShut'])

// 멈춘 판에서 바꿀 어둠 그림 상태, 어둠 2수 전 keep, 1수 전 lit, 밝은 수 drop, 어둠 동안 null
// 판을 어둡게 할 가이드가 열려 있으면 어느 수든 lit
export const nightHold = (state: GameState, guiding = false): NightHold | null => {
  if (!isNightStage(state.stage)) return null
  const beat = nightBeat(state)
  if (beat >= DARK_FROM) return null
  if (guiding && state.stage.guides?.some(({ id }) => DARKENING.has(id))) return 'lit'
  return beat === DARK_FROM - 1 ? 'lit' : beat === DARK_FROM - 2 ? 'keep' : 'drop'
}

const GUIDE_FADE = 0.3

// 판 칸 어둠 세기가 한 수 동안 옮겨 가는 값과 시간
export interface NightBeat {
  from: number // 수 처음 어둠 세기 0~1
  to: number
  seconds: number
  delay: number
  ease: string
}

// 가이드가 보여 줄 박자로 옮긴 판, 어둠 1수 전은 밝은 첫 수, 다리가 사라지거나 눈이 감기는 단계는 첫 어둠 수, 어두운 판처럼 지금 그대로면 null
export const guideNightOf = (game: GameState, guideId: string | undefined): GameState | null => {
  if (guideId === undefined || !isNightStage(game.stage) || isDark(game)) return null
  const beat = nightBeat(game)
  if (DARKENING.has(guideId)) return { ...game, moves: game.moves + DARK_FROM - beat }
  return beat === DARK_FROM - 1 ? { ...game, moves: game.moves - beat } : null
}

// 어둠이 바뀌기 시작하는 때와 걸리는 초, 큐브가 닿는 때가 끝이고 큐브가 제자리인 수는 그 수 연출 전체
// 닿은 뒤 이어지는 불 번짐과 무너짐은 안 기다림, 판 전체를 다시 칠하는 무거운 장면이 길어지는 문제 방지(21-9 36수)
// 눈에 들킨 수는 밝아지는 때가 튕겨 나가기 전이고 어두워지는 때가 튕겨 나가는 동안, 눈이 도는 수는 다 도는 동안
export const nightShift = (
  events: GameEvent[],
  swamp: SwampTime,
  phase: NightPhase,
): { delay: number; seconds: number } => {
  const thrown = throwOf(events)
  if (thrown && phase === 'light') return nightShift(thrown.own, swamp, phase)
  if (thrown) return { delay: thrown.from, seconds: thrown.to - thrown.from }
  const all = durationOf(events, swamp)
  const arrive = swamp.lead + totalSeconds(playerSegments(events)) + swamp.tail
  const hook = hookShotOf(events)
  const dawn = dawnAt(events, arrive, hook)
  const turning = events.some((e) => e.type === 'awoke' && e.turned) ? GAZE.turn : 0
  if (dawn !== null) return { delay: dawn, seconds: Math.max(SKULL.dawn, turning) }
  const walk = hook && walkFrom(events, arrive, hook)
  if (walk !== null) return { delay: walk, seconds: all - walk }
  const end = nightfallAt(events, arrive) ?? arrive
  return { delay: 0, seconds: end > 0 ? Math.min(all, Math.max(end, turning)) : all }
}

// 해골이 걷기를 기다려 어둠이 늦게 걷히는 수
export const isSlowDawn = (game: GameState, events: GameEvent[]) =>
  isLateDawn(events) ||
  (nightBeat(game) === 0 &&
    hookShotOf(events) !== null &&
    events.some((e) => e.type === 'skullWalked'))

// 게임 화면 바탕색과 1수 전 막, 그 수의 움직임 동안 바뀌어 큐브 도착에 맞춰 끝남
export const nightVeils = (prev: GameState | null, game: GameState, events: GameEvent[]) => {
  if (!isNightStage(game.stage)) return null
  const phase = nightPhase(game)
  // 가이드가 닫혀 어둠이 걷히는 때처럼 이동이 없는 바뀜도 짧게 이어 바꿈
  const swamp = swampTime(prev, game)
  // 되돌림과 메움이 있는 수는 이동 뒤에 걷히는 칸 막과 같은 때
  const settle = shadowSeconds(events) > 0
  const { delay, seconds } = settle
    ? { delay: moveSeconds(events, swamp), seconds: SHADOW_SECONDS }
    : events.length > 0
      ? nightShift(events, swamp, phase)
      : { delay: 0, seconds: GUIDE_FADE }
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

export const bridgeShown = (game: GameState) => BRIDGE[nightPhase(game)]

interface NightInput {
  prev: GameState | null
  game: GameState
  events: GameEvent[]
  t: number
  cube: { x: number; y: number; level?: number } // 지금 그려지는 큐브 자리, level은 서 있는 높이
  dropping?: boolean // 다시 시작해 내려앉는 중
  hold?: NightHold // 멈춘 판에서 정한 어둠 그림 상태
}

// 큐브가 지금 가는 구간의 앞뒤 판
interface Leg {
  prev: GameState | null
  game: GameState
  blown: boolean // 폭발에 밀려 가는 동안
}

// 밝아져 다리에서 되돌아가는 수에 큐브가 다리 칸까지 간 때의 판, 아직 어두운 박자
const reachedOf = ({ prev, game, events }: Pick<NightInput, 'prev' | 'game' | 'events'>) => {
  const back = events.find((e) => e.type === 'returned')
  return prev && back?.type === 'returned'
    ? { ...prev, player: back.from, boxes: game.boxes }
    : null
}

// 폭발에 밀리는 수는 터지기를 기다리는 칸까지와 거기서 밀려 가는 두 구간, 그 밖은 한 구간
// 눈에 들킨 수는 들킨 칸까지와 튕겨 나오는 두 구간, 다리에서 되돌아가는 수는 다리 칸까지와 돌아가는 두 구간
const legOf = (
  { prev, game, events }: Pick<NightInput, 'prev' | 'game' | 'events'>,
  swamp: SwampTime,
  elapsed: number,
): Leg => {
  const thrown = prev && throwOf(events)
  if (thrown) {
    const { event, own, rest, from } = thrown
    const inside = { ...game, player: event.from, heights: prev.heights }
    const after = { ...prev, player: event.from }
    return elapsed < from
      ? legOf({ prev, game: inside, events: own }, swamp, elapsed)
      : legOf({ prev: after, game, events: rest }, swamp, restSeconds(events, thrown, elapsed))
  }
  const reached = reachedOf({ prev, game, events })
  if (reached)
    return elapsed < moveSeconds(events, swamp)
      ? { prev, game: reached, blown: false }
      : { prev: reached, game, blown: false }
  const blast = events.find((e) => e.type === 'blasted')
  if (!prev || blast?.type !== 'blasted') return { prev, game, blown: false }
  const at = blastAt(events, blastMove(events, swamp) - swamp.lead, prev.player) ?? 0
  return elapsed - swamp.lead < at
    ? { prev, game: { ...game, player: blast.from, heights: prev.heights }, blown: false }
    : { prev: { ...prev, player: blast.from }, game, blown: true }
}

export interface NightScene {
  field: number // 칸 막 세기 몫, 칸 막은 field × 빛 지도 값
  bridge: number // 그림자 다리 진하기
  leftBridge: number // 이 수에 상자로 메우는 칸에 남은 다리 진하기
  veilOf: (p: Point, h: number) => Veil // 칸 윗면과 옆면 빛 지도, 8x8 또는 고른 값 하나
  settledVeilOf: (settled: number) => (p: Point, h: number) => Veil // 큐브 빛을 출발 칸 0에서 도착 칸 1 사이 어디에 둔 빛 지도
  edgeVeilOf: (edge: number) => (p: Point, h: number) => Veil // 수 처음 0이나 수 끝 1의 빛 지도, 큐브 빛과 불빛 모두 그때 세기, 되돌아가는 수의 끝은 다리 칸까지 간 때
  leg: Leg
  arrived: number // 그 구간에서 큐브가 간 몫 0~1, 1/8로 끊지 않은 값
  sinking: Point[] // 밝아질 때 다리에서 빠져 메우는 상자 칸
  sink: number // 그 상자가 내려간 층 0~1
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
  if (to === 'light' && (hold === 'drop' || (from === 'light' && !hold))) return null

  // 되돌림과 메움이 있는 수는 이동 뒤에 걷힘
  const swamp = swampTime(prev, game)
  const move = moveSeconds(events, swamp)
  const elapsed = t * durationOf(events, swamp)
  const shift = events.length > 0 ? nightShift(events, swamp, to) : { delay: 0, seconds: 0 }
  const p =
    shadowSeconds(events) > 0
      ? shadowProgress(elapsed, move)
      : shift.seconds > 0
        ? clamp01((elapsed - shift.delay) / shift.seconds)
        : t
  const e = to === 'pre' ? p : easeOut(p)
  const mix = (a: number, b: number) => a + (b - a) * e
  const fieldOf = (phase: NightPhase) => (phase === 'dark' ? 1 : 0)

  const lit = from === 'dark' || to === 'dark' || hold === 'lit'
  // 어둠이 걷히는 구간, 해골을 기다려 늦게 걷히는 수는 떠난 칸 빛을 끄는 예외
  const slow = isSlowDawn(game, events)
  const lifting = (ends: Pick<Leg, 'game'>) => nightPhase(ends.game) === 'light' && !slow
  // 어둠이 내리는 수는 떠난 칸 빛 없는 수 끝 빛 배치, 어두워진 뒤 떠난 칸 빛이 늦게 꺼지는 넓은 빛 방지
  // 수 첫 장면은 앞 빛 배치, 빛 지도 바꾸기와 어둠 전환 시작이 한 장면에 겹치는 무거운 장면 방지
  const endLights = from !== 'dark' && to === 'dark' && t > 0
  // 짝 칸으로 건너는 수, 큐브 빛이 도착 칸에 다가갈 때 켜짐
  const warped = events.some((e) => e.type === 'warped')
  const leg = legOf({ prev, game, events }, swamp, elapsed)
  const field = mix(fieldOf(from), fieldOf(to))
  // 불씨를 켜는 수의 새 불빛은 큐브가 닿은 뒤 불꽃이 붙는 몫, 길어진 수에서 불꽃보다 늦게 밝아지는 빛 방지
  const arrive = swamp.lead + totalSeconds(playerSegments(events)) + swamp.tail
  const lighting = events.some((e) => e.type === 'kindled')
    ? clamp01((elapsed - arrive) / FIRE.kindle)
    : t
  const veilFor = (all: NightLight[], edges?: [NightLight[], NightLight[]]) =>
    lit ? veilMap(game, all, edges) : () => ({ top: [1], sides: [1] })
  const edgeLights = (edge: number, ends: Pick<Leg, 'prev' | 'game'>) =>
    lit ? nightLights(ends.prev, ends.game, edge, cube, edge, dropping, lifting(ends), warped) : []
  const legLights = (settled?: number) =>
    nightLights(leg.prev, leg.game, t, cube, settled, dropping, lifting(leg), warped, lighting)
  // 도착 칸 큐브 빛과 새로 붙는 불빛의 세기는 큐브가 닿은 몫, 떠나는 칸 빛은 폭발에 밀려 떠나는 칸만
  const arrivingLights = () => {
    const arrived = snap(cubeArrived(leg.prev, leg.game, cube, warped))
    const fire = leg.blown ? 1 : arrived
    return nightLights(leg.prev, leg.game, 1, cube, arrived, dropping, false, warped, fire).filter(
      (light) => !light.cube || leg.blown || same(light, leg.game.player),
    )
  }

  return {
    field,
    bridge: mix(BRIDGE[from], BRIDGE[to]),
    leftBridge: mix(BRIDGE[from], 0),
    veilOf: veilFor(
      lit ? (endLights ? arrivingLights() : legLights()) : [],
      lit && !endLights && t > 0 && t < 1 ? [edgeLights(0, leg), edgeLights(1, leg)] : undefined,
    ),
    settledVeilOf: (settled) => veilFor(lit ? legLights(settled) : []),
    edgeVeilOf: (edge) =>
      veilFor(edgeLights(edge, { prev, game: reachedOf({ prev, game, events }) ?? game })),
    leg,
    arrived: cubeArrived(leg.prev, leg.game, cube, warped),
    sinking: events.flatMap((ev) => (ev.type === 'shadowFilled' ? [ev.at] : [])),
    sink: easeIn(fallProgress(elapsed, move)),
  }
}
