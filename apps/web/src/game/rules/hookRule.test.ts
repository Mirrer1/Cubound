import { describe, expect, it } from 'vitest'

import type {
  Bar,
  Direction,
  FloorLadder,
  GameEvent,
  GameState,
  LeaningLadder,
  Point,
  Stage,
} from '../types'
import { move } from './moveRule'
import { createState, rawHeight } from './stateRule'

// 글자 하나가 한 칸인 높이, '~'는 구덩이
const rows = (...lines: string[]) =>
  lines.map((line) => [...line].map((c) => (c === '~' ? -1 : Number(c))))

// 큐브 (0,0)이 오른쪽으로 들어서는 갈고리 (1,0)와 그 앞 일곱 칸, 집은 아랫줄 끝
const LANE: Stage = {
  version: 1,
  id: 'test-hook',
  name: '갈고리 테스트',
  heights: rows('000000000', '~~~~~~~~0'),
  start: { x: 0, y: 0 },
  goal: { x: 8, y: 1 },
  entities: [{ type: 'hook', x: 1, y: 0 }],
}

const lane = (top: string, bottom = '~~~~~~~~0'): Stage => ({ ...LANE, heights: rows(top, bottom) })

const withEntities = (...entities: Stage['entities']): Stage => ({
  ...LANE,
  entities: [...LANE.entities, ...entities],
})

const on = (x: number): Point => ({ x, y: 0 })

const keg = (x: number) => ({ x, y: 0, fuse: false, lit: 0 })

const bar = (fields: Partial<Bar>): Bar => ({
  x: 5,
  y: 0,
  dir: 'right',
  length: 2,
  level: 0,
  heat: null,
  ...fields,
})

const at = (stage: Stage, state: Partial<GameState> = {}): GameState => ({
  ...createState(stage),
  ...state,
})

const enter = (stage: Stage, state: Partial<GameState> = {}) => move(at(stage, state), 'right')

const hookedOf = (events: GameEvent[]) => events.find((e) => e.type === 'hooked')

describe('move 갈고리 쏘기', () => {
  it('들어선 쪽의 같은 높이 상자를 바로 앞까지 끌고 이동 수만 센다', () => {
    const stage: Stage = { ...LANE, rules: { dirLimit: { dir: 'right', count: 9 } } }
    const { state, events } = enter(stage, { boxes: [on(5)] })

    expect(state).toMatchObject({ player: on(1), boxes: [on(2)], moves: 1, pushes: 0, dirUses: 1 })
    expect(events).toEqual([
      { type: 'moved', from: on(0), to: on(1) },
      {
        type: 'hooked',
        at: on(1),
        direction: 'right',
        reach: 4,
        end: 'caught',
        pulls: [{ kind: 'box', from: on(5), to: on(2), result: 'slid' }],
      },
    ])
  })

  it.each<[Direction, Point, Point, Point]>([
    ['up', { x: 3, y: 4 }, { x: 3, y: 0 }, { x: 3, y: 2 }],
    ['right', { x: 2, y: 3 }, { x: 6, y: 3 }, { x: 4, y: 3 }],
    ['down', { x: 3, y: 2 }, { x: 3, y: 6 }, { x: 3, y: 4 }],
    ['left', { x: 4, y: 3 }, { x: 0, y: 3 }, { x: 2, y: 3 }],
  ])('갈고리 하나가 %s 쪽도 끈다', (direction, player, box, to) => {
    const stage: Stage = {
      ...LANE,
      heights: rows(...Array<string>(7).fill('0000000')),
      goal: { x: 0, y: 0 },
      entities: [{ type: 'hook', x: 3, y: 3 }],
    }

    expect(move(at(stage, { player, boxes: [box] }), direction).state.boxes).toEqual([to])
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['높은 칸에서 떨어져', lane('100000000'), { boxes: [on(5)] }],
    [
      '사다리로 올라',
      lane('011111111'),
      { boxes: [on(5)], leaningLadders: [{ x: 0, y: 0, direction: 'right' }] },
    ],
    ['상자를 구덩이로 밀며', lane('00~000000'), { boxes: [on(1), on(5)] }],
  ])('%s 들어서도 쏜다', (_, stage, state) => {
    expect(enter(stage, state).state.boxes).toEqual([on(2)])
  })

  it('들어설 때마다 쏘고 이미 바로 앞에 선 것은 제자리로 알린다', () => {
    const first = enter(LANE, { boxes: [on(5)] }).state
    const { events } = move(move(first, 'left').state, 'right')

    expect(hookedOf(events)).toMatchObject({
      reach: 1,
      end: 'caught',
      pulls: [{ kind: 'box', from: on(2), to: on(2), result: 'slid' }],
    })
  })

  it('갈고리 칸의 상자 위에 올라선 수에는 안 쏜다', () => {
    const boxes = [on(1), on(5)]
    const { state, events } = enter(lane('100000000'), { boxes })

    expect(state).toMatchObject({ player: on(1), boxes })
    expect(hookedOf(events)).toBeUndefined()
  })

  it('갈고리 칸에서 막히거나 사다리를 놓거나 해골에게 붙잡혀 버둥댄 수에는 안 쏜다', () => {
    const blocked = enter(lane('002000000'), { player: on(1) })
    const placed = enter(lane('001000000'), { player: on(1), carrying: 'ladder' })
    const wriggled = enter({ ...LANE, id: '23-1' }, { player: on(1), moves: 4, skulls: [on(2)] })

    expect(blocked.events).toEqual([{ type: 'blocked', direction: 'right' }])
    expect(placed.events).toEqual([{ type: 'placed', ladder: { ...on(1), direction: 'right' } }])
    expect(wriggled.events).toEqual([{ type: 'wriggled', direction: 'right' }])
  })

  it('폭발에 밀려 들어선 갈고리에서는 안 쏜다', () => {
    const { state, events } = enter(LANE, { player: on(2), flame: 4, kegs: [keg(3)] })

    expect(state.player).toEqual(on(1))
    expect(hookedOf(events)).toBeUndefined()
  })

  it('화약통에 깎여 낮아진 갈고리는 낮아진 높이로 쏜다', () => {
    const stage = lane('110000000')
    const { heights } = lane('100000000')

    expect(enter(stage, { boxes: [on(5)] }).state.boxes).toEqual([on(5)])
    expect(enter(stage, { boxes: [on(5)], heights }).state.boxes).toEqual([on(2)])
  })
})

describe('move 사슬이 지나는 길', () => {
  it.each<[string, Stage, Partial<GameState>]>([
    ['높은 칸', lane('000100000'), {}],
    ['닫힌 문', withEntities({ type: 'door', x: 3, y: 0, id: 'a' }), {}],
    ['숯 벽', { ...LANE, fire: ['...#.....', '.........'] }, {}],
    ['불붙은 숯', { ...LANE, fire: ['...=.....', '.........'] }, { burning: [on(3)] }],
    [
      '더 높이 걸친 막대',
      lane('000000000', '~~~1~~~~0'),
      { bars: [bar({ x: 3, dir: 'down', level: 1 })] },
    ],
  ])('%s에 박히면 그 뒤의 상자는 그대로다', (_, stage, state) => {
    const result = enter(stage, { boxes: [on(5)], ...state })

    expect(result.state.boxes).toEqual([on(5)])
    expect(hookedOf(result.events)).toMatchObject({ reach: 2, end: 'wall', pulls: [] })
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['구덩이', lane('000~00000'), {}],
    ['낮은 칸의 상자', lane('111011111'), { boxes: [on(3), on(6)] }],
    ['낮은 칸의 막대', lane('111001111'), { bars: [bar({ x: 3 })] }],
    ['다리로 놓인 막대', lane('000~~0000'), { bars: [bar({ x: 3 })] }],
    ['내려간 발판', withEntities({ type: 'lift', x: 3, y: 0, id: 'a' }), {}],
    [
      '열린 문',
      withEntities(
        { type: 'door', x: 3, y: 0, id: 'a' },
        { type: 'switch', x: 8, y: 0, target: 'a' },
      ),
      { boxes: [on(6), on(8)] },
    ],
  ])('%s 위로는 지나가 그 뒤의 상자를 끈다', (_, stage, state) => {
    const { events } = enter(stage, { boxes: [on(6)], ...state })

    expect(hookedOf(events)).toMatchObject({
      reach: 5,
      end: 'caught',
      pulls: [{ kind: 'box', from: on(6), to: on(2) }],
    })
  })

  it('큐브가 방금 떠난 스위치의 문은 닫혀 사슬이 박힌다', () => {
    const stage = withEntities(
      { type: 'switch', x: 0, y: 0, target: 'a' },
      { type: 'door', x: 3, y: 0, id: 'a' },
    )

    expect(hookedOf(enter(stage, { boxes: [on(5)] }).events)).toMatchObject({
      reach: 2,
      end: 'wall',
    })
  })

  it('여섯째 칸까지 닿고 일곱째 칸은 빈손이다', () => {
    const sixth = enter(LANE, { boxes: [on(7)] })
    const seventh = enter(LANE, { boxes: [on(8)] })

    expect(sixth.state.boxes).toEqual([on(2)])
    expect(hookedOf(sixth.events)).toMatchObject({ reach: 6, end: 'caught' })
    expect(seventh.state.boxes).toEqual([on(8)])
    expect(hookedOf(seventh.events)).toMatchObject({ reach: 6, end: 'miss', pulls: [] })
  })

  it.each<[string, string, number]>([
    ['낮아지는 땅 앞', '111100000', 2],
    ['구덩이 건너 같은 높이 땅', '111~~1000', 4],
    ['같은 높이 땅이 없는 줄의 갈고리 칸', '11~~00000', 0],
  ])('빈손은 %s까지만 간다', (_, top, reach) => {
    expect(hookedOf(enter(lane(top)).events)).toMatchObject({ reach, end: 'miss', pulls: [] })
  })

  it.each<[string, string, number, number]>([
    ['바로 앞 한 칸이 스위치면 갈고리 칸', '000~~~~~~', 2, 0],
    ['줄 끝이 스위치면 그 앞 땅', '00000~~~~', 4, 2],
    ['스위치 너머에 땅이 있으면 그 땅', '00000~~~~', 2, 3],
  ])('빈손은 스위치까지 가지 않는다, %s까지', (_, top, x, reach) => {
    const stage = {
      ...lane(top),
      entities: [...LANE.entities, { type: 'switch' as const, x, y: 0, target: 'a' }],
    }

    expect(hookedOf(enter(stage).events)).toMatchObject({ reach, end: 'miss', pulls: [] })
  })

  it('무너지는 칸은 땅이라 한 칸이어도 빈손이 나갔다 온다', () => {
    const { events } = enter(lane('000~~~~~~'), { cracks: [{ ...on(2), left: 1 }] })

    expect(hookedOf(events)).toMatchObject({ reach: 1, end: 'miss', pulls: [] })
  })

  it('판 끝까지 날아가고 바로 앞이 판 밖이면 한 칸도 안 간다', () => {
    const short = { ...lane('0000', '~~~0'), goal: { x: 3, y: 1 } }
    const edge = move(at(lane('000000000', '~0~~~~~~0'), { player: { x: 1, y: 1 } }), 'up')

    expect(hookedOf(enter(short).events)).toMatchObject({ reach: 2, end: 'miss', pulls: [] })
    expect(hookedOf(edge.events)).toEqual({
      type: 'hooked',
      at: on(1),
      direction: 'up',
      reach: 0,
      end: 'miss',
      pulls: [],
    })
  })
})

describe('move 끌려온 것이 앉는 자리', () => {
  it.each<[string, string, 'box' | 'skull' | 'keg', { to: Point; result: string; drop?: number }]>([
    ['상자는 중간 구덩이를 넘어온다', '000~~0000', 'box', { to: on(2), result: 'slid' }],
    ['상자는 바로 앞 구덩이를 메운다', '00~~00000', 'box', { to: on(2), result: 'filled' }],
    ['해골은 구덩이 다음 칸에 앉는다', '00~~00000', 'skull', { to: on(4), result: 'slid' }],
    ['화약통은 구덩이 다음 칸에 앉는다', '00~~00000', 'keg', { to: on(4), result: 'slid' }],
    ['해골은 앉을 칸이 없으면 제자리다', '00~~~0000', 'skull', { to: on(5), result: 'slid' }],
    ['바로 앞이 낮으면 떨어진다', '220222222', 'box', { to: on(2), result: 'fell', drop: 2 }],
  ])('%s', (_, top, kind, seat) => {
    const { state, events } = enter(lane(top), {
      boxes: kind === 'box' ? [on(5)] : [],
      skulls: kind === 'skull' ? [on(5)] : [],
      kegs: kind === 'keg' ? [keg(5)] : [],
    })
    const left = [...state.boxes, ...state.skulls, ...state.kegs]

    expect(hookedOf(events)?.pulls).toEqual([{ kind, from: on(5), ...seat }])
    expect(left).toEqual(seat.result === 'filled' ? [] : [expect.objectContaining(seat.to)])
  })

  it('상자는 구덩이를 갈고리 높이로 메운다', () => {
    const { state } = enter(lane('22~222222'), { boxes: [on(5)] })

    expect(state.heights[0][2]).toBe(2)
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['낮은 칸의 사다리', lane('110111111'), { boxes: [on(5)], ladders: [on(2)] }],
    ['집', { ...LANE, goal: on(2) }, { boxes: [on(5)] }],
    [
      '낮은 칸의 닫힌 문',
      {
        ...withEntities({ type: 'door', x: 2, y: 0, id: 'a' }),
        heights: lane('110111111').heights,
      },
      { boxes: [on(5)] },
    ],
    ['화약통이 못 서는 숯 다리', { ...LANE, fire: ['..=......', '.........'] }, { kegs: [keg(5)] }],
  ])('밀어 넣을 수 없는 칸은 건너뛰고 그다음 칸에 앉는다 (%s)', (_, stage, state) => {
    expect(hookedOf(enter(stage, state).events)?.pulls).toMatchObject([{ to: on(3) }])
  })

  it('상자는 제가 누르던 스위치의 문 칸에 앉아 문을 계속 연다', () => {
    const stage = withEntities(
      { type: 'switch', x: 5, y: 0, target: 'a' },
      { type: 'door', x: 2, y: 0, id: 'a' },
    )
    const { state, events } = enter(stage, { boxes: [on(5)] })

    expect(state.boxes).toEqual([on(2)])
    expect(events.some((e) => e.type === 'door')).toBe(false)
  })

  it('타는 심지와 보스 표시는 그대로 따라온다', () => {
    const kegs = [{ ...keg(5), fuse: true, lit: 3 }]
    const skulls: GameState['skulls'] = [{ ...on(5), boss: true }]

    expect(enter(LANE, { kegs }).state.kegs).toEqual([{ ...on(2), fuse: true, lit: 2 }])
    expect(enter(LANE, { skulls }).state.skulls).toEqual([{ ...on(2), boss: true }])
  })
})

describe('move 갈고리에 걸린 막대', () => {
  // 옆으로 누운 막대 (5,0)-(5,1)이 지나는 두 줄 평지
  const WIDE = lane('000000000', '000000000')
  const CROSS = bar({ dir: 'down' })
  // 줄 밖에 다른 막대 (3,1)-(3,2)가 놓인 세 줄
  const FLAT: Stage = { ...LANE, heights: rows('000000000', '000000000', '000000000') }
  const TRENCH: Stage = { ...LANE, heights: rows('000000000', '000~00000', '000~00000') }
  const SIDE = bar({ x: 3, y: 1, dir: 'down' })

  const pulledTo = (stage: Stage, state: Partial<GameState>) => enter(stage, state).state.bars[0].x

  it('길이 방향 막대는 누운 그대로 와서 두 칸 구덩이에 다리로 놓인다', () => {
    const { state, events } = enter(lane('00~~00000'), { bars: [bar({})] })

    expect(state.bars).toEqual([bar({ x: 2 })])
    expect(rawHeight(state, on(3))).toBe(0)
    expect(hookedOf(events)).toMatchObject({ reach: 4, end: 'caught' })
    expect(hookedOf(events)?.pulls).toEqual([
      { kind: 'bar', bar: 0, cell: on(5), from: bar({}), to: bar({ x: 2 }), bridge: true },
    ])
  })

  it.each<[string, string, { to: Bar; tip?: true }]>([
    ['두 칸 다 낮은 땅이면 그 높이로 내려앉는다', '110011111', { to: bar({ x: 2 }) }],
    [
      '한쪽 끝만 낮은 땅에 걸치면 기울어 닿는 표시를 단다',
      '110111111',
      { to: bar({ x: 2, level: 1 }), tip: true },
    ],
  ])('%s', (_, top, placed) => {
    const from = bar({ level: 1 })
    const { events } = enter(lane(top), { bars: [from] })

    expect(hookedOf(events)?.pulls).toEqual([{ kind: 'bar', bar: 0, cell: on(5), from, ...placed }])
  })

  it('밀어서는 못 빼는 처진 막대도 빼낸다', () => {
    expect(pulledTo(lane('0000~0000'), { bars: [bar({ x: 4 })] })).toBe(2)
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['높은 칸', lane('000000000', '000100000'), {}],
    ['상자', WIDE, { boxes: [{ x: 3, y: 1 }] }],
    ['해골', WIDE, { skulls: [{ x: 3, y: 1 }] }],
    ['화약통', WIDE, { kegs: [{ ...keg(3), y: 1 }] }],
    ['다른 막대', FLAT, { bars: [CROSS, SIDE] }],
    ['더 높은 다리 막대', TRENCH, { bars: [CROSS, { ...SIDE, level: 1 }] }],
    ['다리 위 해골', TRENCH, { bars: [CROSS, SIDE], skulls: [{ x: 3, y: 1 }] }],
    [
      '닫힌 문',
      { ...withEntities({ type: 'door', x: 3, y: 1, id: 'a' }), heights: WIDE.heights },
      {},
    ],
    ['숯 벽', { ...WIDE, fire: ['.........', '...#.....'] }, {}],
  ])('옆으로 누운 막대는 줄 밖 끝이 걸리면 그 앞에서 멈춘다 (%s)', (_, stage, state) => {
    expect(pulledTo(stage, { bars: [CROSS], ...state })).toBe(4)
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['구덩이', lane('000000000', '000~00000'), {}],
    [
      '낮은 칸의 상자',
      lane('111111111', '111011111'),
      { bars: [{ ...CROSS, level: 1 }], boxes: [{ x: 3, y: 1 }] },
    ],
    ['사다리', WIDE, { ladders: [{ x: 3, y: 1 }] }],
    ['다리로 놓인 막대', lane('000000000', '000~~0000'), { bars: [CROSS, bar({ x: 3, y: 1 })] }],
  ])('옆으로 누운 막대의 줄 밖 끝은 %s 위로 지나간다', (_, stage, state) => {
    expect(pulledTo(stage, { bars: [CROSS], ...state })).toBe(2)
  })

  it('바로 앞에 못 놓이면 지나온 자리 중 가장 가까운 곳에 놓인다', () => {
    // (2,0)의 집, 위아래로 받칠 땅이 없는 (2,0)과 (2,1)의 구덩이
    expect(pulledTo({ ...LANE, goal: on(2) }, { bars: [bar({})] })).toBe(3)
    expect(pulledTo(lane('00~000000', '00~000000'), { bars: [CROSS] })).toBe(3)
  })
})

describe('move 갈고리에 걸린 사다리', () => {
  const DOOR = { type: 'door' as const, x: 2, y: 0, id: 'a' }

  const pulled = (stage: Stage, state: Partial<GameState>) => {
    const result = enter(stage, state)
    return { state: result.state, pulls: hookedOf(result.events)?.pulls }
  }

  it('상자처럼 바로 앞 칸까지 끌려오고 머리 위로는 올라오지 않는다', () => {
    const { state, events } = enter(LANE, { ladders: [on(5)] })

    expect(state).toMatchObject({ player: on(1), moves: 1, carrying: null, ladders: [on(2)] })
    expect(events).toEqual([
      { type: 'moved', from: on(0), to: on(1) },
      {
        type: 'hooked',
        at: on(1),
        direction: 'right',
        reach: 4,
        end: 'caught',
        pulls: [{ kind: 'ladder', from: on(5), to: on(2), result: 'slid' }],
      },
    ])
    expect(move(state, 'right').state).toMatchObject({ carrying: 'ladder', ladders: [] })
  })

  it.each<[Direction, Point, Point, Point]>([
    ['up', { x: 3, y: 4 }, { x: 3, y: 0 }, { x: 3, y: 2 }],
    ['right', { x: 2, y: 3 }, { x: 6, y: 3 }, { x: 4, y: 3 }],
    ['down', { x: 3, y: 2 }, { x: 3, y: 6 }, { x: 3, y: 4 }],
    ['left', { x: 4, y: 3 }, { x: 0, y: 3 }, { x: 2, y: 3 }],
  ])('%s 쪽 사다리도 앞 칸까지 온다', (direction, player, ladder, seat) => {
    const stage: Stage = {
      ...LANE,
      heights: rows(...Array<string>(7).fill('0000000')),
      goal: { x: 0, y: 0 },
      entities: [{ type: 'hook', x: 3, y: 3 }],
    }

    expect(move(at(stage, { player, ladders: [ladder] }), direction).state.ladders).toEqual([seat])
  })

  it('이미 들고 있어도 똑같이 앞 칸에 놓인다', () => {
    const { state, pulls } = pulled(LANE, { carrying: 'ladder', ladders: [on(5)] })

    expect(state).toMatchObject({ carrying: 'ladder', ladders: [on(2)] })
    expect(pulls).toEqual([{ kind: 'ladder', from: on(5), to: on(2), result: 'slid' }])
  })

  it('바로 앞 칸의 사다리는 그대로 있다', () => {
    const { state, pulls } = pulled(LANE, { ladders: [on(2)] })

    expect(state).toMatchObject({ carrying: null, ladders: [on(2)] })
    expect(pulls).toEqual([{ kind: 'ladder', from: on(2), to: on(2), result: 'slid' }])
  })

  it.each<[string, Partial<GameState>]>([
    ['놓인', { ladders: [on(3)] }],
    ['기댄', { leaningLadders: [{ ...on(3), direction: 'right' }] }],
  ])('낮은 칸에 %s 사다리는 그대로 두고 그 뒤의 상자를 끈다', (_, state) => {
    const result = pulled(lane('111011111'), { boxes: [on(6)], ...state })

    expect(result.state).toMatchObject({ carrying: null, ...state })
    expect(result.pulls).toMatchObject([{ kind: 'box', from: on(6), to: on(2) }])
  })

  it('누운 방향은 끌려와도 그대로다', () => {
    const { state, pulls } = pulled(LANE, { ladders: [{ ...on(5), dir: 'down' }] })

    expect(state.ladders).toEqual([{ ...on(2), dir: 'down' }])
    expect(pulls).toMatchObject([{ from: { dir: 'down' }, to: { dir: 'down' } }])
  })

  it('높은 칸에 놓인 사다리에는 못 닿고 벽에 박힌다', () => {
    const { state, events } = enter(lane('000100000'), { ladders: [on(3)] })

    expect(state.ladders).toEqual([on(3)])
    expect(hookedOf(events)).toMatchObject({ reach: 2, end: 'wall', pulls: [] })
  })

  it('가까운 것 하나만 걸려 사다리 뒤의 상자와 상자 뒤의 사다리는 그대로다', () => {
    const front = enter(LANE, { ladders: [on(4)], boxes: [on(6)] }).state
    const behind = enter(LANE, { ladders: [on(6)], boxes: [on(4)] }).state

    expect(front).toMatchObject({ ladders: [on(2)], boxes: [on(6)] })
    expect(behind).toMatchObject({ ladders: [on(6)], boxes: [on(2)] })
  })

  it('낮은 땅에는 떨어지고 구덩이는 못 메워 그 앞에서 멈춘다', () => {
    const state = { ladders: [on(5)] }

    expect(pulled(lane('220222222'), state).pulls).toEqual([
      { kind: 'ladder', from: on(5), to: on(2), result: 'fell', drop: 2 },
    ])
    expect(pulled(lane('00~~00000'), state).pulls).toMatchObject([{ to: on(4), result: 'slid' }])
    expect(pulled(lane('00~~~0000'), state).pulls).toMatchObject([{ to: on(5), result: 'slid' }])
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['스위치', withEntities({ type: 'switch', x: 2, y: 0, target: 'a' }), {}],
    [
      '열린 문',
      withEntities(DOOR, { type: 'switch', x: 8, y: 0, target: 'a' }),
      { boxes: [on(8)] },
    ],
    ['내려간 발판', withEntities({ type: 'lift', x: 2, y: 0, id: 'a' }), {}],
    ['다른 갈고리', withEntities({ type: 'hook', x: 2, y: 0 }), {}],
    ['무너지는 칸', LANE, { cracks: [{ ...on(2), left: 2 }] }],
    ['집', { ...LANE, goal: on(2) }, {}],
    ['화로', { ...LANE, fire: ['..@......', '.........'] }, {}],
    ['낮은 칸의 상자', lane('110111111'), { boxes: [on(2)] }],
  ])('맨바닥이 아닌 칸은 건너뛰고 그다음 칸에 놓인다 (%s)', (_, stage, state) => {
    expect(pulled(stage, { ladders: [on(5)], ...state }).pulls).toMatchObject([
      { kind: 'ladder', to: on(3) },
    ])
  })

  it('무너져 상자로 메운 칸은 맨바닥이다', () => {
    const cracks = [{ ...on(2), left: -1 }]

    expect(pulled(LANE, { ladders: [on(5)], cracks }).pulls).toMatchObject([{ to: on(2) }])
  })
})

describe('move 갈고리에 걸린 기댄 사다리', () => {
  const leaning = (x: number, direction: Direction): LeaningLadder => ({ ...on(x), direction })

  it.each<[Direction, Point, LeaningLadder, FloorLadder]>([
    ['right', { x: 2, y: 3 }, { x: 5, y: 3, direction: 'right' }, { x: 4, y: 3 }],
    ['right', { x: 2, y: 3 }, { x: 6, y: 3, direction: 'up' }, { x: 4, y: 3, dir: 'down' }],
    ['right', { x: 2, y: 3 }, { x: 6, y: 3, direction: 'down' }, { x: 4, y: 3, dir: 'down' }],
    ['left', { x: 4, y: 3 }, { x: 1, y: 3, direction: 'left' }, { x: 2, y: 3 }],
    ['left', { x: 4, y: 3 }, { x: 0, y: 3, direction: 'up' }, { x: 2, y: 3, dir: 'down' }],
    ['up', { x: 3, y: 4 }, { x: 3, y: 1, direction: 'up' }, { x: 3, y: 2, dir: 'down' }],
    ['up', { x: 3, y: 4 }, { x: 3, y: 0, direction: 'left' }, { x: 3, y: 2 }],
    ['down', { x: 3, y: 2 }, { x: 3, y: 5, direction: 'down' }, { x: 3, y: 4, dir: 'down' }],
    ['down', { x: 3, y: 2 }, { x: 3, y: 6, direction: 'right' }, { x: 3, y: 4 }],
  ])(
    '%s 쪽으로 쏘면 벽에서 떨어져 앞 칸에 기댔던 방향 그대로 눕는다 (%#)',
    (direction, player, ladder, seat) => {
      const stage: Stage = {
        ...LANE,
        heights: rows(...Array<string>(7).fill('0000000')),
        goal: { x: 0, y: 0 },
        entities: [{ type: 'hook', x: 3, y: 3 }],
      }
      const { state, events } = move(at(stage, { player, leaningLadders: [ladder] }), direction)

      expect(state).toMatchObject({ carrying: null, ladders: [seat], leaningLadders: [] })
      expect(hookedOf(events)?.pulls).toEqual([
        { kind: 'ladder', from: ladder, to: seat, result: 'slid' },
      ])
    },
  )

  it('앞 칸에 누운 사다리는 한 걸음 가서 줍는다', () => {
    const { state } = enter(LANE, { leaningLadders: [leaning(5, 'up')] })

    expect(move(state, 'right').state).toMatchObject({ carrying: 'ladder', ladders: [] })
  })

  it.each<[string, LeaningLadder, Partial<GameState>]>([
    ['바로 앞 칸이면', leaning(2, 'up'), {}],
    ['놓일 맨바닥이 없으면', leaning(3, 'right'), { cracks: [{ ...on(2), left: 2 }] }],
  ])('%s 벽에 기댄 채 그대로 있다', (_, ladder, more) => {
    const { state, events } = enter(LANE, { leaningLadders: [ladder], ...more })

    expect(state).toMatchObject({ ladders: [], leaningLadders: [ladder] })
    expect(hookedOf(events)).toMatchObject({
      reach: ladder.x - 1,
      end: 'caught',
      pulls: [{ kind: 'ladder', from: ladder, to: ladder, result: 'slid' }],
    })
  })

  it('낮은 땅에는 떨어져 눕는다', () => {
    const { state, events } = enter(lane('220222222'), { leaningLadders: [leaning(5, 'up')] })

    expect(state.ladders).toEqual([{ ...on(2), dir: 'down' }])
    expect(hookedOf(events)?.pulls).toMatchObject([{ result: 'fell', drop: 2 }])
  })

  it('사다리 칸에 선 해골과 놓인 사다리가 먼저 걸리고 기댄 사다리는 남는다', () => {
    const leaningLadders = [leaning(5, 'up')]
    const skull = enter(LANE, { skulls: [on(5)], leaningLadders }).state
    const floor = enter(LANE, { ladders: [on(5)], leaningLadders }).state

    expect(skull).toMatchObject({ skulls: [on(2)], ladders: [], leaningLadders })
    expect(floor).toMatchObject({ ladders: [on(2)], leaningLadders })
  })

  it('가까운 기댄 사다리가 걸리고 그 뒤의 막대와 상자와 사다리는 그대로다', () => {
    const behind = { bars: [bar({ x: 4 })], boxes: [on(6)], ladders: [on(7)] }
    const { state } = enter(LANE, { leaningLadders: [leaning(3, 'up')], ...behind })

    expect(state).toMatchObject({ ...behind, ladders: [on(7), { ...on(2), dir: 'down' }] })
    expect(state.leaningLadders).toEqual([])
  })

  it('한 칸에 기댄 사다리가 둘이면 놓은 차례와 무관하게 같은 것이 걸린다', () => {
    const both = [leaning(5, 'up'), leaning(5, 'right')]
    const rest = (leaningLadders: LeaningLadder[]) => enter(LANE, { leaningLadders }).state

    expect(rest(both).leaningLadders).toHaveLength(1)
    expect(rest(both).leaningLadders).toEqual(rest([...both].reverse()).leaningLadders)
  })
})

describe('move 꿰뚫는 갈고리', () => {
  const PIERCE: Stage = { ...LANE, rules: { pierce: true } }
  const DITCH: Stage = { ...PIERCE, heights: lane('00~~00000').heights }

  it('줄의 것을 모두 꿰어 가까운 차례로 붙여 앉힌다', () => {
    const { events } = enter(PIERCE, { boxes: [on(4)], skulls: [on(5)], kegs: [keg(6)] })

    expect(hookedOf(events)).toMatchObject({
      reach: 5,
      end: 'caught',
      pulls: [
        { kind: 'box', from: on(4), to: on(2) },
        { kind: 'skull', from: on(5), to: on(3) },
        { kind: 'keg', from: on(6), to: on(4) },
      ],
    })
  })

  it('앞 상자가 메운 칸의 다음 칸부터 본다', () => {
    const { state, events } = enter(DITCH, { boxes: [on(5), on(6)] })

    expect(state.boxes).toEqual([])
    expect(state.heights[0].slice(2, 4)).toEqual([0, 0])
    expect(hookedOf(events)?.pulls).toMatchObject([
      { to: on(2), result: 'filled' },
      { to: on(3), result: 'filled' },
    ])
  })

  it('막대도 앞 상자가 메운 칸 바로 뒤까지 온다', () => {
    const stage: Stage = { ...PIERCE, heights: lane('00~000000').heights }
    const { state } = enter(stage, { boxes: [on(4)], bars: [bar({ x: 6 })] })

    expect(state.bars).toEqual([bar({ x: 3 })])
  })

  it('못 움직인 것도 자리를 차지한다', () => {
    const { state } = enter(DITCH, { skulls: [on(4)], boxes: [on(6), on(7)] })

    expect(state.skulls).toEqual([on(4)])
    expect(state.boxes).toEqual([on(5), on(6)])
  })

  it('막대는 한 번만 걸리고 뒤의 것은 막대 다음 칸에 앉는다', () => {
    const { state, events } = enter(DITCH, { bars: [bar({ x: 4 })], boxes: [on(6)] })

    expect(state.bars).toEqual([bar({ x: 2 })])
    expect(state.boxes).toEqual([on(4)])
    expect(hookedOf(events)?.pulls).toHaveLength(2)
  })

  it('벽 뒤의 것은 안 걸리고 사슬 길이는 마지막에 걸린 칸까지다', () => {
    const stage: Stage = { ...PIERCE, heights: lane('000010000').heights }
    const { state, events } = enter(stage, { boxes: [on(3), on(5)] })

    expect(state.boxes).toEqual([on(2), on(5)])
    expect(hookedOf(events)).toMatchObject({ reach: 2, end: 'caught' })
  })

  it('앞의 것이 스위치를 떠나 닫힌 문 칸에는 뒤의 것이 안 앉는다', () => {
    const entities: Stage['entities'] = [
      ...LANE.entities,
      { type: 'door', x: 3, y: 0, id: 'a' },
      { type: 'switch', x: 4, y: 0, target: 'a' },
    ]
    const { state } = enter({ ...PIERCE, entities }, { boxes: [on(4), on(6)] })

    expect(state.boxes).toEqual([on(2), on(4)])
  })
})

describe('move 끌어온 수의 끝', () => {
  it('어둠에 큐브 바로 옆으로 끌려온 해골은 그 수에 붙잡는다', () => {
    const { state, events } = enter({ ...LANE, id: '23-1' }, { moves: 4, skulls: [on(5)] })

    expect(state.skulls).toEqual([on(2)])
    expect(events).toContainEqual({ type: 'grabbed', at: [on(2)] })
  })

  it('스위치 위 상자를 끌면 문이 닫히고 스위치 위로 끌려오면 열린다', () => {
    const doorAfter = (x: number) =>
      enter(
        withEntities(
          { type: 'switch', x, y: 0, target: 'a' },
          { type: 'door', x: 8, y: 0, id: 'a' },
        ),
        { boxes: [on(5)] },
      ).events

    expect(doorAfter(5)).toContainEqual({ type: 'door', id: 'a', open: false })
    expect(doorAfter(2)).toContainEqual({ type: 'door', id: 'a', open: true })
  })

  it('불 옆으로 끌려온 화약통은 그 수에 터진다', () => {
    const stage = { ...lane('000000000', '~~0~~~~~0'), fire: ['.........', '..=......'] }
    const { state, events } = enter(stage, { burning: [{ x: 2, y: 1 }], kegs: [keg(5)] })

    expect(state.kegs).toEqual([])
    expect(events).toContainEqual(expect.objectContaining({ type: 'exploded', at: on(2) }))
  })
})
