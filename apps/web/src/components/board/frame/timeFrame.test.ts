import { describe, expect, it } from 'vitest'

import { TURN_SECONDS } from './barFrame'
import { playerFrame } from './cubeFrame'
import { GAZE, REACH, THROW } from './eyeTimeFrame'
import { SECONDS, totalSeconds } from './pathFrame'
import { stepProgress } from './progressFrame'
import { swampTime } from './swampFrame'
import {
  CHAIN_STAGE,
  DRY_STAGE,
  EYE_STAGE,
  HOP_STAGE,
  ICE_STAGE,
  PLANT,
  PLUG_STAGE,
  RIDE,
  SEED_STAGE,
  SLUICE_ICE_STAGE,
  SLUICE_STAGE,
  SLUICE_WHIRL_STAGE,
  STAGE,
  STONE_STAGE,
  TRAM_STAGE,
  WARP_STAGE,
  WHIRL_STAGE,
  board,
  enterSight,
  enterSwamp,
  gust,
  hookShot,
  hop,
  lastMove,
  leaveSight,
  leaveSwamp,
  nightAt,
  onLine,
  ride,
  sinkBox,
  struggleSwamp,
  throwAtBar,
  throwBeside,
} from './testStages'
import {
  FLOAT_RISE,
  FREEZE_SECONDS,
  MELT_SECONDS,
  NO_SWAMP,
  PLUG,
  PULL_SECONDS,
  SLUICE,
  SWITCH_SECONDS,
  barShoveOf,
  crackLeave,
  durationOf,
  hookShotOf,
  moveSeconds,
  pickUpAt,
  playerSegments,
  plugStart,
  pullStart,
  restSeconds,
  shoveFrom,
  shoveOf,
  sluiceStart,
  throwOf,
  touchAt,
} from './timeFrame'
import { barCells, createState, move } from '@/game/rules'
import type { Direction, GameEvent, GameState, Stage } from '@/game/types'

const slide = (ice: string) => {
  const prev = createState({ ...ICE_STAGE, ice: [ice] })
  return { prev, ...move(prev, 'right') }
}

// durationOf로 알 수 없는 큐브가 멈추는 때, 서리가 다 옅어질 때까지 이어지는 연출 탓
const slideSeconds = (ice: string) => {
  const { prev, state, events } = slide(ice)
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2
    if (playerFrame(prev, state, events, mid).x >= state.player.x) hi = mid
    else lo = mid
  }
  return hi * durationOf(events) - 0.24
}

describe('durationOf', () => {
  it('이벤트 중 가장 긴 연출 시간을 쓴다', () => {
    expect(
      durationOf([
        { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
        { type: 'cleared' },
      ]),
    ).toBe(0.24)
    expect(durationOf([])).toBe(0)
  })

  it('미끄러지면 칸 수가 늘수록 연출이 길어진다', () => {
    const prev = createState(ICE_STAGE)
    const { events } = move(prev, 'right')

    expect(events.some((e) => e.type === 'slid')).toBe(true)
    expect(durationOf(events)).toBeGreaterThan(durationOf(slide('.#...').events))
    expect(durationOf(slide('.#...').events)).toBeGreaterThan(0.24)
  })

  it('미끄러지는 속도는 칸 수와 상관없이 같다', () => {
    expect(slideSeconds('.#...')).toBeCloseTo(slideSeconds('.###.') / 3, 2)
  })

  it('한 칸 미끄러지는 시간이 한 칸 걷는 시간보다 짧다', () => {
    const stage: Stage = { ...ICE_STAGE, ice: ['.#...'] }
    const prev = createState(stage)
    const { events } = move(prev, 'right')

    expect(durationOf(events)).toBeLessThan(0.24 * 2)
  })
})

describe('durationOf 순간이동', () => {
  it('순간이동하는 이동이 같은 길이의 보통 이동보다 길다', () => {
    const bare: Stage = { ...WARP_STAGE, entities: [] }
    const { events } = move(createState(WARP_STAGE), 'right')

    expect(durationOf(events)).toBeGreaterThan(durationOf(move(createState(bare), 'right').events))
  })
})

const WALK = durationOf([{ type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }])

describe('durationOf 움직이는 발판', () => {
  it('발판만 가는 이동은 한 칸 걷는 이동과 길이가 같다', () => {
    const { events } = ride()

    expect(events.every((e) => e.type === 'tram')).toBe(true)
    expect(durationOf(events)).toBe(WALK)
  })

  it('옆에서 걷기만 하는 이동은 발판 때문에 길어지지 않는다', () => {
    const { events } = move(createState(TRAM_STAGE), 'down')

    expect(events.some((e) => e.type === 'tram')).toBe(true)
    expect(durationOf(events)).toBe(WALK)
  })

  it('올라타는 이동은 걷기와 발판 가기를 이어 붙인 길이다', () => {
    const { events } = board()

    expect(durationOf(events)).toBeGreaterThan(WALK)
    expect(durationOf(events)).toBeCloseTo(WALK + durationOf(ride().events))
  })
})

describe('durationOf 늪', () => {
  it('늪이 없는 판은 지금까지와 길이가 같다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'right')

    expect(swampTime(prev, state)).toEqual({ lead: 0, tail: 0 })
    expect(durationOf(events, swampTime(prev, state))).toBe(durationOf(events))
    expect(durationOf(events)).toBe(WALK)
  })

  it('늪에 들어가는 이동은 걷고 나서 가라앉는 만큼 길다', () => {
    const { prev, state, events } = enterSwamp()

    expect(swampTime(prev, state).lead).toBe(0)
    expect(durationOf(events, swampTime(prev, state))).toBeGreaterThan(WALK)
  })

  it('버둥거리는 이동은 제자리라도 연출 시간이 있다', () => {
    const { prev, state, events } = struggleSwamp()

    expect(events).toEqual([{ type: 'struggled', at: { x: 2, y: 0 } }])
    expect(swampTime(prev, state)).toEqual({ lead: 0, tail: 0 })
    expect(durationOf(events)).toBeGreaterThan(0)
  })

  it('늪에서 나오는 이동은 뽑혀 나오기를 기다린 뒤 걷는다', () => {
    const { prev, state, events } = leaveSwamp()

    expect(swampTime(prev, state).lead).toBeGreaterThan(0)
    expect(durationOf(events, swampTime(prev, state))).toBeCloseTo(
      WALK + swampTime(prev, state).lead,
    )
  })

  it('상자가 가라앉는 이동은 밀기가 끝난 뒤까지 이어진다', () => {
    const { prev, state, events } = sinkBox()

    expect(events.some((e) => e.type === 'sank')).toBe(true)
    expect(durationOf(events, swampTime(prev, state))).toBeGreaterThan(WALK)
  })
})

describe('durationOf 버섯', () => {
  it('간 칸 수와 갓에 머문 횟수만큼 길어진다', () => {
    const one = hop(HOP_STAGE)
    const two = hop(CHAIN_STAGE)

    expect(one.state.player).toEqual({ x: 3, y: 0 })
    expect(two.state.player).toEqual({ x: 5, y: 0 })
    // 세 칸과 머무름 한 번이 4, 다섯 칸과 머무름 두 번이 7
    expect(durationOf(two.events) / durationOf(one.events)).toBeCloseTo(7 / 4)
    expect(durationOf(two.events)).toBeGreaterThan(durationOf(one.events))
  })

  it('머무름이 없는 이동은 길이가 그대로다', () => {
    const prev = createState(STAGE)

    expect(durationOf(move(prev, 'right').events)).toBeCloseTo(0.24)
  })

  it('버섯이 없는 이동은 길이가 그대로다', () => {
    const prev = createState(STAGE)
    const { events } = move(prev, 'right')

    expect(durationOf(events)).toBeCloseTo(0.24)
  })

  it('시드는 것은 이동을 길게 만들지 않는다', () => {
    expect(durationOf(hop(DRY_STAGE).events)).toBeCloseTo(durationOf(hop(CHAIN_STAGE).events))
  })
})

describe('durationOf 씨앗', () => {
  it('심는 수는 턱에 부딪히고 씨앗이 떨어질 때까지 0.44초다', () => {
    const { events } = lastMove(SEED_STAGE, PLANT)

    expect(durationOf(events)).toBeCloseTo(0.44)
  })

  it('남은 수만 줄어드는 수는 늘어나지 않는다', () => {
    const { events } = lastMove(SEED_STAGE, [...PLANT, 'left'])

    expect(durationOf(events)).toBeCloseTo(0.24)
  })

  it('솟는 수에만 이동 뒤에 솟는 시간을 더한다', () => {
    const { events } = lastMove(SEED_STAGE, RIDE)

    expect(durationOf(events)).toBeCloseTo(0.24 + 0.36)
  })
})

describe('durationOf 바람', () => {
  it('밀리는 한 칸과 버팀은 내 이동 연출 뒤에 제 시간을 더한다', () => {
    const blown = gust()
    const braced = gust({
      heights: [
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    })

    expect(durationOf(blown.events)).toBeCloseTo(0.24 + 0.3)
    expect(durationOf(braced.events)).toBeCloseTo(0.24 + 0.3)
  })
})

const pulledOf = (events: GameEvent[]) =>
  events.filter((e): e is Extract<GameEvent, { type: 'pulled' }> => e.type === 'pulled')

describe('pullStart', () => {
  it('땅 위를 걷는 수에 끌린 배는 처음부터 가고 연출 시간은 끌리는 시간이다', () => {
    const { events } = lastMove(WHIRL_STAGE, ['left'])

    expect(pulledOf(events).map(() => pullStart(events))).toEqual([0, 0])
    expect(durationOf(events)).toBeCloseTo(PULL_SECONDS)
  })

  it('큐브가 내린 배와 그 뒤에 붙은 배는 큐브가 반쯤 굴러 나간 뒤 같이 출발한다', () => {
    const { events } = lastMove(WHIRL_STAGE, ['down', 'up'])

    expect(pulledOf(events).map(() => pullStart(events))).toEqual([0.12, 0.12])
    expect(durationOf(events)).toBeCloseTo(0.12 + PULL_SECONDS)
  })

  it('이 수에 띄운 배가 물에 다 내려앉은 뒤 앞의 배들과 같이 출발한다', () => {
    const { events } = lastMove({ ...WHIRL_STAGE, start: { x: 5, y: 3 } }, ['up'])

    expect(pullStart(events)).toBeCloseTo(SECONDS.floated)
    expect(durationOf(events)).toBeCloseTo(SECONDS.floated + PULL_SECONDS)
  })
})

describe('plugStart', () => {
  it('마개 수는 밀기 시작부터 막히기까지 제 시간을 더한다', () => {
    const { events } = lastMove(PLUG_STAGE, ['down'])

    expect(plugStart(events)).toBe(0)
    expect(durationOf(events)).toBeCloseTo(PLUG.push + PLUG.suck + PLUG.close)
  })

  it('막지 않는 수는 null이다', () => {
    expect(plugStart(lastMove(WHIRL_STAGE, ['left']).events)).toBeNull()
  })
})

describe('durationOf 얼음 돌', () => {
  it('얼음 돌을 미는 길은 상자를 미는 길과 같은 시간이고 얼음이 바뀌면 덮이는 시간까지, 물로 들어가면 수면에 닿은 뒤 덮이는 시간까지 이어진다', () => {
    const land = lastMove(
      { ...STONE_STAGE, start: { x: 0, y: 1 }, entities: [{ type: 'iceStone', x: 1, y: 1 }] },
      ['right'],
    )
    const floated = lastMove(STONE_STAGE, ['down'])

    expect(durationOf(land.events)).toBeCloseTo(Math.max(SECONDS.pushed, FREEZE_SECONDS))
    expect(durationOf(floated.events)).toBeCloseTo(SECONDS.floated * FLOAT_RISE + FREEZE_SECONDS)
  })

  it('녹아 사라지는 수는 이동 몫이 끝난 뒤 녹는 시간을 더한다', () => {
    const { events } = lastMove({ ...STONE_STAGE, rules: { melt: 1 } }, ['down', 'left'])

    expect(events).toContainEqual({ type: 'melted', at: { x: 2, y: 2 } })
    expect(durationOf(events)).toBeCloseTo(moveSeconds(events, { lead: 0, tail: 0 }) + MELT_SECONDS)
    expect(
      stepProgress(events, moveSeconds(events, { lead: 0, tail: 0 }) / durationOf(events)),
    ).toBe(1)
  })
})

describe('pullStart 얼음 돌', () => {
  // (4,2) 소용돌이가 왼쪽 줄을 끄는 판, (2,1) 돌을 아래로 띄우면 같은 수에 한 칸 끌림
  const WHIRL_STONE: Stage = {
    ...STONE_STAGE,
    entities: [
      { type: 'whirlpool', x: 4, y: 2 },
      { type: 'iceStone', x: 2, y: 1 },
    ],
  }

  it('큐브가 돌이 얼린 칸에서 미끄러져 나가는 수에는 다 지나간 뒤 돌이 끌린다', () => {
    // (2,2) 뜬 돌 왼쪽 언 칸 (1,2)로 내려서서 (1,3)까지 미끄러짐
    const stage: Stage = {
      ...STONE_STAGE,
      heights: [
        [1, 1, 1, 1, 1, 1, 1],
        [1, 1, 1, 1, 1, 1, 1],
        [1, 0, 0, 0, 0, 0, 1],
        [1, 1, 1, 1, 1, 1, 1],
      ],
      start: { x: 1, y: 1 },
      goal: { x: 6, y: 3 },
      entities: [
        { type: 'iceStone', x: 2, y: 2 },
        { type: 'whirlpool', x: 5, y: 2 },
      ],
    }
    const { events } = lastMove(stage, ['down'])

    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['slid', 'stonePulled']))
    expect(pullStart(events)).toBeCloseTo(SECONDS.moved + 0.14)
  })

  it('이 수에 띄운 돌은 물에 잠겼다 다 떠오른 뒤 끌리기 시작한다', () => {
    const { events } = lastMove(WHIRL_STONE, ['down'])
    const pulled = events.find((e) => e.type === 'stonePulled')

    expect(pulled).toEqual({ type: 'stonePulled', from: { x: 2, y: 2 }, to: { x: 3, y: 2 } })
    expect(pullStart(events)).toBeCloseTo(SECONDS.floated)
    expect(durationOf(events)).toBeCloseTo(SECONDS.floated + PULL_SECONDS)
  })
})

describe('durationOf 수위', () => {
  it('물이 바뀌는 수는 움직임이 다 끝난 뒤 꼭지와 수면 시간을 더한다', () => {
    const up = lastMove(SLUICE_STAGE, ['left'])
    const down = lastMove(SLUICE_STAGE, ['left', 'down'])

    expect(sluiceStart(up.events)).toBeCloseTo(SECONDS.moved)
    expect(sluiceStart(down.events)).toBeCloseTo(SECONDS.moved)
    expect(durationOf(up.events)).toBeCloseTo(SECONDS.moved + SLUICE.tap + SLUICE.level)
    expect(durationOf(down.events)).toBeCloseTo(SECONDS.moved + SLUICE.tap + SLUICE.level)
  })

  it('물이 그대로인 수는 꼭지와 수면 시간이 없다', () => {
    const { events } = lastMove(SLUICE_STAGE, ['down'])

    expect(sluiceStart(events)).toBeNull()
    expect(durationOf(events)).toBeCloseTo(SECONDS.fell)
  })

  it('새로 언 칸은 수면이 반쯤 오른 때부터 덮인다', () => {
    const { events } = lastMove(SLUICE_ICE_STAGE, ['left'])

    expect(events).toContainEqual({ type: 'froze', cells: [{ x: 1, y: 1 }] })
    expect(durationOf(events)).toBeCloseTo(
      SECONDS.moved + SLUICE.tap + SLUICE.level * SLUICE.afloat + FREEZE_SECONDS,
    )
  })

  it('물이 올라 잠기는 땅에서 새로 뜬 배는 수면이 다 오른 뒤 끌린다', () => {
    const { events } = lastMove(SLUICE_WHIRL_STAGE, ['left'])
    const pulled = events.find((e) => e.type === 'pulled')
    const end = SECONDS.moved + SLUICE.tap + SLUICE.level

    expect(pulled).toEqual({ type: 'pulled', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } })
    expect(pullStart(events)).toBeCloseTo(end)
    expect(durationOf(events)).toBeCloseTo(end + PULL_SECONDS)
  })
})

describe('갈고리가 나가는 수', () => {
  // 갈고리만 없는 같은 수
  const bare = (direction: Direction, state = {}, stage: Partial<Stage> = {}) => {
    const { prev } = hookShot(direction, state, stage)
    const plain = {
      ...prev,
      stage: { ...prev.stage, entities: prev.stage.entities.filter((e) => e.type !== 'hook') },
    }
    return { prev: plain, ...move(plain, direction) }
  }

  it.each<Direction>(['right', 'down', 'left', 'up'])(
    '%s 큐브가 걷는 빠르기와 이동 몫은 갈고리가 없는 수와 같다',
    (direction) => {
      const state = { boxes: [onLine(direction, 4)] }
      const { prev, game, events } = hookShot(direction, state)
      const plain = bare(direction, state)

      expect(events.some((e) => e.type === 'hooked')).toBe(true)
      expect(plain.events.some((e) => e.type === 'hooked')).toBe(false)
      expect(playerSegments(events)).toEqual(playerSegments(plain.events))
      expect(moveSeconds(events, { lead: 0, tail: 0 })).toBe(
        moveSeconds(plain.events, { lead: 0, tail: 0 }),
      )
      for (const s of [0, 0.05, 0.1, 0.15, 0.2, 0.239]) {
        const at = playerFrame(prev, game, events, s / durationOf(events))
        const was = playerFrame(plain.prev, plain.state, plain.events, s / durationOf(plain.events))
        expect([at.x, at.y, at.angle]).toEqual([
          expect.closeTo(was.x, 6),
          expect.closeTo(was.y, 6),
          expect.closeTo(was.angle, 6),
        ])
      }
    },
  )

  it('큐브가 다 올라선 뒤, 같은 수에 민 것도 멈춘 뒤에 나간다', () => {
    const start = (state: Parameters<typeof hookShot>[1]) =>
      hookShotOf(hookShot('right', state).events)?.times.start

    expect(start({})).toBeCloseTo(0.24)
    expect(start({ boxes: [onLine('right', 0)] })).toBeCloseTo(SECONDS.pushed)
    expect(start({ kegs: [{ ...onLine('right', 0), fuse: false, lit: 0 }] })).toBeCloseTo(
      SECONDS.pushed,
    )
    // 민 해골은 갈라졌다 다시 붙은 뒤
    expect(start({ skulls: [onLine('right', 0)] })).toBeCloseTo(0.5)
  })

  it('다른 것이 없으면 받침에 꽂힐 때 수가 끝난다', () => {
    const { events } = hookShot('left', { boxes: [onLine('left', 4)] })

    expect(durationOf(events)).toBe(hookShotOf(events)?.times.end)
  })

  it('끌려온 것은 끌리기 시작하는 때 떠나고 다 앉은 때 닿는다', () => {
    const { events } = hookShot('right', { boxes: [onLine('right', 4)] })
    const times = hookShotOf(events)!.times

    expect(touchAt(events, onLine('right', 4))).toEqual({ arrive: null, leave: times.drag })
    expect(touchAt(events, onLine('right', 1))).toEqual({ arrive: times.seated, leave: null })
  })

  it('끌려온 상자가 누른 스위치의 문은 다 앉은 뒤 열릴 시간을 남긴다', () => {
    const { events } = hookShot(
      'right',
      { boxes: [onLine('right', 4)] },
      {
        entities: [
          { type: 'hook', x: 6, y: 6 },
          { type: 'switch', ...onLine('right', 1), target: 'a' },
          { type: 'door', x: 0, y: 3, id: 'a' },
        ],
      },
    )

    expect(events.some((e) => e.type === 'door' && e.open)).toBe(true)
    expect(durationOf(events)).toBeCloseTo(hookShotOf(events)!.times.seated + SWITCH_SECONDS)
  })

  it('어둠에 걷는 해골은 빈 갈고리가 받침에 꽂힌 뒤 걷는다', () => {
    const { events } = hookShot('right', { moves: 4, skulls: [{ x: 2, y: 2 }] }, { id: '23-1' })
    const walked = events.find((e) => e.type === 'skullWalked')
    const times = hookShotOf(events)!.times

    expect(walked?.type === 'skullWalked' && touchAt(events, walked.to).arrive).toBeCloseTo(
      times.end + 0.24,
    )
    expect(durationOf(events)).toBeCloseTo(times.end + 0.24)
  })
})

describe('눈에 들킨 수', () => {
  const p = (x: number, y: number) => ({ x, y })

  it('다 들어선 뒤 잠깐 멈췄다가 튕겨 나오고 거기서 수가 끝난다', () => {
    const { events } = enterSight('up')
    const { from, to } = throwOf(events)!

    expect(from).toBeCloseTo(SECONDS.moved + THROW.pause)
    expect(to).toBeCloseTo(from + THROW.cell)
    expect(durationOf(events)).toBeCloseTo(to)
    expect(moveSeconds(events, NO_SWAMP)).toBeCloseTo(to)
  })

  it('들키지 않은 수는 null이다', () => {
    expect(throwOf(move(createState(STAGE), 'right').events)).toBeNull()
  })

  // 밀린 물건이 가는 (3, 1)의 높이
  const beyond = (level: number): Partial<Stage> => ({
    heights: EYE_STAGE.heights.map((row, y) => row.map((h, x) => (x === 3 && y === 1 ? level : h))),
  })
  const BAR = { length: 2 as const, level: 1, heat: null }

  it.each<[string, string, Partial<Stage>, Partial<GameState>]>([
    ['상자', 'pushed', {}, { boxes: [p(3, 2)] }],
    ['낮은 땅으로 떨어지는 상자', 'pushed', beyond(0), { boxes: [p(3, 2)] }],
    ['구덩이를 메우는 상자', 'pushed', beyond(-1), { boxes: [p(3, 2)] }],
    ['해골', 'skullPushed', {}, { skulls: [p(3, 2)] }],
    ['화약통', 'kegPushed', {}, { kegs: [{ ...p(3, 2), fuse: false, lit: 0 }] }],
    [
      '낮은 땅으로 떨어지는 화약통',
      'kegPushed',
      beyond(0),
      { kegs: [{ ...p(3, 2), fuse: false, lit: 0 }] },
    ],
    ['곧게 밀리는 막대', 'barPushed', {}, { bars: [{ ...BAR, ...p(3, 1), dir: 'down' }] }],
    ['도는 막대', 'barPushed', {}, { bars: [{ ...BAR, ...p(3, 2), dir: 'right' }] }],
  ])(
    '밀며 든 것이 %s일 때도 다 들어서면 그냥 든 수만큼만 멈췄다가 튕겨 나온다',
    (_, type, stage, state) => {
      const { events } = enterSight('up', stage, state)

      expect(events.map((e) => e.type)).toContain(type)
      const { own, from } = throwOf(events)!
      expect(from - totalSeconds(playerSegments(own))).toBeCloseTo(THROW.pause)
    },
  )

  it('밀어 메운 구덩이로 시선이 온 칸까지 이어진 수는 상자가 앉고 시선이 닿은 뒤 튕긴다', () => {
    const heights = EYE_STAGE.heights.map((row, y) =>
      row.map((h, x) => (x === 3 && y === 2 ? -1 : h)),
    )
    const prev = {
      ...createState({ ...EYE_STAGE, heights }),
      player: p(5, 2),
      boxes: [p(4, 2)],
    }
    const thrown = throwOf(move(prev, 'left').events)!

    expect(thrown.event.via).toEqual([p(5, 2)])
    expect(thrown.from).toBeCloseTo(SECONDS.filled + REACH.filled + THROW.pause)
  })

  it('밝아져 들킨 수는 눈이 다 뜬 뒤 튕기고 도는 눈은 다 돌고 새 시선이 나타난 뒤 튕긴다', () => {
    const turned = leaveSight({
      rules: { turn: true },
      entities: [{ type: 'eye', x: 4, y: 0, dir: 'right' }],
    })

    expect(throwOf(leaveSight().events)?.from).toBeCloseTo(GAZE.lid + REACH.dawn + THROW.pause)
    expect(throwOf(turned.events)?.from).toBeCloseTo(GAZE.turn + GAZE.ray + THROW.pause)
  })

  it('안 들킨 수는 눈이 다 돌 때까지만 이어지고 안 도는 판은 늘어나지 않는다', () => {
    const dawn = (stage: Stage) => lastMove(stage, ['right'], nightAt(7, stage)).events

    expect(durationOf(dawn(EYE_STAGE))).toBeCloseTo(SECONDS.moved)
    expect(durationOf(dawn({ ...EYE_STAGE, rules: { turn: true } }))).toBeCloseTo(GAZE.turn)
  })

  it('들킨 칸은 들어선 때 닿고 튕겨 나갈 때 떠나며 온 칸은 다 튕겨 나온 때 닿는다', () => {
    const { events } = enterSight('up')
    const { from, to } = throwOf(events)!

    expect(touchAt(events, p(3, 2))).toEqual({ arrive: SECONDS.moved, leave: from })
    expect(touchAt(events, p(3, 3))).toEqual({ arrive: to, leave: 0 })
  })

  it('큐브를 가리던 해골이 비키는 수는 해골이 다 걸은 뒤 튕겨 나간다', () => {
    // 사다리를 돌아가느라 줄 밖으로 나가는 해골
    const { events } = leaveSight({}, { player: p(5, 3), skulls: [p(1, 2)], ladders: [p(3, 2)] })
    const walked = events.find((e) => e.type === 'skullWalked')!

    expect(throwOf(events)!.from).toBeGreaterThanOrEqual(
      touchAt(events, walked.to).arrive! + THROW.pause,
    )
  })

  it('도착 칸의 해골은 큐브가 닿을 때 밀리기 시작하고 다 밀린 뒤 수가 끝난다', () => {
    const { events } = throwBeside('down', {}, { skulls: [p(3, 3)] })
    const { from, to } = throwOf(events)!
    const pushed = events.find((e) => e.type === 'skullPushed')!

    expect(shoveFrom(events).start).toBeGreaterThan(from)
    expect(shoveFrom(events).start).toBeLessThan(to)
    expect(durationOf(events)).toBeGreaterThan(touchAt(events, pushed.to).arrive!)
    expect(shoveFrom(leaveSight().events).start).toBeGreaterThan(0)
    expect(shoveFrom(move(createState(STAGE), 'right').events).start).toBe(0)
  })

  it.each<[string, Partial<GameState>]>([
    ['상자', { boxes: [p(3, 3)] }],
    ['화약통', { kegs: [{ ...p(3, 3), fuse: false, lit: 0 }] }],
  ])(
    '옆 칸의 %s은 큐브가 닿을 때 밀리기 시작하고 다 앉은 뒤 그 스위치가 연 문까지 열리고 끝난다',
    (_, state) => {
      const stage: Partial<Stage> = {
        entities: [
          { type: 'eye', x: 0, y: 2, dir: 'right' },
          { type: 'switch', ...p(3, 4), target: 'a' },
          { type: 'door', ...p(6, 4), id: 'a' },
        ],
      }
      const plain = throwBeside('down', {}, state).events
      const pressing = throwBeside('down', stage, state).events
      const { from, to } = throwOf(plain)!
      const shove = shoveOf(plain)!

      expect(shove.from).toBeGreaterThan(from)
      expect(shove.from).toBeLessThan(to)
      expect(shove.to - shove.from).toBeCloseTo(0.3)
      expect(durationOf(plain)).toBeCloseTo(shove.to)
      expect(touchAt(plain, p(3, 4)).arrive).toBeCloseTo(shove.to)
      expect(touchAt(plain, p(3, 3))).toMatchObject({ arrive: to, leave: shove.from })
      expect(durationOf(pressing)).toBeCloseTo(shove.to + SWITCH_SECONDS)
      expect(shoveOf(leaveSight().events)).toBeNull()
    },
  )

  // 막대가 새로 놓이는 칸
  const NEWLY = { along: p(4, 7), right: p(3, 6) }

  it.each([
    ['길이 쪽으로 민', 'along', SECONDS.pushed],
    ['옆에서 민', 'right', TURN_SECONDS],
  ] as const)(
    '%s 막대는 큐브가 닿을 때 움직이기 시작하고 다 놓인 뒤 그 스위치가 연 문까지 열리고 끝난다',
    (_, lie, seconds) => {
      const { events, game, start } = throwAtBar('down', lie)
      const pressing = throwAtBar('down', lie, {
        entities: [
          { type: 'eye', x: 0, y: 4, dir: 'right' },
          { type: 'switch', ...NEWLY[lie], target: 'a' },
          { type: 'door', ...p(8, 8), id: 'a' },
        ],
      }).events
      const { from, to } = throwOf(events)!
      const shove = barShoveOf(events)!

      expect(barCells(game.bars[0])).toContainEqual(NEWLY[lie])
      expect(shove.from).toBeGreaterThan(from)
      expect(shove.from).toBeLessThan(to)
      expect(shove.to - shove.from).toBeCloseTo(seconds)
      expect(durationOf(events)).toBeCloseTo(shove.to)
      expect(touchAt(events, NEWLY[lie]).arrive).toBeCloseTo(shove.to)
      expect(touchAt(events, start)).toMatchObject({ arrive: to, leave: shove.from })
      expect(durationOf(pressing)).toBeCloseTo(shove.to + SWITCH_SECONDS)
      expect(barShoveOf(leaveSight().events)).toBeNull()
    },
  )

  it('튕겨 나온 큐브에 밀린 막대가 새로 덮은 칸은 다 놓인 때, 비켜 준 칸은 큐브가 선 때 닳는다', () => {
    const { events } = throwAtBar('down', 'right', {
      cracks: Array.from({ length: 9 }, (_, y) =>
        y === 5 ? '....1....' : y === 6 ? '...2.....' : '.........',
      ),
    })

    expect(crackLeave(events, p(3, 6))).toBeCloseTo(barShoveOf(events)!.to)
    expect(crackLeave(events, p(4, 5))).toBeCloseTo(throwOf(events)!.to)
  })

  it('밀려 온 상자가 앉은 무너지는 칸은 앉는 때부터 닳는다', () => {
    const { events } = throwBeside(
      'down',
      { cracks: ['.......', '.......', '.......', '.......', '...2...'] },
      { boxes: [p(3, 3)] },
    )

    expect(crackLeave(events, p(3, 4))).toBeCloseTo(shoveOf(events)!.to)
  })

  it('튕겨 나온 칸의 사다리는 그 칸에 닿은 때 줍는다', () => {
    const { events } = throwBeside('down', {}, { ladders: [p(3, 3)] })

    expect(pickUpAt(events)).toBeCloseTo(throwOf(events)!.to)
  })

  it('튕겨 나온 뒤 터지는 화약통은 다 튕겨 나온 뒤 터지고 폭발 연출까지 이어진다', () => {
    const { events } = enterSight(
      'up',
      { fire: ['.......', '.......', '.......', '.....#.', '.......'] },
      { burning: [p(5, 3)], kegs: [{ ...p(4, 3), fuse: false, lit: 0 }] },
    )
    const thrown = throwOf(events)!

    expect(events.some((e) => e.type === 'exploded')).toBe(true)
    expect(durationOf(events)).toBeGreaterThan(thrown.to + 0.4)
    expect(restSeconds(events, thrown, thrown.to)).toBeLessThan(durationOf(thrown.rest))
    expect(restSeconds(events, thrown, durationOf(events))).toBeCloseTo(durationOf(thrown.rest))
    expect(restSeconds(enterSight('up').events, throwOf(enterSight('up').events)!, 0)).toBe(
      Infinity,
    )
  })
})
