import { describe, expect, it } from 'vitest'

import { movingBox } from './boxFrame'
import { landingsOf } from './eyeTimeFrame'
import { KEG, kegStart } from './kegFrame'
import {
  passDip,
  pressProgress,
  ridePhase,
  switchCells,
  switchLookOf,
  switchProgress,
  thrownDip,
} from './switchFrame'
import {
  LIFT_STAGE,
  SLIDE_SWITCH_STAGE,
  enterSight,
  hookShot,
  onLine,
  throwBack,
} from './testStages'
import { NO_SWAMP, SWITCH_SECONDS, durationOf, hookShotOf, moveSeconds, throwOf } from './timeFrame'
import { TILE } from '@/game/iso'
import { createState, isLiftRaised, move } from '@/game/rules'
import type { GameEvent, GameState, Point, Stage } from '@/game/types'

describe('switchProgress', () => {
  const push = () => {
    const prev = createState(SLIDE_SWITCH_STAGE)
    return { prev, ...move(prev, 'right') }
  }
  const cells = switchCells(SLIDE_SWITCH_STAGE, 'a')

  it('상자가 스위치에 닿기 전에는 움직이지 않는다', () => {
    const { prev, state, events } = push()

    for (let t = 0; t <= 1; t += 0.02) {
      if (movingBox(prev, state, events, t) !== null) {
        expect(switchProgress(events, cells, true, t)).toBe(0)
      }
    }
  })

  it('상자가 닿은 뒤에 움직이기 시작해 이동이 끝나면 다 움직인다', () => {
    const { prev, state, events } = push()
    let started = 0
    let last = 0
    for (let t = 0; t <= 1; t += 0.02) {
      const progress = switchProgress(events, cells, true, t)
      expect(progress).toBeGreaterThanOrEqual(last)
      if (progress > 0 && started === 0) started = t
      last = progress
    }

    expect(movingBox(prev, state, events, started)).toBeNull()
    expect(switchProgress(events, cells, true, 1)).toBeCloseTo(1)
  })

  it('이 이동과 상관없는 칸은 이동 전체에 걸쳐 섞는다', () => {
    const { events } = push()

    expect(switchProgress(events, [{ x: 0, y: 1 }], true, 0.3)).toBeCloseTo(0.3)
    expect(switchProgress(events, [], true, 0.3)).toBeCloseTo(0.3)
  })

  it('큐브가 떠나서 풀리는 스위치는 이동이 시작할 때부터 움직인다', () => {
    const prev = move(createState(LIFT_STAGE), 'down').state
    const { events } = move(prev, 'right')
    const cells = switchCells(LIFT_STAGE, 'a')

    expect(switchProgress(events, cells, false, 0)).toBe(0)
    expect(switchProgress(events, cells, false, 0.2)).toBeGreaterThan(0)
    expect(switchProgress(events, cells, false, 1)).toBeCloseTo(1)
  })
})

describe('switchProgress 화약통이 터진 스위치', () => {
  const at = { x: 3, y: 0 }
  const events: GameEvent[] = [
    { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    { type: 'exploded', at, lowered: [], caught: [] },
    { type: 'lift', id: 'a', up: false },
  ]
  const total = durationOf(events)
  const gone = kegStart(events, moveSeconds(events, NO_SWAMP)) + KEG.flash
  const lift = (seconds: number) => switchProgress(events, [at], false, seconds / total)

  it('터지기 전에는 가만히 있다가 터진 뒤 0.3초에 다 움직인다', () => {
    expect(lift(gone - 0.01)).toBe(0)
    expect(lift(gone + SWITCH_SECONDS / 2)).toBeCloseTo(0.5, 5)
    expect(lift(gone + SWITCH_SECONDS)).toBeCloseTo(1, 5)
    expect(gone + SWITCH_SECONDS).toBeLessThan(total)
  })

  it('스위치도 터진 때부터 올라온다', () => {
    expect(pressProgress(events, at, false, (gone - 0.01) / total)).toBe(0)
    expect(pressProgress(events, at, false, 1)).toBe(1)
  })
})

describe('pressProgress', () => {
  const at = { x: 4, y: 0 }
  const push = () => {
    const prev = createState(SLIDE_SWITCH_STAGE)
    return { prev, ...move(prev, 'right') }
  }

  it('상자가 자리에 앉는 때에는 이미 다 눌려 있다', () => {
    const { prev, state, events } = push()
    let landed = 1
    for (let t = 1; t >= 0; t -= 0.01) {
      if (movingBox(prev, state, events, t) !== null) break
      landed = t
    }

    expect(pressProgress(events, at, true, landed)).toBeCloseTo(1)
  })

  it('얼음 돌도 닿을 때에 맞춰 눌리고 오는 동안에는 그대로다', () => {
    const stage: Stage = {
      ...SLIDE_SWITCH_STAGE,
      entities: [
        { type: 'iceStone', x: 1, y: 0 },
        ...SLIDE_SWITCH_STAGE.entities.filter((e) => e.type !== 'box'),
      ],
    }
    const { state, events } = move(createState(stage), 'right')

    expect(state.stones).toContainEqual(at)
    expect(pressProgress(events, at, true, 0.1)).toBe(0)
    expect(pressProgress(events, at, true, 1)).toBe(1)
  })

  it('상자가 오는 동안 눌리기 시작해 줄곧 깊어진다', () => {
    const { events } = push()
    let last = 0
    let started = 1
    for (let t = 0; t <= 1; t += 0.01) {
      const progress = pressProgress(events, at, true, t)
      expect(progress).toBeGreaterThanOrEqual(last)
      if (progress > 0 && last === 0) started = t
      last = progress
    }

    expect(started).toBeGreaterThan(0)
    expect(last).toBeCloseTo(1)
  })

  it('문과 발판보다 먼저 다 눌린다', () => {
    const { events } = push()
    const cells = switchCells(SLIDE_SWITCH_STAGE, 'a')
    const full = (read: (t: number) => number) => {
      for (let t = 0; t <= 1; t += 0.01) if (read(t) >= 1) return t
      return 1
    }

    expect(full((t) => pressProgress(events, at, true, t))).toBeLessThan(
      full((t) => switchProgress(events, cells, true, t)),
    )
  })

  it('이 이동과 상관없는 칸은 이동 전체에 걸쳐 섞는다', () => {
    const { events } = push()

    expect(pressProgress(events, { x: 0, y: 1 }, true, 0.3)).toBeCloseTo(0.3)
  })
})

describe('passDip', () => {
  const stage: Stage = {
    version: 1,
    id: 'test-pass-switch',
    name: '지나치는 스위치',
    heights: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
    ice: ['.###.', '.....'],
    start: { x: 0, y: 0 },
    goal: { x: 4, y: 1 },
    entities: [
      { type: 'switch', x: 2, y: 0, target: 'a' },
      { type: 'door', id: 'a', x: 0, y: 1 },
    ],
  }
  const at = { x: 2, y: 0 }
  const dips = (from: typeof stage.start, dir: 'right' | 'left') => {
    const { events } = move(createState({ ...stage, start: from }), dir)
    return Array.from({ length: 101 }, (_, i) => passDip(events, at, i / 100))
  }

  it('미끄러져 지나가는 동안 살짝 눌렸다가 돌아온다', () => {
    const values = dips({ x: 0, y: 0 }, 'right')

    expect(Math.max(...values)).toBeCloseTo(1, 1)
    expect(values[0]).toBe(0)
    expect(values[100]).toBe(0)
  })

  it('미끄러지지 않고 닿지 않는 칸은 그대로다', () => {
    const { events } = move(createState(stage), 'down')

    expect(passDip(events, at, 0.5)).toBe(0)
    expect(Math.max(...dips({ x: 3, y: 0 }, 'right'))).toBe(0)
  })

  it('걸어 들어온 스위치 칸에서 바로 미끄러져 나가도 같다', () => {
    const { events } = move(createState({ ...stage, start: { x: 4, y: 0 } }), 'left')
    const values = Array.from({ length: 101 }, (_, i) => passDip(events, { x: 3, y: 0 }, i / 100))

    expect(Math.max(...values)).toBeGreaterThan(0.5)
    expect(values[100]).toBe(0)
  })

  it('스위치 위에서 출발해 미끄러지면 지나친 것으로 치지 않는다', () => {
    const { events } = move(createState({ ...stage, start: { x: 2, y: 0 } }), 'right')

    expect(Math.max(...Array.from({ length: 101 }, (_, i) => passDip(events, at, i / 100)))).toBe(0)
  })

  it('지나가는 상자도 같다', () => {
    const boxStage: Stage = {
      ...stage,
      entities: [...stage.entities, { type: 'box', x: 1, y: 0 }],
    }
    const { events } = move(createState(boxStage), 'right')
    const values = Array.from({ length: 101 }, (_, i) => passDip(events, at, i / 100))

    expect(Math.max(...values)).toBeGreaterThan(0.5)
  })
})

describe('ridePhase', () => {
  const stage: Stage = {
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
  }

  it('막대가 함께 얹힌 두 발판은 나중 스위치에 맞춰 같이 오른다', () => {
    const before = (['left', 'right', 'right'] as const).reduce(
      (s, d) => move(s, d).state,
      createState(stage),
    )
    const { state, events } = move(before, 'right')

    expect(isLiftRaised(state, 'a')).toBe(true)
    for (let t = 0; t <= 1; t += 0.05) {
      expect(ridePhase(state, events, { x: 2, y: 0 }, t, NO_SWAMP)).toBeCloseTo(
        ridePhase(state, events, { x: 3, y: 0 }, t, NO_SWAMP),
      )
    }
  })
})

describe('갈고리가 나가는 수의 스위치', () => {
  // switches에 이어진 문이 있는 판에서 넷째 칸 상자를 끄는 수
  const pull = (switches: Point[]) => {
    const { events } = hookShot(
      'right',
      { boxes: [onLine('right', 4)] },
      {
        entities: [
          { type: 'hook', x: 6, y: 6 },
          ...switches.map((p) => ({ type: 'switch' as const, ...p, target: 'a' })),
          { type: 'door', x: 0, y: 3, id: 'a' },
        ],
      },
    )
    const { times } = hookShotOf(events)!
    const total = durationOf(events)
    return {
      times,
      door: (pressed: boolean, now: number) =>
        switchProgress(events, switches, pressed, now / total),
      plate: (p: Point, pressed: boolean, now: number) =>
        pressProgress(events, p, pressed, now / total),
    }
  }

  it('끌려온 상자가 앉으며 스위치가 눌리고 그때부터 문이 열린다', () => {
    const at = onLine('right', 1)
    const { times, door, plate } = pull([at])

    expect(plate(at, true, times.seated - 0.07)).toBe(0)
    expect(plate(at, true, times.seated)).toBeCloseTo(1)
    expect(door(true, times.seated)).toBeCloseTo(0)
    expect(door(true, times.seated + SWITCH_SECONDS)).toBeCloseTo(1)
  })

  it('끌려간 상자가 떠나며 스위치가 풀리고 다 앉은 때부터 문이 닫힌다', () => {
    const at = onLine('right', 4)
    const { times, door, plate } = pull([at])

    expect(plate(at, false, times.drag)).toBeCloseTo(0)
    expect(plate(at, false, times.drag + 0.06)).toBeCloseTo(1)
    expect(door(false, times.seated)).toBeCloseTo(0)
    expect(door(false, times.seated + SWITCH_SECONDS)).toBeCloseTo(1)
  })

  it('큐브가 떠나 닫히는 문은 갈고리를 안 기다리고, 둘 다 떠나면 늦은 쪽부터 닫힌다', () => {
    const own = pull([onLine('right', -1)])
    const both = pull([onLine('right', -1), onLine('right', 4)])

    expect(own.door(false, 0.15)).toBeCloseTo(0.5)
    expect(own.door(false, SWITCH_SECONDS)).toBeCloseTo(1)
    expect(both.door(false, both.times.seated)).toBeCloseTo(0)
  })
})

describe('눈에 들킨 수의 스위치와 문', () => {
  const [INSIDE, BESIDE, DOOR] = [
    { x: 3, y: 2 },
    { x: 3, y: 3 },
    { x: 6, y: 4 },
  ]
  type Played = ReturnType<typeof enterSight>

  // 스위치가 switches에 있고 그 문이 door에 있는 판에서 위로 (3, 2)에 들었다 나오는 수
  const enter = (switches: Point[], door = DOOR, state: Partial<GameState> = {}) =>
    enterSight(
      'up',
      {
        entities: [
          ...switches.map((p) => ({ type: 'switch' as const, ...p, target: 'a' })),
          { type: 'door', ...door, id: 'a' },
        ],
      },
      state,
    )

  const looks = ({ prev, game, events }: Played, p: Point) =>
    Array.from({ length: 121 }, (_, i) => {
      const look = switchLookOf(
        {
          before: prev,
          moving: true,
          dropping: false,
          progress: i / 120,
          home: false,
          cube: { cell: BESIDE, ...BESIDE, direction: 'up', angle: 0, lift: 0 },
          cubeLevel: 1,
          cubeSink: 0,
          cubeSquash: '',
          bar: { roll: null },
        },
        { stage: game.stage, game, events, t: i / 120, swampSeconds: NO_SWAMP, back: 0 },
      )
      return look({ p, h: 1 }).device
    })
  const doors = (played: Played, door = DOOR) => looks(played, door).map((d) => d.doorDepth)
  const plates = (played: Played, p: Point) => looks(played, p).map((d) => d.switchDepth)

  it('들어섰던 스위치는 절반 눌렸다 올라오고 문은 4분의 1만 내려갔다 돌아온다', () => {
    const played = enter([INSIDE])
    const [plate, door] = [plates(played, INSIDE), doors(played)]

    for (const depth of [plate[0], plate[120]]) expect(depth).toBeCloseTo(9)
    expect(Math.min(...plate)).toBeCloseTo(5.5, 1)
    for (const depth of [door[0], door[120]]) expect(depth).toBeCloseTo(TILE.layer)
    expect(Math.min(...door)).toBeCloseTo(TILE.layer * 0.75, 1)
  })

  it('떠났다 돌아온 스위치는 절반 올라왔다 눌리고 혼자 열어 둔 문도 4분의 1만 올라온다', () => {
    const played = enter([BESIDE])
    const [plate, door] = [plates(played, BESIDE), doors(played)]

    for (const depth of [plate[0], plate[120]]) expect(depth).toBeCloseTo(2)
    expect(Math.max(...plate)).toBeCloseTo(5.5, 1)
    for (const depth of [door[0], door[120]]) expect(depth).toBeCloseTo(0)
    expect(Math.max(...door)).toBeCloseTo(TILE.layer / 4, 1)
  })

  it.each<[string, Played, Point]>([
    [
      '상자가 누른 다른 스위치',
      enter([BESIDE, { x: 0, y: 0 }], DOOR, { boxes: [{ x: 0, y: 0 }] }),
      DOOR,
    ],
    ['들어선 다른 스위치', enter([BESIDE, INSIDE]), DOOR],
    ['들어선 큐브', enter([BESIDE], INSIDE), INSIDE],
  ])('%s가 열어 두는 문은 스위치를 떠났다 돌아와도 그대로다', (_, played, door) => {
    expect(Math.max(...doors(played, door).map(Math.abs))).toBe(0)
  })

  it('들어선 스위치는 얼음에 지나칠 때처럼 0.28초 동안 꿈틀한다', () => {
    const { events } = enter([INSIDE])
    const total = durationOf(events)
    const moving = Array.from({ length: 1000 }, (_, i) => (total * i) / 1000).filter(
      (s) => thrownDip(events, INSIDE, s / total) > 0.001,
    )

    expect(moving.at(-1)! - moving[0]).toBeCloseTo(0.28, 2)
  })

  it('되짚다 내려앉는 스위치는 닿을 때 절반 눌렸다 올라온다', () => {
    for (const [cells, back] of [
      [1, 1],
      [2, 2],
      [3, 2],
    ]) {
      const at = throwBack('right', 'down', cells).at(-back, 0)
      const played = throwBack('right', 'down', cells, 1, [{ type: 'switch', ...at, target: 'a' }])
      const landing = landingsOf(throwOf(played.events)!)[back - 1]
      const plate = plates(played, at)
      const touched = Math.round((landing.at / durationOf(played.events)) * 120)

      expect(plate[touched]).toBeCloseTo(5.5, 0)
      expect(plate[120]).toBeCloseTo(9)
      expect(plate[touched - 25]).toBeCloseTo(9, 1)
    }
  })

  it('들어선 칸과 온 칸이 아닌 스위치는 그대로다', () => {
    const { events } = enter([INSIDE])

    for (let t = 0; t <= 1; t += 0.05) expect(thrownDip(events, { x: 0, y: 0 }, t)).toBe(0)
  })

  it('밀려난 상자가 누르던 스위치는 큐브가 튕겨 나갈 때 올라오고 그 문이 닫힌다', () => {
    const played = enter([INSIDE], DOOR, { boxes: [INSIDE] })
    const [plate, door] = [plates(played, INSIDE), doors(played)]
    const leave = (throwOf(played.events)!.from / durationOf(played.events)) * 120

    expect(played.game.boxes).toEqual([{ x: 3, y: 1 }])
    plate.slice(0, Math.floor(leave)).forEach((depth) => expect(depth).toBeCloseTo(2))
    expect([plate[120], door[0], door[120]]).toEqual([9, 0, TILE.layer])
    for (let i = 1; i <= 120; i += 1) expect(plate[i]).toBeGreaterThanOrEqual(plate[i - 1])
  })
})
