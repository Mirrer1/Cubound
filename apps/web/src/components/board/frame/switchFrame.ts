import { CUBE, type CubeRoll, cubeAbove } from '../view'
import { clamp01, lerp, smooth } from './curveFrame'
import { landingsOf } from './eyeTimeFrame'
import { hookTouch } from './hookTimeFrame'
import { kegGoneAt } from './kegFrame'
import { boxPath, cellsOf, has, same, segmentsOf } from './pathFrame'
import { elapsedAt, sluicePhase } from './progressFrame'
import {
  NO_SWAMP,
  SWITCH_SECONDS,
  type SwampTime,
  blastMove,
  hookShotOf,
  playerSegments,
  sluiceStart,
  throwOf,
  touchAt,
} from './timeFrame'
import { TILE } from '@/game/iso'
import { barCells, isDoorOpen, isLiftRaised } from '@/game/rules'
import type { Direction, Entity, GameEvent, GameState, Point, Stage } from '@/game/types'

// cells 중 한 칸이 pressed 상태가 되는 시각, 이 이동에서 닿지 않는 칸뿐이면 null
const barMemo = new WeakMap<GameState, Set<string>>()

const barCellsOf = (state: GameState) => {
  const known = barMemo.get(state)
  if (known) return known
  const cells = new Set(state.bars.flatMap((bar) => barCells(bar).map((c) => `${c.x},${c.y}`)))
  barMemo.set(state, cells)
  return cells
}

const releasedAt = (events: GameEvent[], p: Point, swamp: SwampTime) =>
  touchAt(events, p).leave ?? kegGoneAt(events, p, blastMove(events, swamp) - swamp.lead)

const pressedAt = (events: GameEvent[], cells: Point[], pressed: boolean, swamp: SwampTime) => {
  const hook = hookShotOf(events)
  const times = cells
    .map((p) => {
      const at = pressed ? touchAt(events, p).arrive : releasedAt(events, p, swamp)
      const pulled = hook && hookTouch(hook, p)[pressed ? 'arrive' : 'leave']
      // 끌려온 것이 바꾼 문은 모두 앉은 때
      return hook && at !== null && at === pulled ? hook.times.seated : at
    })
    .filter((at): at is number => at !== null)

  if (times.length === 0) return null
  // 끌려간 것이 스위치를 늦게 놓는 수는 마지막에 놓인 때
  return hook && !pressed ? Math.max(...times) : Math.min(...times)
}

// 스위치와 엮인 문과 발판의 진행도 0~1, 눌림이 바뀌지 않는 이동은 이동 전체
export const switchProgress = (
  events: GameEvent[],
  cells: Point[],
  pressed: boolean,
  t: number,
  swamp: SwampTime = NO_SWAMP,
) => {
  const at = pressedAt(events, cells, pressed, swamp)
  return at === null
    ? t
    : smooth(Math.min(1, Math.max(0, (elapsedAt(events, swamp, t) - at) / SWITCH_SECONDS)))
}

// 스위치 자신이 눌리고 풀리는 짧은 시간, 닿아서 생기는 일
const PRESS_SECONDS = 0.06

// 접촉이 바뀌는 순간에 맞춘 스위치, 눌림의 끝은 닿는 때, 풀림의 시작은 떠나는 때
export const pressProgress = (
  events: GameEvent[],
  p: Point,
  pressed: boolean,
  t: number,
  swamp: SwampTime = NO_SWAMP,
) => {
  const at = pressed ? touchAt(events, p).arrive : releasedAt(events, p, swamp)
  if (at === null) return t

  const start = pressed ? at - PRESS_SECONDS : at
  return Math.min(1, Math.max(0, (elapsedAt(events, swamp, t) - start) / PRESS_SECONDS))
}

// 미끄러져 지나가는 칸의 스위치가 눌렸다 돌아오는 정도 0~1, 앞뒤 반 칸씩 걸치는 시간
// 이 이동에서 걸어 들어와 바로 미끄러져 나가는 출발 칸 포함
export const passDip = (events: GameEvent[], p: Point, t: number, swamp: SwampTime = NO_SWAMP) => {
  const now = elapsedAt(events, swamp, t)
  let dip = 0
  for (const segments of [playerSegments(events), segmentsOf(boxPath(events))]) {
    let start = 0
    let arrived = false
    for (const { event, seconds, wait } of segments) {
      const cells = cellsOf(event)
      const step = Math.abs(p.x - event.from.x) + Math.abs(p.y - event.from.y)
      const dx = Math.sign(event.to.x - event.from.x)
      const dy = Math.sign(event.to.y - event.from.y)
      const passing =
        event.type === 'slid' &&
        !wait &&
        (step > 0 || arrived) &&
        step < cells &&
        same(p, { x: event.from.x + dx * step, y: event.from.y + dy * step })
      if (passing) {
        const cell = seconds / cells
        const u = (now - start - cell * (step - 1)) / (cell * 2)
        if (u > 0 && u < 1) dip = Math.max(dip, Math.sin(Math.PI * u))
      }
      start += seconds
      arrived = !wait && same(event.to, p)
    }
  }
  return dip
}

// 튕기는 큐브가 닿은 스위치가 닿기 전부터 떠난 뒤까지 꿈틀하는 초
const THROWN_DIP = { before: 0.1, after: 0.12 }

// 밟았거나 되짚으며 내려앉은 스위치가 눌렸다 올라오는 몫 0~1, 떠났다 돌아온 스위치가 올라왔다 눌리는 몫은 음수
export const thrownDip = (events: GameEvent[], p: Point, t: number) => {
  const thrown = throwOf(events)
  if (!thrown) return 0
  const { event, own, from, to } = thrown
  const { arrive, leave } = touchAt(own, p)
  const now = elapsedAt(events, NO_SWAMP, t)
  const bump = (start: number, end: number) =>
    Math.sin(Math.PI * clamp01((now - start) / (end - start)))
  if (same(event.from, p) && arrive !== null)
    return bump(arrive - THROWN_DIP.before, from + THROWN_DIP.after)
  if (same(event.to, p) && leave !== null) return -bump(leave + PRESS_SECONDS, to - 0.02)
  const landing = landingsOf(thrown).find((q) => same(q, p))
  return landing ? bump(landing.at - THROWN_DIP.before, landing.at + THROWN_DIP.after) : 0
}

export const switchCells = (stage: Stage, target: string): Point[] =>
  stage.entities.filter((e) => e.type === 'switch' && e.target === target)

type Lift = Extract<Entity, { type: 'lift' }>

// 막대가 함께 얹힌 발판들의 스위치 칸, 막대가 없으면 그 발판의 스위치 칸
const liftSwitchCells = (game: GameState, lift: Lift) => {
  const bar = game.bars.find((b) => barCells(b).some((c) => same(c, lift)))
  const ids = bar
    ? game.stage.entities
        .filter((e): e is Lift => e.type === 'lift' && barCells(bar).some((c) => same(c, e)))
        .map((e) => e.id)
    : [lift.id]
  return ids.flatMap((id) => switchCells(game.stage, id))
}

// 그 칸의 발판이 오르내리는 진행도, 물이 바뀌는 수는 수면 진행도, 발판 칸이 아니면 이동 전체
export const ridePhase = (
  game: GameState,
  events: GameEvent[],
  p: Point,
  t: number,
  swamp: SwampTime,
) => {
  if (sluiceStart(events) !== null) return sluicePhase(events, t, swamp).level
  const lift = game.stage.entities.find((e): e is Lift => e.type === 'lift' && same(e, p))
  return lift === undefined
    ? t
    : switchProgress(events, liftSwitchCells(game, lift), isLiftRaised(game, lift.id), t, swamp)
}

export interface SwitchLook {
  entity: 'switch' | 'door' | null
  switchDepth: number
  doorDepth: number
  lift: boolean
  warp: boolean
  overCube: boolean // 큐브 다음에 그리는 문, 큐브가 이 칸에서 화면 뒤로 떠나며 솟는 경우
  cubeHole: string // 문을 그릴 영역, 문 윗면 위로 나온 큐브 몸 자리는 구멍
  cubeShift: string // 큐브 그림과 같은 변형
}

interface SwitchScene {
  before: GameState
  moving: boolean
  dropping: boolean
  progress: number
  home: boolean
  cube: { cell: Point; x: number; y: number; direction: Direction; angle: number; lift: number }
  cubeLevel: number
  cubeSink: number
  cubeSquash: string
  bar: { roll: CubeRoll | null }
}

interface SwitchView {
  stage: Stage
  game: GameState
  events: GameEvent[]
  t: number
  swampSeconds: SwampTime
  back: number
}

export const switchLookOf = (
  scene: SwitchScene,
  { stage, game, events, t, swampSeconds, back }: SwitchView,
) => {
  // 문과 발판이 움직이기 시작하는 때, 스위치가 눌리거나 풀린 때
  const linkedPhase = (cells: Point[], pressed: boolean) =>
    scene.dropping
      ? back
      : scene.moving
        ? switchProgress(events, cells, pressed, t, swampSeconds)
        : 1

  const cubeShift = `translate(0 ${scene.cubeSink - scene.cube.lift}) ${scene.cubeSquash}`
  // 문 윗면 위로 나온 큐브 몸을 비운 문 영역, 높이 기준은 큐브 그림 변형 전 자리
  const holeAt = (top: number) => {
    const outline = cubeAbove(
      scene.cube.x,
      scene.cube.y,
      scene.cubeLevel,
      scene.cube.direction,
      scene.cube.angle,
      scene.bar.roll,
      top + (scene.cubeSink - scene.cube.lift) / TILE.height,
    )
    return `M-9999,-9999h19998v19998h-19998Z${outline ? ` M${outline}Z` : ''}`
  }

  const isHeld = (state: GameState, p: Point) =>
    has(state.boxes, p) ||
    has(state.stones, p) ||
    has(state.kegs, p) ||
    has(state.skulls, p) ||
    barCellsOf(state).has(`${p.x},${p.y}`)
  const entered = throwOf(events)?.event.from
  // 튕겨 나온 큐브의 스위치에 딸린 문이 내려갔다 돌아오는 몫, 혼자 열어 둔 문이 올라왔다 돌아오는 몫은 음수
  const thrownDoorDip = (id: string) => {
    const cells = switchCells(stage, id)
    const dip = cells.map((p) => thrownDip(events, p, t)).find((v) => v !== 0) ?? 0
    const isOpen = isDoorOpen(game, id)
    if (isOpen !== isDoorOpen(scene.before, id) || isOpen !== dip < 0) return 0
    const doors = stage.entities.filter((e) => e.type === 'door' && e.id === id)
    const isKept = (p: Point) => isHeld(game, p) || (entered && same(entered, p))
    return isOpen && [...cells, ...doors].some(isKept) ? 0 : dip
  }

  return (cell: { p: Point; h: number }): { raised: number; device: SwitchLook } => {
    const entity = stage.entities.find((e) => same(e, cell.p))
    const pressed = (state: GameState) => same(state.player, cell.p) || isHeld(state, cell.p)
    const doorDepth = (state: GameState) =>
      entity?.type === 'door' && isDoorOpen(state, entity.id) ? 0 : TILE.layer
    // 상자가 얹힌 칸도 찾도록 entity와 따로 보는 발판
    const lift = stage.entities.find((e): e is Lift => e.type === 'lift' && same(e, cell.p))
    const liftLevel = (state: GameState) =>
      lift !== undefined && isLiftRaised(state, lift.id) ? 1 : 0
    const warp = stage.entities.find(
      (e): e is Extract<Entity, { type: 'warp' }> => e.type === 'warp' && same(e, cell.p),
    )
    const liftPhase =
      lift === undefined ? 1 : linkedPhase(liftSwitchCells(game, lift), isLiftRaised(game, lift.id))
    const switchPhase =
      entity?.type === 'switch' && scene.dropping
        ? back
        : entity?.type === 'switch' && scene.moving
          ? pressProgress(events, cell.p, pressed(game), t, swampSeconds)
          : scene.progress
    // 밀려난 물건이 누르던 스위치는 꿈틀 대신 큐브가 튕겨 나갈 때 한 번 오르기
    const isKept = pressed(scene.before) === pressed(game) || !(entered && same(entered, cell.p))
    const passing =
      entity?.type === 'switch' && scene.moving
        ? passDip(events, cell.p, t, swampSeconds) + (isKept ? thrownDip(events, cell.p, t) : 0)
        : 0
    const doorDip =
      entity?.type === 'door' && scene.moving
        ? Math.max(
            0,
            ...switchCells(stage, entity.id).map((p) => passDip(events, p, t, swampSeconds)),
          ) + thrownDoorDip(entity.id)
        : 0
    const doorPhase =
      entity?.type === 'door'
        ? linkedPhase([...switchCells(stage, entity.id), cell.p], isDoorOpen(game, entity.id))
        : scene.progress
    const raised = lerp(liftLevel(scene.before), liftLevel(game), liftPhase)

    const kind = entity?.type === 'switch' || entity?.type === 'door' ? entity.type : null
    // 스위치와 문이 없는 칸은 그리지 않는 깊이라 고정값, 큐브가 지나는 칸이 매 프레임 바뀐 칸으로 잡히는 탓
    if (kind === null)
      return {
        raised,
        device: {
          entity: null,
          switchDepth: 0,
          doorDepth: 0,
          lift: lift !== undefined,
          warp: warp !== undefined,
          overCube: false,
          cubeHole: '',
          cubeShift: '',
        },
      }

    // 지나치는 스위치에 딸린 문은 한 층의 4분의 1
    const depth =
      lerp(doorDepth(scene.before), doorDepth(game), doorPhase) - (TILE.layer / 4) * doorDip
    const overCube =
      kind === 'door' &&
      depth > 0 &&
      !scene.home &&
      same(scene.cube.cell, cell.p) &&
      scene.cube.x + scene.cube.y < cell.p.x + cell.p.y

    return {
      raised,
      device: {
        entity: kind,
        // 미끄러져 지나칠 때는 눌림 깊이의 절반
        switchDepth:
          lerp(pressed(scene.before) ? 2 : 9, pressed(game) ? 2 : 9, switchPhase) - 3.5 * passing,
        doorDepth: depth,
        lift: lift !== undefined,
        warp: warp !== undefined,
        overCube,
        cubeHole: overCube ? holeAt(cell.h * CUBE + depth / TILE.height) : '',
        cubeShift: overCube ? cubeShift : '',
      },
    }
  }
}
