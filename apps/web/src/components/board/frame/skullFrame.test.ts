import { describe, expect, it } from 'vitest'

import { AIM } from '../view'
import { barEnd } from './barFrame'
import { same } from './pathFrame'
import {
  NO_SKULL,
  SKULL,
  cubeTint,
  isSkullMove,
  movingSkulls,
  skullEnd,
  skullLookOf,
  skullScene,
  skullTouch,
  wriggleAt,
} from './skullFrame'
import { ridePhase, switchProgress } from './switchFrame'
import { HOOK_STAGE, SKULL_STAGE, hookShot, onLine, throwBeside, throwInto } from './testStages'
import { NO_SWAMP, SWITCH_SECONDS, cubeArrive, durationOf, throwOf } from './timeFrame'
import { createState, move } from '@/game/rules'
import type { Direction, GameEvent, GameState } from '@/game/types'

const ARRIVE = 0.24

const at = (state: Partial<GameState> = {}): GameState => ({
  ...createState(SKULL_STAGE),
  ...state,
})

const play = (prev: GameState, direction: Direction) => {
  const { state: game, events } = move(prev, direction)
  return { prev, game, events }
}

const sceneAt = (
  { prev, game, events }: { prev: GameState; game: GameState; events: GameEvent[] },
  elapsed: number,
  moving = true,
) =>
  skullScene({
    before: prev,
    game,
    events,
    moving,
    dropping: false,
    t: moving ? 0.5 : 1,
    elapsed,
    arrive: ARRIVE,
  })

const walk = () => play(at({ moves: 4 }), 'right')
const grab = () => play(at({ moves: 4, skulls: [{ x: 3, y: 1 }] }), 'right')
const ledge = [
  [0, 0, 0, 0, 0, 0],
  [1, 1, 0, 0, 0, 0],
]

// (1,0) 해골이 스위치 (0,0)을 밟아 열린 문 (3,0)으로 드는 (2,0) 해골과 그 빈자리로 드는 해골
const CHAINED: GameEvent[] = [
  { type: 'skullWalked', from: { x: 1, y: 0 }, to: { x: 0, y: 0 }, rise: 0 },
  {
    type: 'skullWalked',
    from: { x: 2, y: 0 },
    to: { x: 3, y: 0 },
    rise: 0,
    opened: true,
    bySkull: true,
  },
  { type: 'skullWalked', from: { x: 2, y: 1 }, to: { x: 2, y: 0 }, rise: 0 },
]

describe('skullEnd', () => {
  it('걸음과 밀림과 붙잡기와 버둥이 끝나는 때', () => {
    expect(skullEnd(walk().events, ARRIVE)).toBeCloseTo(SKULL.walk, 5)
    expect(skullEnd(grab().events, ARRIVE)).toBeCloseTo(ARRIVE + SKULL.grab, 5)
    expect(skullEnd(play(at({ skulls: [{ x: 1, y: 1 }] }), 'right').events, ARRIVE)).toBe(
      SKULL.slide + SKULL.mend,
    )
    const fell = play(at({ heights: ledge, skulls: [{ x: 1, y: 1 }] }), 'right').events
    expect(skullEnd(fell, ARRIVE)).toBeCloseTo(SKULL.drop + SKULL.mend, 5)
    expect(skullEnd([{ type: 'wriggled', direction: 'left' }], 0)).toBe(SKULL.wriggle)
    expect(skullEnd([{ type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }], ARRIVE)).toBe(0)
  })

  it('이번 수에 열린 문으로 앞쪽에서 드는 걸음은 큐브가 닿고 문이 반쯤 열린 뒤 걷는다', () => {
    const events: GameEvent[] = [
      { type: 'skullWalked', from: { x: 4, y: 0 }, to: { x: 3, y: 0 }, rise: 0, opened: true },
    ]

    expect(skullEnd(events, ARRIVE)).toBeCloseTo(ARRIVE + SKULL.doorWait + SKULL.walk, 5)
    expect(skullTouch(events, { x: 4, y: 0 }, ARRIVE).leave).toBeCloseTo(ARRIVE + SKULL.doorWait)
  })

  it('문 뒤쪽에서 드는 걸음은 높은 문이 다 내려간 뒤 걷는다', () => {
    const events: GameEvent[] = [
      { type: 'skullWalked', from: { x: 2, y: 0 }, to: { x: 3, y: 0 }, rise: 0, opened: true },
    ]

    expect(skullTouch(events, { x: 2, y: 0 }, ARRIVE).leave).toBeCloseTo(ARRIVE + SWITCH_SECONDS)
    expect(skullEnd(events, ARRIVE)).toBeCloseTo(ARRIVE + SWITCH_SECONDS + SKULL.walk, 5)
  })

  it('다른 해골이 연 문 뒤쪽에서 드는 해골은 그 해골이 스위치에 닿고 문이 다 내려간 뒤 걷고 빈자리로 드는 해골도 같이 걷는다', () => {
    const enter = SKULL.walk + SWITCH_SECONDS

    expect(skullTouch(CHAINED, { x: 0, y: 0 }, ARRIVE).arrive).toBeCloseTo(SKULL.walk, 5)
    expect(skullTouch(CHAINED, { x: 2, y: 0 }, ARRIVE).leave).toBeCloseTo(enter, 5)
    expect(skullTouch(CHAINED, { x: 2, y: 1 }, ARRIVE).leave).toBeCloseTo(enter, 5)
    expect(skullEnd(CHAINED, ARRIVE)).toBeCloseTo(enter + SKULL.walk, 5)
  })

  it('다른 해골이 연 문은 뒤쪽 해골이 걷기 시작할 때 다 내려가 있고 다 들어서면 수가 끝난다', () => {
    const events: GameEvent[] = [...CHAINED.slice(0, 2), { type: 'door', id: 'a', open: true }]
    const total = durationOf(events)
    const enter = skullTouch(events, { x: 2, y: 0 }, 0).leave!
    const cells = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
    ]

    expect(total).toBeCloseTo(skullEnd(events, 0), 5)
    expect(switchProgress(events, cells, true, enter / total)).toBeCloseTo(1, 5)
  })

  it('이번 수에 놓인 막대 다리로 드는 해골은 다리가 다 내려앉은 뒤 걷는다', () => {
    const heights = [[0, 0, 0, -1, -1, 0]]
    const stage = { ...SKULL_STAGE, heights, start: { x: 1, y: 0 }, goal: { x: 0, y: 0 } }
    const { events } = play(
      {
        ...createState(stage),
        moves: 4,
        bars: [{ x: 2, y: 0, dir: 'right', length: 2, level: 0, heat: null }],
        skulls: [{ x: 5, y: 0 }],
      },
      'right',
    )

    expect(skullTouch(events, { x: 5, y: 0 }, ARRIVE).leave).toBeCloseTo(barEnd(events), 5)
    expect(skullTouch(events, { x: 4, y: 0 }, ARRIVE).arrive).toBeCloseTo(
      barEnd(events) + SKULL.walk,
      5,
    )
  })

  it('막대 다리로 드는 해골 그림자는 걷는 동안 사라진다', () => {
    const heights = [[0, 0, 0, -1, -1, 0]]
    const stage = { ...SKULL_STAGE, heights, start: { x: 1, y: 0 }, goal: { x: 0, y: 0 } }
    const walked = play(
      {
        ...createState(stage),
        moves: 4,
        bars: [{ x: 3, y: 0, dir: 'right', length: 2, level: 0, heat: null }],
        skulls: [{ x: 5, y: 0 }],
      },
      'right',
    )
    const ground = (s: number) => movingSkulls(sceneAt(walked, s))[0].ground

    expect(ground(0)).toBe(1)
    expect(ground(SKULL.walk / 2)).toBeCloseTo(0.5, 5)
    expect(ground(SKULL.walk - 0.001)).toBeCloseTo(0, 2)
  })

  it('여러 층 오르는 걸음도 층마다 길어진다', () => {
    const events: GameEvent[] = [
      { type: 'skullWalked', from: { x: 1, y: 0 }, to: { x: 2, y: 0 }, rise: 3 },
    ]

    expect(skullEnd(events, 0)).toBeCloseTo(SKULL.climb + 2 * SKULL.perLayer, 5)
  })

  it('여러 층 내려가는 걸음은 층마다 길어진다', () => {
    const events: GameEvent[] = [
      { type: 'skullWalked', from: { x: 1, y: 0 }, to: { x: 2, y: 0 }, rise: -3 },
    ]

    expect(skullEnd(events, 0)).toBeCloseTo(SKULL.drop + 2 * SKULL.perLayer, 5)
  })
})

describe('isSkullMove', () => {
  it('해골을 못 미는 쪽으로 민 수도 해골 연출이 있는 수다', () => {
    expect(isSkullMove([{ type: 'blocked', direction: 'right', skull: true }])).toBe(true)
    expect(isSkullMove([{ type: 'blocked', direction: 'right' }])).toBe(false)
  })
})

describe('skullTouch', () => {
  it('밀린 해골은 큐브가 닿을 때 떠나고 다음 칸에 멈출 때 닿는다', () => {
    const { events } = play(at({ skulls: [{ x: 1, y: 1 }] }), 'right')

    expect(skullTouch(events, { x: 1, y: 1 }, ARRIVE).leave).toBe(SKULL.touch)
    expect(skullTouch(events, { x: 2, y: 1 }, ARRIVE).arrive).toBe(SKULL.slide)
  })
})

describe('movingSkulls', () => {
  it('평지를 걷는 해골은 뜨지 않고 가는 쪽으로 기운 채 가고 도착 칸은 다 올 때까지 비운다', () => {
    const scene = sceneAt(walk(), SKULL.walk / 2)
    const [frame] = movingSkulls(scene)

    expect(frame.x).toBeCloseTo(3.5, 5)
    expect(frame.pushed).toBe(false)
    expect(frame.look).toMatchObject({ face: 'left', hop: 0, lean: SKULL.glide })
    expect(skullLookOf(scene, { x: 3, y: 1 }).on).toBe(false)
    expect(skullLookOf(sceneAt(walk(), SKULL.walk), { x: 3, y: 1 }).on).toBe(true)
  })

  it('밀린 해골은 큐브가 닿으면 갈라지고 갈라진 채 가서 멈춘 뒤 다시 맞춰진다', () => {
    const pushed = play(at({ skulls: [{ x: 1, y: 1 }] }), 'right')
    const frame = (s: number) => movingSkulls(sceneAt(pushed, s))[0]

    expect(frame(SKULL.touch)).toMatchObject({ x: 1, pushed: true, look: { split: 0 } })
    expect(frame(0.25).x).toBeGreaterThan(1.5)
    expect(frame(0.25).look).toMatchObject({ split: 0.05 })
    expect(frame(SKULL.slide)).toMatchObject({ x: 2, look: { split: 0.05 } })
    expect(frame(SKULL.slide + SKULL.mend / 2).look.split).toBeCloseTo(0.025, 5)
  })

  it('턱에서 밀린 해골은 떨어지는 동안 떠난 칸 아래로 내려간다', () => {
    const fell = play(at({ heights: ledge, skulls: [{ x: 1, y: 1 }] }), 'right')
    const [frame] = movingSkulls(sceneAt(fell, 0.25))

    expect(frame.level).toBeCloseTo(0.75, 5)
    expect(frame.sunk).toBe(true)
    expect(frame.ground).toBe(0)
  })

  it('솟은 발판으로 오르는 해골은 내려가는 발판을 따라 내려앉고 윗면에 닿기 전에는 낮다', () => {
    const lifted = createState({
      ...SKULL_STAGE,
      heights: [[0, 0, 0, 0, 0, 0]],
      start: { x: 3, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [
        { type: 'skull', x: 1, y: 0 },
        { type: 'switch', x: 1, y: 0, target: 'a' },
        { type: 'lift', x: 2, y: 0, id: 'a' },
      ],
    })
    const { prev, game, events } = play({ ...lifted, moves: 4 }, 'right')
    const total = durationOf(events)
    const ride = (s: number) => (p: { x: number; y: number }) =>
      ridePhase(game, events, p, s / total, NO_SWAMP)
    const liftAt = (s: number) => 1 - ride(s)({ x: 2, y: 0 })
    const frame = (s: number) =>
      movingSkulls(
        skullScene({
          before: prev,
          game,
          events,
          moving: true,
          dropping: false,
          t: s / total,
          elapsed: s,
          arrive: ARRIVE,
          ride: ride(s),
        }),
      )[0]

    expect(events).toContainEqual({
      type: 'skullWalked',
      from: { x: 1, y: 0 },
      to: { x: 2, y: 0 },
      rise: 1,
    })
    for (const s of [0.1, 0.2, 0.28]) expect(frame(s).level).toBeLessThanOrEqual(liftAt(s) + 1e-6)
    expect(frame(0.05).low).toBe(true)
    expect(frame(0.28).level).toBeCloseTo(liftAt(0.28), 5)
    expect(frame(0.28).low).toBe(false)
  })

  it('줄지어 걷는 해골은 지금 자리가 화면 뒤쪽인 해골부터 그린다', () => {
    const prev = at({
      moves: 4,
      skulls: [
        { x: 3, y: 1 },
        { x: 2, y: 1 },
      ],
    })
    const game = {
      ...prev,
      moves: 5,
      skulls: [
        { x: 3, y: 0 },
        { x: 3, y: 1 },
      ],
    }
    const events: GameEvent[] = [
      { type: 'skullWalked', from: { x: 3, y: 1 }, to: { x: 3, y: 0 }, rise: 0 },
      { type: 'skullWalked', from: { x: 2, y: 1 }, to: { x: 3, y: 1 }, rise: 0 },
    ]
    const order = (s: number) =>
      movingSkulls(sceneAt({ prev, game, events }, s)).map((frame) => frame.to)

    expect(order(0.05)).toEqual([
      { x: 3, y: 1 },
      { x: 3, y: 0 },
    ])
    expect(order(SKULL.walk - 0.02)).toEqual([
      { x: 3, y: 0 },
      { x: 3, y: 1 },
    ])
  })

  it('멈춘 뒤에는 움직이는 해골이 없다', () => {
    expect(movingSkulls(sceneAt(walk(), 0, false))).toEqual([])
  })
})

describe('skullLookOf', () => {
  it('사방이 막힌 해골은 한 수 동안 제자리에서 떴다가 내려앉는다', () => {
    const p = { x: 5, y: 1 }
    const state = at({ moves: 4, skulls: [p] })
    const stuck = { prev: state, game: state, events: [{ type: 'skullStuck' as const, at: p }] }
    const hops = [0, SKULL.walk / 2, SKULL.walk].map((s) => skullLookOf(sceneAt(stuck, s), p).hop)

    expect(skullEnd(stuck.events, ARRIVE)).toBe(SKULL.walk)
    expect(hops[0]).toBe(0)
    expect(hops[1]).toBeCloseTo(SKULL.twitch, 5)
    expect(hops[2]).toBeCloseTo(0, 5)
  })

  it('붙잡는 해골은 큐브 쪽을 보고 다가앉아 턱을 문다', () => {
    const move = play(at({ moves: 4, player: { x: 3, y: 1 }, skulls: [{ x: 1, y: 1 }] }), 'left')
    const mid = skullLookOf(sceneAt(move, ARRIVE + 0.08), { x: 1, y: 1 })
    const rest = skullLookOf(sceneAt(move, 0, false), { x: 1, y: 1 })

    expect(mid.face).toBe('right')
    expect(mid.near).toBeCloseTo(SKULL.near / 2, 5)
    expect(mid.jaw).toBeCloseTo(3.5, 5)
    expect(skullLookOf(sceneAt(move, ARRIVE + 0.22), { x: 1, y: 1 }).hop).toBe(0)
    expect(rest).toMatchObject({
      face: 'right',
      heading: -90,
      near: SKULL.near,
      lean: SKULL.lean,
      jaw: 0,
    })
  })

  it('등을 보이고 붙잡는 해골은 턱을 벌리지 않고 떨림 없이 한 번에 다가앉는다', () => {
    const move = grab()
    const looks = Array.from({ length: 20 }, (_, i) =>
      skullLookOf(sceneAt(move, ARRIVE + i / 60), { x: 2, y: 1 }),
    )

    expect(looks[0].face).toBe('left')
    expect(looks.every(({ jaw, hop }) => jaw === 0 && hop === 0)).toBe(true)
    expect(looks.every(({ near }, i) => i === 0 || near >= looks[i - 1].near)).toBe(true)
  })

  it('멈춰 있던 해골은 큐브가 오는 동안 고개를 돌려 물기 전에 큐브 쪽을 본다', () => {
    const move = play(at({ moves: 4, skulls: [{ x: 2, y: 1 }] }), 'right')
    const turn = (s: number) => skullLookOf(sceneAt(move, s), { x: 2, y: 1 }).heading / 90

    expect(move.events).toContainEqual({ type: 'grabbed', at: [{ x: 2, y: 1 }] })
    expect(turn(0)).toBe(0)
    expect(turn(ARRIVE - SKULL.turn / 2)).toBeCloseTo(0.5, 5)
    expect(turn(ARRIVE)).toBe(1)
  })

  it('어둠이 내리는 수에는 다 어두워진 뒤 고개를 돌리고 이어서 문다', () => {
    const move = play(at({ moves: 3, skulls: [{ x: 2, y: 1 }] }), 'right')
    const look = (s: number) => skullLookOf(sceneAt(move, s), { x: 2, y: 1 })
    const bite = ARRIVE + SKULL.turn

    expect(look(ARRIVE)).toEqual({ ...NO_SKULL, on: true, face: 'left' })
    expect(look(ARRIVE + SKULL.turn / 2)).toMatchObject({ near: 0, jaw: 0 })
    expect(look(ARRIVE + SKULL.turn / 2).heading).toBeCloseTo(45, 5)
    expect(look(bite).heading).toBe(90)
    expect(look(bite + 0.08).near).toBeCloseTo(SKULL.near / 2, 5)
    expect(cubeTint(sceneAt(move, bite))).toBe(0)
    expect(skullEnd(move.events, ARRIVE)).toBeCloseTo(bite + SKULL.grab, 5)
  })

  it('걸어와 붙잡는 해골은 걷는 동안 고개를 돌리고 멈춘 칸에서 이어 돌린다', () => {
    const move = grab()
    const [first] = movingSkulls(sceneAt(move, 0))
    const [last] = movingSkulls(sceneAt(move, SKULL.walk - 0.0001))
    const landed = skullLookOf(sceneAt(move, SKULL.walk), { x: 2, y: 1 })

    expect(first.look.heading).toBe(0)
    expect(last.look).toMatchObject({ face: 'left' })
    expect(last.look.heading).toBeGreaterThan(80)
    expect(landed.heading).toBeCloseTo(last.look.heading, 1)
  })

  it('걸어와 붙잡는 해골은 걸음이 끝나며 서지 않고 이어서 다가앉는다', () => {
    const move = grab()
    const place = (s: number) => {
      const scene = sceneAt(move, s)
      const [frame] = movingSkulls(scene)
      const look = frame?.look ?? skullLookOf(scene, { x: 2, y: 1 })
      return (frame?.x ?? 2) - look.near
    }
    const steps = Array.from({ length: 25 }, (_, i) => place(0.02 + i / 60))
    const moved = steps.slice(1).map((x, i) => steps[i] - x)

    expect(Math.min(...moved)).toBeGreaterThanOrEqual(0)
    // 빨라졌다 느려지기만 하고 도중에 다시 빨라지지 않음
    const top = moved.indexOf(Math.max(...moved))
    expect(moved.slice(top).every((v, i, all) => i === 0 || v <= all[i - 1] + 1e-9)).toBe(true)
  })

  it('걸은 해골은 가는 쪽을 본 채 바로 서고 다음 수와 밝아진 뒤에도 그대로 본다', () => {
    const first = walk()
    const stay = { ...first, prev: first.game, events: [] }
    const day = { ...first.game, moves: 8 }
    const dawn = { prev: first.game, game: day, events: [] }

    expect(skullLookOf(sceneAt(first, 0, false), { x: 3, y: 1 })).toMatchObject({
      heading: 90,
      lean: 0,
    })
    expect(skullLookOf(sceneAt(stay, 0.1), { x: 3, y: 1 }).heading).toBe(90)
    expect(skullLookOf(sceneAt(dawn, 0.1), { x: 3, y: 1 }).heading).toBe(90)
  })

  it('밀려 와 붙잡는 해골은 다시 붙은 뒤부터 고개를 돌린다', () => {
    const move = play(at({ moves: 3, skulls: [{ x: 1, y: 1 }] }), 'right')
    const turn = (s: number) => movingSkulls(sceneAt(move, s))[0].look.heading / 90

    expect(move.events).toContainEqual({ type: 'grabbed', at: [{ x: 2, y: 1 }], nightfall: true })
    expect(turn(SKULL.slide)).toBeCloseTo(0, 5)
    expect(turn(SKULL.slide + SKULL.mend - 0.01)).toBeGreaterThan(0.1)
  })

  it('밝아져 놓은 해골은 큐브 쪽을 본 채 물러앉는다', () => {
    const held = grab().game
    const last = play({ ...held, moves: 7 }, 'left')
    const look = skullLookOf(sceneAt(last, 0, false), { x: 2, y: 1 })

    expect(last.events).toContainEqual({ type: 'released', at: [{ x: 2, y: 1 }] })
    expect(look).toMatchObject({ heading: 90, near: 0, lean: 0 })
  })

  it('밀리거나 막힌 해골은 보던 쪽을 본 채 갈라졌다 붙는다', () => {
    const gazes = [{ x: 1, y: 1, direction: 'left' as const }]
    const pushed = play(at({ skulls: [{ x: 1, y: 1 }], gazes }), 'right')
    const blocked: GameEvent[] = [{ type: 'blocked', direction: 'right', skull: true }]
    const stuck = { ...pushed, game: pushed.prev, events: blocked }

    expect(movingSkulls(sceneAt(pushed, 0.2))[0].look.heading).toBe(90)
    expect(skullLookOf(sceneAt(stuck, 0.2), { x: 1, y: 1 }).heading).toBe(90)
  })

  it('버둥대던 자세에서 그대로 이어 놓는다', () => {
    const last = play({ ...grab().game, moves: 7 }, 'left')
    const at = (s: number) => skullLookOf(sceneAt(last, s), { x: 2, y: 1 })
    const [pulled, loosened] = [at(SKULL.letGo), at(SKULL.letGo + 0.0001)]

    expect(pulled.lean).toBeGreaterThan(SKULL.lean)
    expect(loosened.lean).toBeCloseTo(pulled.lean, 3)
    expect(loosened.eye).toBeCloseTo(pulled.eye, 3)
  })

  it('붙잡은 채 다시 시작하면 자세를 이어서 푼다', () => {
    const before = grab().game
    const restart = (t: number) =>
      skullScene({
        before,
        game: at({ skulls: [{ x: 2, y: 1 }] }),
        events: [],
        moving: true,
        dropping: true,
        t,
        elapsed: 0,
        arrive: 0,
      })

    expect(skullLookOf(restart(0), { x: 2, y: 1 })).toMatchObject({ heading: 90, near: SKULL.near })
    expect(skullLookOf(restart(1), { x: 2, y: 1 })).toMatchObject({ heading: 0, near: 0 })
  })

  it('못 미는 쪽으로 밀린 해골은 제자리에서 갈라졌다 붙는다', () => {
    const pit = [
      [0, 0, 0, 0, 0, 0],
      [0, 0, -1, 0, 0, 0],
    ]
    const stuck = play(at({ heights: pit, skulls: [{ x: 1, y: 1 }] }), 'right')
    const look = skullLookOf(sceneAt(stuck, SKULL.crumble), { x: 1, y: 1 })

    expect(look.split).toBeCloseTo(0.05, 5)
    expect(skullLookOf(sceneAt(stuck, 0, false), { x: 1, y: 1 })).toMatchObject({
      split: 0,
    })
  })

  it('다시 시작하면 옮겨진 해골은 처음 자리 위에서 내려앉고 옮겨 간 자리는 옅어진다', () => {
    const before = at({ skulls: [{ x: 3, y: 1 }] })
    const scene = skullScene({
      before,
      game: at(),
      events: [],
      moving: true,
      dropping: true,
      t: 0.2,
      elapsed: 0,
      arrive: 0,
    })

    expect(skullLookOf(scene, { x: 4, y: 1 }).lift).toBeGreaterThan(0)
    expect(skullLookOf(scene, { x: 3, y: 1 }).opacity).toBeLessThan(1)
    expect(skullLookOf(scene, { x: 2, y: 1 })).toEqual(NO_SKULL)
  })
})

describe('보스 해골 표시', () => {
  const start = at({
    moves: 4,
    skulls: [
      { x: 4, y: 1 },
      { x: 3, y: 0, boss: true },
    ],
  })
  const step = play(start, 'right')

  it('걷는 동안과 멈춘 칸에서 보스만 보스다', () => {
    const rest = sceneAt(step, 0, false)

    expect(movingSkulls(sceneAt(step, 0.1)).map((f) => [f.to, f.boss])).toEqual([
      [{ x: 2, y: 0 }, true],
      [{ x: 3, y: 1 }, false],
    ])
    expect(skullLookOf(rest, { x: 2, y: 0 }).boss).toBe(true)
    expect(skullLookOf(rest, { x: 3, y: 1 }).boss).toBe(false)
  })

  it('다시 시작할 때 떠나는 자리와 내려앉는 자리 모두 보스다', () => {
    const scene = { ...sceneAt({ prev: step.game, game: start, events: [] }, 0), dropping: true }

    expect(skullLookOf(scene, { x: 2, y: 0 }).boss).toBe(true)
    expect(skullLookOf(scene, { x: 3, y: 0 }).boss).toBe(true)
    expect(skullLookOf(scene, { x: 4, y: 1 }).boss).toBe(false)
  })
})

describe('갈고리에 끌려온 해골', () => {
  const pulled = (...given: Parameters<typeof hookShot>) => {
    const { prev, game, events, event, times } = hookShot(...given)
    const at = (elapsed: number) =>
      movingSkulls(
        skullScene({
          before: prev,
          game,
          events,
          moving: true,
          dropping: false,
          t: 0.5,
          elapsed,
          arrive: 0,
          hook: { event, times },
        }),
      )[0]
    return { times, at }
  }

  it('떠서 오다 앉으며 갈라지고 다시 맞춰진다', () => {
    const { times, at } = pulled('right', { skulls: [onLine('right', 4)] })
    const hops = [times.down, (times.drag + times.seated) / 2, times.seated].map(
      (s) => at(s).look.hop,
    )

    expect(hops[1]).toBe(8)
    expect(at(times.drag)).toMatchObject({ x: 10, y: 6, look: { hop: 0, split: 0 } })
    expect(at(times.seated)).toMatchObject({ x: 7, y: 6, look: { hop: 0 } })
    expect(at(times.seated).look.split).toBeCloseTo(0.05)
    expect(at(times.seated + SKULL.mend - 0.001).look.split).toBeCloseTo(0)
  })

  it('230에서 꿰인 해골은 갈고리가 빠진 뒤에 갈라지며 앉는다', () => {
    const { times, at } = pulled(
      'right',
      { skulls: [onLine('right', 3)], boxes: [onLine('right', 5)] },
      { rules: { pierce: true } },
    )
    const [land] = times.lands

    expect(land).toBeGreaterThan(times.down)
    expect(at(land).look).toMatchObject({ hop: 8, split: 0 })
    expect(at(times.seats[0]).look.hop).toBe(0)
    expect(at(times.seats[0]).look.split).toBeCloseTo(0.05)
  })

  it('낮은 칸에 떨어지는 해골은 떨어지는 층만큼 내려가 앉는다', () => {
    const { times, at } = pulled(
      'right',
      { skulls: [onLine('right', 3)] },
      {
        heights: HOOK_STAGE.heights.map((row, y) =>
          row.map((_, x) => (x === 7 && y === 6 ? 0 : 1)),
        ),
      },
    )

    expect(at(times.drag).level).toBe(1)
    expect(at(times.seated)).toMatchObject({ level: 0, fromLevel: 1, toLevel: 0, ground: 1 })
  })

  it.each<[string, Partial<GameState>]>([
    ['빈 줄', {}],
    [
      '같이 끌려간 막대가 있던 칸',
      { bars: [{ ...onLine('right', 2, -1), dir: 'down', length: 3, level: 0, heat: null }] },
    ],
  ])('%s에 앉은 해골의 바닥 그림자는 멈춘 해골과 같다', (_, state) => {
    const { times, at } = pulled(
      'right',
      { ...state, skulls: [onLine('right', 4)] },
      { rules: { pierce: true } },
    )

    expect(at(times.drag).ground).toBe(1)
    expect(at(times.seated).ground).toBe(1)
  })
})

describe('cubeTint', () => {
  it('붙잡히면 보라로 물들고 버둥댈 때 짙어졌다가 풀리면 빠진다', () => {
    const caught = grab()
    const held = caught.game
    const wriggle = play(held, 'left')
    const release = play({ ...held, moves: 7 }, 'left')

    expect(cubeTint(sceneAt(caught, ARRIVE))).toBe(0)
    expect(cubeTint(sceneAt(caught, ARRIVE + SKULL.grab))).toBeCloseTo(SKULL.tint, 5)
    expect(cubeTint(sceneAt(wriggle, SKULL.tug))).toBeCloseTo(0.6, 5)
    expect(cubeTint(sceneAt(wriggle, SKULL.tug / 2))).toBeCloseTo(0.45, 5)
    expect(cubeTint(sceneAt(wriggle, 0.2))).toBeGreaterThan(0.45)
    expect(cubeTint(sceneAt(release, SKULL.letGo))).toBeCloseTo(0.6, 5)
    expect(cubeTint(sceneAt(release, 0, false))).toBe(0)
    expect(cubeTint(sceneAt(wriggle, 0, false))).toBeCloseTo(SKULL.tint, 5)
  })
})

describe('wriggleAt', () => {
  it('누른 쪽으로 밀렸다 돌아오고 해골 쪽이면 덜 간다', () => {
    const held = grab().game

    expect(wriggleAt(held, 'up', SKULL.tug)).toEqual({ x: 1, y: 1 - 0.07 })
    expect(wriggleAt(held, 'right', SKULL.tug).x).toBeCloseTo(1.03, 5)
    expect(wriggleAt(held, 'up', SKULL.wriggle)).toEqual({ x: 1, y: 1 })
  })

  it('돌아올 때 반대쪽으로 튀지 않는다', () => {
    const held = grab().game
    const xs = Array.from({ length: 31 }, (_, i) => wriggleAt(held, 'left', i / 100).x)

    expect(Math.max(...xs)).toBe(1)
  })
})

describe('튕겨 나온 큐브에 밀리는 해골', () => {
  // 큐브를 따라 옆 칸 (3, 3)으로 걸어 들어온 해골
  const pushed = throwBeside('down', {}, { skulls: [{ x: 4, y: 3 }] })
  const sceneOf = (elapsed: number, { prev, game, events } = pushed) =>
    skullScene({
      before: prev,
      game,
      events,
      moving: true,
      dropping: false,
      t: elapsed / durationOf(events),
      elapsed,
      arrive: cubeArrive(events),
      thrown: throwOf(events),
    })
  const to = { x: 3, y: 4 }
  const spotAt = (elapsed: number) => movingSkulls(sceneOf(elapsed)).find((m) => same(m.to, to))

  it('큐브가 닿기 전에는 들어온 칸에 서 있다가 닿은 뒤 한 칸 밀린다', () => {
    const { hit } = throwOf(pushed.events)!

    expect(spotAt(hit - 0.01)).toMatchObject({ x: 3, y: 3 })
    expect(spotAt(hit + 0.1)!.y).toBeGreaterThan(3.2)
    expect(pushed.game.skulls).toEqual([to])
  })

  it('뒤가 막힌 해골은 멀쩡한 채 옆으로 비키다가 큐브가 닿을 때 갈라지고 멈춘 뒤 붙는다', () => {
    const { end, ...played } = throwInto('down', 'right', 'skulls')
    const { hit, touch } = throwOf(played.events)!
    const lookAt = (elapsed: number) =>
      movingSkulls(sceneOf(elapsed, played)).find((m) => same(m.to, end))!
    const total = durationOf(played.events)

    expect(lookAt(touch - 0.01).x).toBeLessThan(2.6)
    for (let s = hit; s <= touch; s += 0.01) expect(lookAt(s).look.split).toBe(0)
    expect(lookAt(touch + SKULL.crumble - SKULL.touch).look.split).toBeCloseTo(0.05)
    expect(lookAt(total - 0.001)).toMatchObject({
      x: expect.closeTo(end.x),
      look: { split: expect.closeTo(0) },
    })
  })

  it('걸은 뒤 밀려도 걸어온 쪽을 그대로 본다', () => {
    const { left } = AIM
    const angles = (from: number) =>
      Array.from({ length: 60 }, (_, i) => from + ((durationOf(pushed.events) - from) * i) / 60)
        .flatMap((s) => [
          ...movingSkulls(sceneOf(s)).map(({ look }) => look),
          skullLookOf(sceneOf(s), to),
        ])
        .filter(({ on }) => on)
        .map(({ heading }) => ((heading % 360) + 360) % 360)

    expect(pushed.events).toContainEqual(
      expect.objectContaining({ type: 'skullWalked', from: { x: 4, y: 3 }, to: { x: 3, y: 3 } }),
    )
    for (const angle of angles(SKULL.turn)) expect(angle).toBeCloseTo((left.angle + 360) % 360)
  })

  it('도착 칸까지 걸어온 걸음에서 밀리는 걸음까지 끊기지 않는다', () => {
    const count = Math.ceil(durationOf(pushed.events) / 0.004)
    const spots = Array.from({ length: count }, (_, i) =>
      movingSkulls(sceneOf(i * 0.004)).map(({ x, y }) => [x, y]),
    )

    for (let i = 1; i < spots.length; i += 1) {
      if (spots[i].length === 0 || spots[i - 1].length === 0) continue
      const [[ax, ay], [bx, by]] = [spots[i - 1][0], spots[i][0]]
      expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(0.1)
    }
  })
})
