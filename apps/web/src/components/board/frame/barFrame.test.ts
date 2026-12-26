import { describe, expect, it } from 'vitest'

import { AIM, BAR, BAR_HEIGHT } from '../view'
import {
  FORGE,
  SINK_SECONDS,
  TURN_SECONDS,
  barEnd,
  barKeys,
  barScene,
  barTouchAt,
  barsAt,
  forgeStart,
  restPose,
  shoveClock,
  shoveSegments,
} from './barFrame'
import { NO_CHAIN } from './curveFrame'
import type { HookShot } from './hookTimeFrame'
import { kegScene } from './kegFrame'
import { SECONDS } from './pathFrame'
import { carved, hookShot, onLine } from './testStages'
import { TILE } from '@/game/iso'
import { createState, move } from '@/game/rules'
import type { Bar, Direction, Entity, GameEvent, GameState, Point, Stage } from '@/game/types'

const FLAT: Stage = {
  version: 1,
  id: 'test-bar',
  heights: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 4, y: 2 },
  entities: [{ type: 'bar', x: 1, y: 1, axis: 'x' }],
}

const PIT_ROW = [
  [0, 0, 0, 0, 0],
  [0, -1, -1, 0, 0],
  [0, 0, 0, 0, 0],
]

const stateOf = (more: Partial<Stage> = {}, entities: Entity[] = FLAT.entities) =>
  createState({ ...FLAT, ...more, entities })

interface More {
  prevEvents?: GameEvent[]
  t?: number
  cube?: Point
  dropping?: boolean
  ride?: number
  sinkAt?: (x: number, y: number) => number
  hook?: HookShot
}

const sceneAt = (
  before: GameState,
  game: GameState,
  events: GameEvent[],
  elapsed: number,
  more: More = {},
) =>
  barScene({
    before,
    game,
    events,
    prevEvents: more.prevEvents ?? [],
    moving: true,
    dropping: more.dropping ?? false,
    t: more.t ?? 0.5,
    elapsed,
    chain: NO_CHAIN,
    ashed: [],
    keg: kegScene({
      before,
      game,
      events,
      moving: true,
      dropping: more.dropping ?? false,
      t: more.t ?? 0.5,
      elapsed,
      move: SECONDS.pushed,
      stepT: 0.5,
    }),
    stepT: 0.5,
    ride: () => more.ride ?? 0.5,
    cube: more.cube ?? game.player,
    sinkAt: more.sinkAt,
    hook: more.hook,
  })

// 막대 면 중 화면에서 가장 높은 점
const topOf = (scene: ReturnType<typeof barScene>) =>
  Math.min(
    ...scene.draws[0].pieces.flatMap((p) =>
      p.faces.flatMap((f) => f.points.split(' ').map((q) => Number(q.split(',')[1]))),
    ),
  )

describe('barTouchAt', () => {
  it('밀린 막대는 밀림이 끝날 때 새 칸에 닿고 밀림이 시작할 때 옛 칸을 떠난다', () => {
    const before = stateOf()
    const { events } = move(before, 'right')

    expect(barTouchAt(events, { x: 3, y: 1 })).toEqual({ arrive: SECONDS.pushed, leave: null })
    expect(barTouchAt(events, { x: 1, y: 1 })).toEqual({ arrive: null, leave: 0 })
    expect(barTouchAt(events, { x: 2, y: 1 })).toEqual({ arrive: null, leave: null })
  })
})

describe('restPose', () => {
  it('땅에 누운 막대는 두 칸 가운데에 받침 길이 1.64로 수평', () => {
    const game = stateOf()
    expect(restPose(game, game.bars[0])).toMatchObject({
      x: 1.5,
      y: 1,
      angle: 0,
      z: 0,
      sag: null,
    })
    expect(restPose(game, game.bars[0]).length).toBeCloseTo(1.64)
  })

  it('한 칸만 구덩이 위면 구덩이 쪽 끝이 두 칸 경계에서 처진다', () => {
    const game = stateOf({
      heights: [
        [0, 0, 0, 0, 0],
        [0, 0, -1, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    })
    expect(restPose(game, game.bars[0]).sag).toEqual({ at: 0, angle: BAR.sag })
  })

  it('한 칸만 낮은 땅 위면 낮은 쪽 받침 끝이 그 땅에 닿게 처진다', () => {
    const game = stateOf({
      heights: [
        [1, 1, 1, 1, 1],
        [1, 0, 1, 1, 1],
        [1, 1, 1, 1, 1],
      ],
    })
    const pose = restPose(game, { ...game.bars[0], level: 1 })
    const sag = pose.sag ?? { at: 0, angle: 0 }
    const tip = Math.abs(-pose.length / 2 - sag.at) * TILE.height

    expect(sag.angle).toBeLessThan(-BAR.sag)
    expect(tip * Math.sin(-sag.angle)).toBeCloseTo(TILE.layer)
  })

  it('떠 있는 쪽이 구덩이면 정한 처짐 각이다', () => {
    const game = stateOf({
      heights: [
        [1, 1, 1, 1, 1],
        [1, -1, 1, 1, 1],
        [1, 1, 1, 1, 1],
      ],
    })
    expect(restPose(game, { ...game.bars[0], level: 1 }).sag?.angle).toBe(-BAR.sag)
  })

  it('두 칸 다 구덩이 위면 윗면이 바닥 높이인 수평 다리', () => {
    const game = stateOf({ heights: PIT_ROW })
    expect(restPose(game, { ...game.bars[0], level: 0 })).toMatchObject({
      length: 2,
      inset: 0,
      z: -BAR_HEIGHT,
      sag: null,
    })
  })
})

describe('barScene', () => {
  it('길이 방향으로 밀면 상자 밀기 시간 동안 한 칸 미끄러진다', () => {
    const before = stateOf()
    const { state, events } = move(before, 'right')
    expect(barEnd(events)).toBeCloseTo(SECONDS.pushed)
    expect(barKeys(sceneAt(before, state, events, 0))).toBe('1-1 2-1')
    expect(barKeys(sceneAt(before, state, events, SECONDS.pushed))).toBe('2-1 3-1')
    expect(barsAt(sceneAt(before, state, events, SECONDS.pushed), { x: 3, y: 1 })).toHaveLength(1)
  })

  it('끝을 옆에서 밀면 반대쪽 끝을 축으로 돌고 도는 동안은 축 쪽 조각을 축 칸에 그린다', () => {
    const before = createState({ ...FLAT, start: { x: 2, y: 2 } })
    const { state, events } = move(before, 'up')
    const keysAt = (s: number) => barKeys(sceneAt(before, state, events, s))
    expect(keysAt(0)).toBe('1-1 2-1')
    expect(barKeys(sceneAt(state, state, [], 0))).toBe('1-0 1-1')
    // 돌기 동안은 축 칸과 나머지 조각이 걸친 가장 앞 칸, 큐브가 그 앞
    expect(keysAt(TURN_SECONDS / 2)).toBe('1-1 2-1')
  })

  it('두 칸 구덩이 위로 밀면 밀림을 마친 뒤 바닥 높이까지 내려앉아 다리가 된다', () => {
    const before = stateOf(
      {
        heights: [
          [0, 0, 0, 0, 0],
          [0, 0, -1, -1, 0],
          [0, 0, 0, 0, 0],
        ],
      },
      [{ type: 'bar', x: 1, y: 1, axis: 'x' }],
    )
    const { state, events } = move(before, 'right')
    const flat = stateOf()
    const slid = move(flat, 'right')
    const drop = (s: number) =>
      topOf(sceneAt(before, state, events, s)) - topOf(sceneAt(flat, slid.state, slid.events, s))
    // 밀리는 동안은 바닥 위, 다 밀린 뒤 내려앉음
    expect(Math.abs(drop(SECONDS.pushed * 0.4))).toBeLessThan(3)
    expect(drop(SECONDS.pushed)).toBeLessThan(0)
    const settled = SECONDS.pushed + SINK_SECONDS
    expect(topOf(sceneAt(before, state, events, settled))).toBeCloseTo(
      topOf(sceneAt(state, state, [], 0)),
    )
    expect(drop(settled)).toBeGreaterThan(0)
  })

  it('돌아 다리가 된 막대는 내려앉는 동안에도 막대가 걸친 칸에만 그린다', () => {
    const before = createState({
      ...FLAT,
      heights: PIT_ROW,
      start: { x: 0, y: 0 },
      entities: [{ type: 'bar', x: 1, y: 0, axis: 'y' }],
    })
    const { state, events } = move(before, 'right')

    expect(events).toContainEqual(expect.objectContaining({ type: 'barPushed', bridge: true }))
    for (const k of [0, 0.5, 1])
      expect(barKeys(sceneAt(before, state, events, TURN_SECONDS + SINK_SECONDS * k))).toBe(
        '1-1 2-1',
      )
  })

  it('처진 쪽이 반대로 바뀌는 밀기는 멈춘 모습에서 바로 이어진다', () => {
    const before = stateOf({
      heights: [
        [1, 1, 1, 1, 1],
        [1, 1, 0, 1, 1],
        [1, 1, 1, 1, 1],
      ],
    })
    const { state, events } = move(before, 'right')
    const pushed = events.find((e) => e.type === 'barPushed')
    expect(pushed?.type === 'barPushed' && pushed.tip).toBe(true)
    const faces = (scene: ReturnType<typeof barScene>) =>
      scene.draws[0].pieces.flatMap((p) => p.faces.map((f) => f.points)).join(' ')
    expect(faces(sceneAt(before, state, events, 0))).toBe(faces(sceneAt(before, before, [], 0)))
  })

  it('낮은 땅에 닿게 처진 막대가 돌며 떨어지면 닿은 끝은 땅에 붙어 있다', () => {
    const before = createState({
      ...FLAT,
      heights: [
        [1, 1, 1, 1, 1],
        [1, 1, 0, 1, 1],
        [1, 1, 0, 1, 1],
      ],
      start: { x: 1, y: 0 },
      entities: [{ type: 'bar', x: 1, y: 1, axis: 'x' }],
    })
    const { state, events } = move(before, 'down')
    const pushed = events.find((e) => e.type === 'barPushed')
    expect(pushed?.type === 'barPushed' && pushed.pivot !== null && pushed.to.level).toBe(0)
    const bottom = (s: number) =>
      Math.max(
        ...sceneAt(before, state, events, s).draws[0].pieces.flatMap((p) =>
          p.faces.flatMap((f) => f.points.split(' ').map((q) => Number(q.split(',')[1]))),
        ),
      )
    const rest = bottom(0)
    for (const k of [0.1, 0.2, 0.3, 0.4]) {
      expect(bottom(SECONDS.fell * k)).toBeGreaterThanOrEqual(rest - 0.5)
    }
    const fall = (s: number) => sceneAt(before, state, events, s).draws[0].fall
    expect(fall(0)).toEqual({ level: 1, p: 0 })
    expect(fall(SECONDS.fell * 0.3)?.p).toBeLessThan(0.5)
    expect(fall(10)).toEqual({ level: 1, p: 1 })
  })

  it('높이가 그대로인 밀기는 내려앉는 몫 없음', () => {
    const before = stateOf()
    const { state, events } = move(before, 'right')
    expect(sceneAt(before, state, events, 0.1).draws[0].fall).toBeNull()
  })

  it('크게 처져 한 덩이로 그린 막대는 먼저 그려지는 앞 칸 모양만큼 비운다', () => {
    const made = createState({
      ...FLAT,
      heights: [
        [1, 1, 1],
        [1, 0, 1],
        [1, 1, 1],
      ],
      start: { x: 0, y: 0 },
      goal: { x: 2, y: 2 },
      entities: [{ type: 'bar', x: 1, y: 1, axis: 'y' }],
    })
    const game = { ...made, bars: [{ ...made.bars[0], level: 1 }] }
    const [held] = barsAt(sceneAt(game, game, [], 0), { x: 1, y: 2 })
    expect(held.piece.covers?.length).toBeGreaterThan(0)
    const flat = stateOf()
    expect(sceneAt(flat, flat, [], 0).draws[0].pieces.every((p) => !p.covers)).toBe(true)
  })

  it('막혀서 못 돌면 끝이 들렸다 제자리로 돌아온다', () => {
    const before = createState({
      ...FLAT,
      start: { x: 2, y: 2 },
      entities: [...FLAT.entities, { type: 'box', x: 2, y: 0 }],
    })
    const { state, events } = move(before, 'up')
    expect(events[0].type).toBe('blocked')
    const at = (s: number) =>
      sceneAt(before, state, events, s).draws[0].pieces.map((p) => p.faces[0].points)
    expect(at(SECONDS.blocked / 2)).not.toEqual(at(0))
    expect(at(SECONDS.blocked)).toEqual(at(0))
  })

  it('다리에 올라서는 동안 큐브와 다리가 함께 가라앉고 다리 위에서는 그 깊이를 유지한다', () => {
    const pit = stateOf({ heights: PIT_ROW })
    const game = { ...pit, bars: [{ ...pit.bars[0], level: 0 }] }
    const events: GameEvent[] = [{ type: 'moved', from: { x: 0, y: 1 }, to: { x: 1, y: 1 } }]
    expect(sceneAt(game, game, events, 0, { cube: { x: 0, y: 1 } }).roll).toBeNull()
    const scene = sceneAt(game, game, events, 0.18, { cube: { x: 3 / 4, y: 1 } })
    expect(scene.roll?.dip).toBeGreaterThan(0.75)
    expect(scene.roll?.dip).toBeLessThan(1.5)
    expect(scene.roll?.angle).toBe(0)
    expect(scene.roll?.z).toBe(-BAR_HEIGHT / 2)
    expect(sceneAt(game, game, events, 0.24, { cube: { x: 1, y: 1 } }).roll?.dip).toBeCloseTo(1.5)
  })

  it('재시작하면 돌았던 막대는 놓인 자리에서 옅어지고 처음 자리에서 차오른다', () => {
    const game = stateOf()
    const before = { ...game, bars: [{ ...game.bars[0], dir: 'up' as const }] }
    const scene = sceneAt(before, game, [], 0, { dropping: true, t: 0 })
    expect(scene.draws.map((d) => d.opacity)).toEqual([1, 0])
  })
})

describe('달군 쇠', () => {
  const FORGED: Stage = {
    ...FLAT,
    heights: [[0, 0, 0, 0, 0, 0]],
    fire: ['#.....'],
    start: { x: 4, y: 0 },
    goal: { x: 5, y: 0 },
    entities: [{ type: 'bar', x: 2, y: 0, axis: 'x' }],
    rules: { forge: true },
  }
  const forged = () => {
    const before = { ...createState(FORGED), burning: [{ x: 0, y: 0 }] }
    return { before, ...move(before, 'left') }
  }

  it('불에 닿으면 이동 뒤 숯불빛이 스미고 한 칸 늘어나는 시간이 붙는다', () => {
    const { events } = forged()
    expect(events.some((e) => e.type === 'barStretched')).toBe(true)
    const start = forgeStart(events) ?? 0
    expect(start).toBeCloseTo(SECONDS.pushed)
    expect(barEnd(events)).toBeCloseTo(start + FORGE.heat + FORGE.grow)
  })

  it('늘어난 수가 끝나도 달궈진 채이고 다음 수에 걸쳐 식는다', () => {
    const { before, state, events } = forged()
    expect(sceneAt(before, state, events, 0).draws[0].heat).toBe(0)
    expect(sceneAt(before, state, events, barEnd(events)).draws[0].heat).toBe(1)
    const later = sceneAt(state, state, [], 0, { prevEvents: events, t: 0.5 })
    expect(later.draws[0].heat).toBeCloseTo(0.5)
  })

  it('밀려나는 큐브와 상자는 늘어나는 동안 같이 밀린다', () => {
    const stretched: GameEvent = {
      type: 'barStretched',
      bar: 0,
      at: { x: 3, y: 0 },
      shoved: { subject: 'player', from: { x: 3, y: 0 }, to: { x: 4, y: 0 } },
    }
    const events: GameEvent[] = [
      { type: 'moved', from: { x: 4, y: 0 }, to: { x: 3, y: 0 } },
      { type: 'barHeated', bar: 0, end: 'head' },
      stretched,
      { type: 'moved', from: { x: 3, y: 0 }, to: { x: 4, y: 0 } },
    ]
    const segments = shoveSegments(events, [])
    expect(segments.map((s) => s.wait ?? false)).toEqual([false, true, false])
    expect(segments[0].seconds + segments[1].seconds).toBeCloseTo(SECONDS.moved + FORGE.heat)
    expect(segments[2].seconds).toBe(FORGE.grow)

    const boxed = events.map((e) =>
      e === stretched
        ? { ...stretched, shoved: { ...stretched.shoved!, subject: 'box' as const } }
        : e,
    )
    expect(shoveClock(boxed, SECONDS.moved)).toBe(0)
    expect(shoveClock(boxed, SECONDS.moved + FORGE.heat + FORGE.grow)).toBeCloseTo(SECONDS.pushed)
    expect(shoveClock(events, 0.1)).toBe(0.1)
  })
})

describe('barScene', () => {
  it('발판에 실린 막대는 발판이 오르는 진행도를 따라 오른다', () => {
    const lifted = createState({
      version: 1,
      id: 'test-bar-lifts',
      heights: [
        [1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1],
      ],
      start: { x: 2, y: 2 },
      goal: { x: 5, y: 0 },
      entities: [
        { type: 'bar', x: 2, y: 0, axis: 'x' },
        { type: 'lift', x: 2, y: 0, id: 'a' },
        { type: 'lift', x: 3, y: 0, id: 'b' },
        { type: 'switch', x: 0, y: 2, target: 'a' },
        { type: 'switch', x: 5, y: 2, target: 'b' },
        { type: 'box', x: 1, y: 2 },
        { type: 'box', x: 4, y: 2 },
      ],
    })
    const before = (['left', 'right', 'right'] as const).reduce((s, d) => move(s, d).state, lifted)
    const { state, events } = move(before, 'right')
    const still = (game: GameState) => topOf(sceneAt(game, game, [], 0, { t: 1 }))

    expect(topOf(sceneAt(before, state, events, 0.1, { ride: 0 }))).toBeCloseTo(still(before))
    expect(topOf(sceneAt(before, state, events, 0.1, { ride: 1 }))).toBeCloseTo(still(state))
  })
})

describe('barScene 축 칸이 앞인 돌기', () => {
  it('뒤쪽으로 도는 끝은 축 칸이 아니라 끝이 지나는 칸 차례에 그린다', () => {
    const before = stateOf({ start: { x: 2, y: 0 } }, [{ type: 'bar', x: 1, y: 0, axis: 'y' }])
    const { events, state } = move(before, 'left')
    const pivot = { x: 1, y: 1 }

    expect(events).toContainEqual(expect.objectContaining({ type: 'barPushed', pivot }))
    for (const elapsed of [0.02, TURN_SECONDS / 2]) {
      const cells = sceneAt(before, state, events, elapsed).draws[0].pieces.map((p) => p.cell)
      expect(cells.some((c) => c.x + c.y < pivot.x + pivot.y)).toBe(true)
    }
  })

  it('앞쪽으로 밀려 도는 끝은 큐브가 들어서는 칸보다 뒤에 그린다', () => {
    const before = stateOf({ start: { x: 0, y: 0 } }, [{ type: 'bar', x: 1, y: 0, axis: 'y' }])
    const { events, state } = move(before, 'right')

    expect(state.player).toEqual({ x: 1, y: 0 })
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'barPushed', pivot: { x: 1, y: 1 } }),
    )
    for (const elapsed of [0.02, TURN_SECONDS / 2]) {
      const cells = sceneAt(before, state, events, elapsed).draws[0].pieces.map((p) => p.cell)
      expect(cells).not.toContainEqual(state.player)
    }
  })
})

describe('barScene 무너지는 칸', () => {
  it('내려앉은 칸에 걸친 막대는 이음매가 비치지 않게 앞 칸 한 덩이로 그린다', () => {
    const state = stateOf()
    const sinkAt = () => 8
    expect(barKeys(sceneAt(state, state, [], 0, { sinkAt }))).toBe('2-1')
    expect(barKeys(sceneAt(state, state, [], 0))).toBe('1-1 2-1')
  })

  it('내려앉은 칸에서 도는 막대도 한 덩이로 그린다', () => {
    const before = createState({ ...FLAT, start: { x: 2, y: 2 } })
    const { state, events } = move(before, 'up')
    const sinkAt = () => 8
    const keys = barKeys(sceneAt(before, state, events, TURN_SECONDS / 2, { sinkAt }))
    expect(keys.split(' ')).toHaveLength(1)
  })
})

describe('barScene 화약통', () => {
  it('폭발로 밑 칸이 깎이는 동안은 한 덩이로 그린다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1],
        [0, 0, 0, 0, 0],
      ],
      fire: ['#....', '.....', '.....'],
      start: { x: 4, y: 2 },
      entities: [
        { type: 'bar', x: 1, y: 1, axis: 'x' },
        { type: 'keg', x: 1, y: 0 },
        { type: 'keg', x: 2, y: 0 },
      ],
    }
    const before = { ...createState(stage), burning: [{ x: 0, y: 0 }] }
    const { state, events } = move(before, 'left')
    expect(state.bars[0].level).toBe(0)
    const keys = Array.from({ length: 40 }, (_, i) =>
      barKeys(sceneAt(before, state, events, i * 0.05)),
    )
    expect(keys.some((k) => k.split(' ').length === 1)).toBe(true)
  })

  it('연쇄로 두 끝 칸이 차례로 깎이는 동안 먼저 깎인 쪽으로 기운다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1],
        [0, 0, 0, 0, 0],
      ],
      fire: ['#....', '.....', '.....'],
      start: { x: 4, y: 2 },
      entities: [
        { type: 'bar', x: 1, y: 1, axis: 'x' },
        { type: 'keg', x: 1, y: 0 },
        { type: 'keg', x: 2, y: 0 },
      ],
    }
    const before = { ...createState(stage), burning: [{ x: 0, y: 0 }] }
    const { state, events } = move(before, 'left')
    // 화면 왼쪽 끝 점과 오른쪽 끝 점의 높이 차
    const slopeAt = (s: number) => {
      const points = sceneAt(before, state, events, s).draws[0].pieces.flatMap((p) =>
        p.faces.flatMap((f) => f.points.split(' ').map((q) => q.split(',').map(Number))),
      )
      const xs = points.map(([x]) => x)
      const yAt = (x: number) =>
        Math.max(...points.filter(([px]) => Math.abs(px - x) < 0.01).map(([, y]) => y))
      return yAt(Math.max(...xs)) - yAt(Math.min(...xs))
    }
    const flat = slopeAt(0)
    const slopes = Array.from({ length: 40 }, (_, i) => slopeAt(i * 0.05))
    expect(slopes.some((s) => s < flat - 1)).toBe(true)
    expect(slopes[slopes.length - 1]).toBeCloseTo(flat)
  })
})

describe('barScene 갈고리에 끌려오는 막대', () => {
  const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']
  // 줄 위 cells칸이 가운데나 가까운 끝인 막대
  const across = (direction: Direction, cells: number): Bar => {
    const flat = direction === 'right' || direction === 'left'
    const p = onLine(direction, cells)
    return {
      ...(flat ? { x: p.x, y: p.y - 1 } : { x: p.x - 1, y: p.y }),
      dir: flat ? 'down' : 'right',
      length: 3,
      level: 0,
      heat: null,
    }
  }
  const along = (direction: Direction, cells: number): Bar => ({
    ...onLine(direction, cells),
    dir: direction,
    length: 2,
    level: 0,
    heat: null,
  })

  const pulled = (
    direction: Direction,
    bar: Bar,
    stage: Partial<Stage> = {},
    boxes: Point[] = [],
  ) => {
    const { prev, game, events, event, times } = hookShot(direction, { bars: [bar], boxes }, stage)
    const at = (now: number, sinkAt?: More['sinkAt']) =>
      sceneAt(prev, game, events, now, { hook: { event, times }, sinkAt }).draws[0]
    return { game, times, at, still: restPose(game, game.bars[0]) }
  }
  const cellsOf = (draw: ReturnType<ReturnType<typeof pulled>['at']>) =>
    draw.pieces.map((piece) => `${piece.cell.x}-${piece.cell.y}`).sort()

  it.each(DIRECTIONS)(
    '%s 가로 막대는 줄마다 걸친 두 칸 중 앞 칸에 그리며 끌려온다',
    (direction) => {
      const { times, at } = pulled(direction, across(direction, 4))
      const rows = (n: number) => {
        const bar = across(direction, n)
        return [0, 1, 2].map((i) =>
          bar.dir === 'down' ? `${bar.x}-${bar.y + i}` : `${bar.x + i}-${bar.y}`,
        )
      }

      expect(cellsOf(at(0))).toEqual(rows(4).sort())
      expect(cellsOf(at(times.down))).toEqual(rows(1).sort())
      const front = direction === 'right' || direction === 'down'
      expect(cellsOf(at(times.drag + 0.04))).toEqual(rows(front ? 4 : 3).sort())
    },
  )

  it.each(DIRECTIONS)(
    '%s 끝이 꽂힌 막대는 꽂힌 칸을 축으로 기울어 오다 나란히 앉는다',
    (direction) => {
      // 꼬리는 줄 옆 칸, 머리는 꽂힌 칸
      const { times, at } = pulled(direction, { ...across(direction, 4), length: 2 })
      const { u, v } = AIM[direction]
      const [start, middle, down] = [0, (times.drag + times.down) / 2, times.down].map((now) => {
        const [tail, head] = at(now).ends.from
        return {
          late: (tail.x - head.x) * u + (tail.y - head.y) * v,
          line: head.x * Math.abs(v) + head.y * Math.abs(u),
        }
      })

      expect(start.late).toBeCloseTo(0, 5)
      expect(middle.late).toBeGreaterThan(0.3)
      expect(middle.late).toBeLessThan(0.45)
      expect(down.late).toBeCloseTo(0, 5)
      for (const { line } of [start, middle, down]) expect(line).toBeCloseTo(6, 5)
    },
  )

  it.each(DIRECTIONS)('%s 길게 누운 막대는 칸마다 나누어 그리며 끌려온다', (direction) => {
    const { times, at } = pulled(direction, along(direction, 4))
    const cells = (list: number[]) =>
      list.map((n) => `${onLine(direction, n).x}-${onLine(direction, n).y}`).sort()

    expect(cellsOf(at(0))).toEqual(cells([4, 5]))
    expect(cellsOf(at(times.end))).toEqual(cells([1, 2]))
  })

  // 막대 면 중 화면에서 가장 낮은 점
  const lowOf = (draw: ReturnType<ReturnType<typeof pulled>['at']>) =>
    Math.max(
      ...draw.pieces.flatMap((p) =>
        p.faces.flatMap((f) => f.points.split(' ').map((q) => Number(q.split(',')[1]))),
      ),
    )

  it('떠서 오다가 앉으면 멈춘 막대와 같은 자리다', () => {
    const { times, at, game } = pulled('left', across('left', 4))

    expect(lowOf(at(times.down))).toBeCloseTo(lowOf(at(times.seated)) - 8)
    expect(at(times.seated).pieces).toEqual(sceneAt(game, game, [], 1).draws[0].pieces)
  })

  it('230에서 꿰인 막대는 갈고리가 빠질 때까지 뜬 채로 있다', () => {
    const { times, at } = pulled('left', across('left', 3), { rules: { pierce: true } }, [
      onLine('left', 5),
    ])
    const [land] = times.lands

    expect(land).toBeGreaterThan(times.down)
    expect(at(land).pieces).toEqual(at(times.down).pieces)
    expect(lowOf(at(times.seats[0]))).toBeCloseTo(lowOf(at(land)) + 8)
  })

  it('구덩이에 걸친 자리에 앉은 막대는 앉은 뒤에 다리로 내려앉는다', () => {
    const { times, at, game } = pulled(
      'right',
      { ...along('right', 3), length: 3 },
      carved('right', { 1: -1, 2: -1, 3: -1 }),
    )

    expect(game.bars[0]).toMatchObject({ x: 7, y: 6 })
    expect(lowOf(at(times.seated + SINK_SECONDS))).toBeCloseTo(lowOf(at(times.seated)) + BAR_HEIGHT)
    expect(at(times.seated + SINK_SECONDS).pieces).toEqual(
      sceneAt(game, game, [], 1).draws[0].pieces,
    )
  })

  it('금 간 칸에 누운 막대도 갈고리가 박힌 동안은 한 덩이로 그리지 않는다', () => {
    const sinkAt = (x: number, y: number) => (x === 2 && y === 6 ? 4 : 0)
    const { times, at } = pulled('left', along('left', 4))

    expect(at(0, sinkAt).pieces).toHaveLength(2)
    expect(at(times.hit, sinkAt).pieces).toHaveLength(2)
    expect(at(times.hit, sinkAt).pieces).not.toEqual(at(times.hit).pieces)
    expect(at(times.down, sinkAt).pieces).toEqual(at(times.down).pieces)
  })

  it('어둠 값은 끌려온 만큼 그 자리 빛이다', () => {
    const { times, at, still } = pulled('left', across('left', 4))
    const { from, to } = at(times.seated).ends

    expect(from).toEqual(to)
    expect(from[1].x).toBeCloseTo(still.x)
    expect(at(0).ends.from[1].x).toBeCloseTo(2)
  })
})
