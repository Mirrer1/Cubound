import { describe, expect, it } from 'vitest'

import type { Direction, GameEvent, GameState, Point, Stage } from '../types'
import { sights } from './eyeRule'
import { move } from './moveRule'
import { createState } from './stateRule'

// 글자 하나가 한 칸인 높이, '~'는 구덩이
const rows = (...lines: string[]) =>
  lines.map((line) => [...line].map((c) => (c === '~' ? -1 : Number(c))))

// 눈 (0,1)이 오른쪽 끝까지 보는 가운뎃줄과 그 아래에 선 큐브
const FIELD: Stage = {
  version: 1,
  id: '24-1',
  name: '눈 테스트',
  heights: rows('0000000', '0000000', '0000000', '0000000'),
  start: { x: 3, y: 2 },
  goal: { x: 0, y: 3 },
  entities: [{ type: 'eye', x: 0, y: 1, dir: 'right' }],
}

const field = (...lines: string[]): Stage => ({ ...FIELD, heights: rows(...lines) })

const withEntities = (...entities: Stage['entities']): Stage => ({
  ...FIELD,
  entities: [...FIELD.entities, ...entities],
})

const p = (x: number, y: number): Point => ({ x, y })

const at = (stage: Stage, state: Partial<GameState> = {}): GameState => ({
  ...createState(stage),
  ...state,
})

const run = (state: GameState, directions: Direction[]) =>
  directions.reduce<{ state: GameState; events: GameEvent[] }>(
    (result, d) => move(result.state, d),
    { state, events: [] },
  )

const spottedOf = (events: GameEvent[]) => events.filter((e) => e.type === 'spotted')

const seenX = (stage: Stage, state: Partial<GameState> = {}) =>
  sights(at(stage, state))[0].cells.map(({ x }) => x)

describe('sights', () => {
  it('바라보는 쪽 같은 높이 칸을 판 끝까지 본다', () => {
    expect(sights(at(FIELD))).toEqual([
      { x: 0, y: 1, direction: 'right', cells: [1, 2, 3, 4, 5, 6].map((x) => p(x, 1)) },
    ])
  })

  it.each([
    ['높은 칸', '0001000'],
    ['낮은 칸', '1110111'],
    ['구덩이', '000~000'],
  ])('%s 앞에서 끝난다', (_, row) => {
    expect(seenX(field('0000000', row, '0000000', '0000000'))).toEqual([1, 2])
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['상자', FIELD, { boxes: [p(3, 1)] }],
    ['해골', FIELD, { skulls: [p(3, 1)] }],
    ['화약통', FIELD, { kegs: [{ ...p(3, 1), fuse: false, lit: 0 }] }],
    [
      '땅에 놓인 막대',
      FIELD,
      { bars: [{ ...p(3, 1), dir: 'down', length: 2, level: 0, heat: null }] },
    ],
    ['닫힌 문', withEntities({ type: 'door', ...p(3, 1), id: 'a' }), {}],
    ['숯 벽', { ...FIELD, fire: ['.......', '...#...', '.......', '.......'] }, {}],
    ['다른 눈', withEntities({ type: 'eye', ...p(3, 1), dir: 'up' }), {}],
  ])('%s에 가린다', (_, stage, state) => {
    expect(seenX(stage, state)).toEqual([1, 2])
  })

  it.each<[string, Stage, Partial<GameState>]>([
    ['놓인 사다리', FIELD, { ladders: [p(3, 1)] }],
    ['집', { ...FIELD, goal: p(3, 1) }, {}],
    [
      '열린 문',
      withEntities(
        { type: 'door', ...p(3, 1), id: 'a' },
        { type: 'switch', ...p(3, 2), target: 'a' },
      ),
      {},
    ],
    [
      '다리로 놓인 막대',
      field('0000000', '000~~00', '0000000', '0000000'),
      { bars: [{ ...p(3, 1), dir: 'right', length: 2, level: 0, heat: null }] },
    ],
  ])('%s 너머도 본다', (_, stage, state) => {
    expect(seenX(stage, state)).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('올라간 발판에서 끝난다', () => {
    const stage = withEntities(
      { type: 'lift', ...p(3, 1), id: 'a' },
      { type: 'switch', ...p(3, 2), target: 'a' },
    )

    expect(seenX(stage)).toEqual([1, 2])
    expect(seenX(stage, { player: p(4, 2) })).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('move 눈 칸', () => {
  it('벽처럼 막혀 큐브도 상자도 해골도 못 들어간다', () => {
    const blocked = (state: Partial<GameState>, direction: Direction) =>
      move(at(FIELD, state), direction).state.moves

    expect(blocked({ player: p(0, 2) }, 'up')).toBe(0)
    expect(blocked({ player: p(0, 3), boxes: [p(0, 2)] }, 'up')).toBe(1)
    expect(move(at(FIELD, { player: p(0, 3), boxes: [p(0, 2)] }), 'up').state).toMatchObject({
      boxes: [p(0, 2)],
      climbs: 1,
    })
    expect(blocked({ player: p(0, 3), skulls: [p(0, 2)] }, 'up')).toBe(0)
  })

  it('들고 온 사다리를 기대 놓을 수 없다', () => {
    const stage = field('0000000', '1111111', '0000000', '0000000')

    expect(move(at(stage, { player: p(0, 2), carrying: 'ladder' }), 'up').state.moves).toBe(0)
  })

  it('갈고리 줄은 눈 앞에서 끝난다', () => {
    const stage = withEntities({ type: 'hook', ...p(3, 2) }, { type: 'eye', ...p(5, 2), dir: 'up' })
    const { events } = move(at(stage, { player: p(2, 2), boxes: [p(6, 2)] }), 'right')

    expect(events).toContainEqual(
      expect.objectContaining({ type: 'hooked', reach: 1, end: 'miss' }),
    )
  })
})

describe('move 밝을 때 시선', () => {
  it('시선이 닿는 칸은 들어갔다가 원래 칸으로 튕겨 나오고 1수가 지나간다', () => {
    const { state, events } = move(at(FIELD), 'up')

    expect(state).toMatchObject({ player: p(3, 2), moves: 1 })
    expect(events).toEqual([
      { type: 'moved', from: p(3, 2), to: p(3, 1) },
      { type: 'spotted', from: p(3, 1), to: p(3, 2), via: [], rise: 0 },
    ])
  })

  it('높은 칸에서 뛰어내려도 위로 튕겨 나온다', () => {
    const stage = field('0000000', '0000000', '0001000', '0000000')
    const { state, events } = move(at(stage), 'up')

    expect(state).toMatchObject({ player: p(3, 2), moves: 1 })
    expect(events[0]).toEqual({ type: 'fell', from: p(3, 2), to: p(3, 1), drop: 1 })
    expect(events[1]).toMatchObject({ type: 'spotted', rise: 1 })
  })

  it('그 칸의 사다리를 못 줍고 화로 불도 안 붙고 갈고리도 안 쏜다', () => {
    const ladder = move(at(FIELD, { ladders: [p(3, 1)] }), 'up').state
    const fire = { ...FIELD, fire: ['.......', '...@...', '.......', '.......'] }
    const hook = withEntities({ type: 'hook', ...p(3, 1) })

    expect(ladder).toMatchObject({ ladders: [p(3, 1)], carrying: null, player: p(3, 2) })
    expect(move(at(fire), 'up').state.flame).toBe(0)
    expect(move(at(hook, { boxes: [p(3, 0)] }), 'up').events).toHaveLength(2)
  })

  it('시선에 든 집에도 못 들어간다', () => {
    const { state } = move(at({ ...FIELD, goal: p(3, 1) }), 'up')

    expect(state).toMatchObject({ cleared: false, player: p(3, 2), moves: 1 })
  })

  it.each<[string, Partial<GameState>, Partial<GameState>, GameEvent['type']]>([
    ['상자', { boxes: [p(3, 1)] }, { boxes: [p(3, 0)] }, 'pushed'],
    ['해골', { skulls: [p(3, 1)] }, { skulls: [p(3, 0)] }, 'skullPushed'],
    [
      '화약통',
      { kegs: [{ ...p(3, 1), fuse: false, lit: 0 }] },
      { kegs: [{ ...p(3, 0), fuse: false, lit: 0 }] },
      'kegPushed',
    ],
    [
      '쇠막대',
      { bars: [{ ...p(3, 1), dir: 'right', length: 2, level: 0, heat: null }] },
      { bars: [{ ...p(4, 0), dir: 'down', length: 2, level: 0, heat: null }] },
      'barPushed',
    ],
  ])('시선을 가리던 %s 밀기는 되고 큐브만 튕겨 나온다', (_, state, pushed, type) => {
    const { state: after, events } = move(at(FIELD, state), 'up')

    expect(after).toMatchObject({ ...pushed, player: p(3, 2), moves: 1, pushes: 1 })
    expect(events.slice(0, 3)).toEqual([
      expect.objectContaining({ type }),
      { type: 'moved', from: p(3, 2), to: p(3, 1) },
      { type: 'spotted', from: p(3, 1), to: p(3, 2), via: [], rise: 0 },
    ])
  })

  it('시선 너머로 민 상자가 구덩이를 메운다', () => {
    const { state } = move(at(field('000~000', '0000000', '0000000'), { boxes: [p(3, 1)] }), 'up')

    expect(state).toMatchObject({ player: p(3, 2), boxes: [] })
    expect(state.heights[0][3]).toBe(0)
  })

  it('메운 구덩이로 시선이 원래 칸까지 이어지면 원래 칸을 지나 그 옆 빈칸으로 나온다', () => {
    const pushed = (...lines: string[]) =>
      move(at(field(...lines), { player: p(4, 1), boxes: [p(3, 1)] }), 'left')
    const { state, events } = pushed('0000000', '00~0000', '0000000')
    const above = pushed('0000000', '00~0000', '0000100')
    const walled = pushed('0000100', '00~0000', '0000100')

    expect(state).toMatchObject({ player: p(4, 2), moves: 1, pushes: 1, boxes: [] })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(3, 1), to: p(4, 2), via: [p(4, 1)], rise: 0 },
    ])
    expect(above.state.player).toEqual(p(4, 0))
    expect(walled.state.player).toEqual(p(3, 2))
    expect(spottedOf(walled.events)).toEqual([
      { type: 'spotted', from: p(3, 1), to: p(3, 2), via: [], rise: 0, lost: true },
    ])
  })

  it('못 밀리는 상자는 그대로 막힌다', () => {
    const { state, events } = move(at(FIELD, { boxes: [p(3, 1), p(3, 0)], climbs: 0 }), 'up')
    const wall = at(field('0001000', '0000000', '0000000'), { skulls: [p(3, 1)] })

    // 위에 올라선 큐브는 시선보다 한 층 위
    expect(state).toMatchObject({ player: p(3, 1), boxes: [p(3, 1), p(3, 0)] })
    expect(spottedOf(events)).toEqual([])
    expect(move(wall, 'up').state).toMatchObject({ player: p(3, 2), skulls: [p(3, 1)], moves: 0 })
  })

  it('스위치를 누르던 상자를 밀면 큐브가 튕겨 나와 문이 닫힌다', () => {
    const stage = withEntities(
      { type: 'door', ...p(5, 3), id: 'a' },
      { type: 'switch', ...p(3, 1), target: 'a' },
    )
    const { state, events } = move(at(stage, { boxes: [p(3, 1)] }), 'up')

    expect(state).toMatchObject({ player: p(3, 2), boxes: [p(3, 0)] })
    expect(events.at(-1)).toEqual({ type: 'door', id: 'a', open: false })
  })

  it('물건을 밀며 들어선 갈고리 칸도 안 쏜다', () => {
    const stage = withEntities({ type: 'hook', ...p(3, 1) })
    const { events } = move(at(stage, { boxes: [p(3, 1)] }), 'up')

    expect(events.map((e) => e.type)).toEqual(['pushed', 'moved', 'spotted'])
  })

  it('밟은 스위치가 문을 열어 시선이 닿아도 튕겨 나오고 문은 그대로다', () => {
    const stage = withEntities(
      { type: 'door', ...p(2, 1), id: 'a' },
      { type: 'switch', ...p(3, 1), target: 'a' },
    )
    const { state, events } = move(at(stage), 'up')

    expect(state).toMatchObject({ player: p(3, 2), moves: 1 })
    expect(events.some((e) => e.type === 'door')).toBe(false)
  })

  it('무너지는 칸은 튕겨 나온 수에 안 닳는다', () => {
    const stage = { ...FIELD, cracks: ['.......', '...1...', '.......', '.......'] }

    expect(move(at(stage), 'up').state.cracks).toEqual([{ ...p(3, 1), left: 1 }])
  })

  it('가려진 칸과 상자 위와 다른 높이 칸은 지나간다', () => {
    expect(move(at(FIELD, { boxes: [p(2, 1)] }), 'up').state.player).toEqual(p(3, 1))
    expect(move(at(FIELD, { boxes: [p(3, 1), p(3, 0)] }), 'up').state).toMatchObject({
      player: p(3, 1),
      climbs: 1,
    })
    expect(move(at(field('0000000', '1110111', '0000000', '0000000')), 'up').state.player).toEqual(
      p(3, 1),
    )
  })

  it('상자를 시선 안으로 밀어 가릴 수 있다', () => {
    const { state } = run(at(FIELD, { player: p(2, 3), boxes: [p(2, 2)] }), ['up', 'right', 'up'])

    expect(state).toMatchObject({ boxes: [p(2, 1)], player: p(3, 1) })
  })
})

describe('move 어두울 때 시선', () => {
  it('어두워지는 수에는 눈이 감겨 튕기지 않고 들어선다', () => {
    const { state, events } = move(at(FIELD, { moves: 3 }), 'up')

    expect(state).toMatchObject({ player: p(3, 1), moves: 4 })
    expect(events).toEqual([{ type: 'moved', from: p(3, 2), to: p(3, 1) }])
  })

  it('어두워지는 수부터 네 칸을 지나간다', () => {
    const { state } = run(at(FIELD, { moves: 3 }), ['up', 'right', 'right', 'right', 'up'])

    expect(state).toMatchObject({ player: p(6, 0), moves: 8, entry: null })
  })

  it('시선에 든 집은 어두울 때 들어가야 클리어다', () => {
    const stage = { ...FIELD, goal: p(3, 1) }

    expect(move(at(stage, { moves: 2 }), 'up').state.cleared).toBe(false)
    expect(move(at(stage, { moves: 3 }), 'up').state.cleared).toBe(true)
    expect(move(at(stage, { moves: 4 }), 'up').state.cleared).toBe(true)
    expect(move(at(stage, { moves: 7 }), 'up').state).toMatchObject({
      cleared: true,
      player: p(3, 1),
    })
  })
})

describe('move 밝아질 때 시선', () => {
  // 어둠에 (3,2)에서 들어가 오른쪽으로 걷는 네 수
  const CAUGHT: Direction[] = ['up', 'right', 'right', 'left']
  // (3,2)에서 (3,1)로 들어선 어둠 마지막 수, 오른쪽으로 걸으면 들키는 자리 (4,1)
  const INSIDE: Partial<GameState> = {
    moves: 7,
    player: p(3, 1),
    entry: { ...p(3, 2), direction: 'up' },
  }

  it('시선 안의 큐브는 서 있던 자리에서 들어온 쪽 바로 옆 칸으로 튕겨 나온다', () => {
    const { state, events } = run(at(FIELD, { moves: 4 }), CAUGHT)

    expect(state).toMatchObject({ player: p(4, 2), moves: 8, entry: null })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
    ])
  })

  it.each<[string, Stage]>([
    ['벽', field('0000000', '0000000', '0000100', '0000000')],
    ['구덩이', field('0000000', '0000000', '0000~00', '0000000')],
    ['닫힌 문', withEntities({ type: 'door', ...p(4, 2), id: 'a' })],
  ])('들어온 쪽 옆이 %s이면 반대쪽 옆 칸으로 바로 나온다', (_, stage) => {
    const { state, events } = move(at(stage, INSIDE), 'right')

    expect(state.player).toEqual(p(4, 0))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(4, 0), via: [], rise: 0 },
    ])
  })

  it.each<[string, Stage]>([
    ['벽', field('0000100', '0000000', '0000100', '0000000')],
    ['구덩이', field('0000~00', '0000000', '0000~00', '0000000')],
    ['다른 눈이 보는 칸', withEntities({ type: 'eye', ...p(4, 3), dir: 'up' })],
  ])('양옆이 %s이면 온 길로 한 칸 튕긴 뒤 들어온 쪽 옆 칸으로 나온다', (_, stage) => {
    const { state, events } = move(at(stage, INSIDE), 'right')

    expect(state.player).toEqual(p(3, 2))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(3, 2), via: [p(3, 1)], rise: 0 },
    ])
  })

  // (2,2)에서 (2,1)로 들어와 (5,1)에서 들킨 수
  it.each<[string, string, Point[]]>([
    ['한 칸', '0000010', [p(4, 1)]],
    ['두 칸', '0000110', [p(4, 1), p(3, 1)]],
    ['들어온 칸까지 세 칸', '0001110', [p(4, 1), p(3, 1), p(2, 1)]],
  ])('양옆이 이어서 막혔으면 옆이 열린 첫 칸까지 %s 되짚어 나온다', (_, row, via) => {
    const corner = via.at(-1)!
    const inside: Partial<GameState> = {
      moves: 7,
      player: p(4, 1),
      entry: { ...p(2, 2), direction: 'up' },
      ladders: [corner],
    }
    const { state, events } = move(at(field(row, '0000000', row, '0000000'), inside), 'right')

    expect(state).toMatchObject({ player: { ...corner, y: 2 }, ladders: [corner], carrying: null })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 1), to: { ...corner, y: 2 }, via, rise: 0 },
    ])
  })

  it('온 길이 무너졌으면 앞으로 한 칸 튕긴 뒤 들어온 쪽 옆 칸으로 나온다', () => {
    const stage = {
      ...field('0000100', '0000000', '0000100', '0000000'),
      cracks: ['.......', '.....1.', '.......', '.......'],
    }
    const { state, events } = run(at(stage, { moves: 6, player: p(5, 0) }), ['down', 'left'])

    expect(state.player).toEqual(p(3, 0))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(3, 0), via: [p(3, 1)], rise: 0 },
    ])
  })

  it.each<[string, Partial<Stage>]>([
    ['앞 칸의 옆도 막혔으면', { heights: rows('0001100', '0000000', '0001100', '0000000') }],
    [
      '앞 칸이 집이면',
      { heights: rows('0000100', '0000000', '0000100', '0000000'), goal: p(3, 1) },
    ],
  ])('온 길이 무너지고 %s 무너진 칸을 넘어 들어오기 전 칸으로 간다', (_, changes) => {
    const stage = {
      ...FIELD,
      ...changes,
      cracks: ['.......', '.....1.', '.......', '.......'],
    }
    const { state, events } = run(at(stage, { moves: 6, player: p(5, 0) }), ['down', 'left'])

    expect(state).toMatchObject({ player: p(5, 0), cleared: false })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(5, 0), via: [p(5, 1)], rise: 0, over: true },
    ])
  })

  it('두 눈의 길이 만나는 칸에서 꺾었으면 그 칸에서 꺾어 되짚는다', () => {
    const stage = {
      ...field('0000101', '0000000', '0000000', '0000000'),
      entities: [...FIELD.entities, { type: 'eye' as const, ...p(5, 3), dir: 'up' as const }],
    }
    const { state, events } = run(at(stage, { moves: 4 }), ['up', 'right', 'right', 'up'])

    expect(state.player).toEqual(p(4, 2))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 0), to: p(4, 2), via: [p(5, 1), p(4, 1)], rise: 0 },
    ])
  })

  it('바로 옆이 낮은 땅이면 떨어지고 낮은 땅의 상자 위에는 그대로 선다', () => {
    const stage = field('1111111', '1111111', '1111011', '1111111')
    const fallen = move(at(stage, INSIDE), 'right')
    const onBox = move(at(stage, { ...INSIDE, boxes: [p(4, 2)] }), 'right')

    expect(fallen.state.player).toEqual(p(4, 2))
    expect(spottedOf(fallen.events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: -1 },
    ])
    expect(onBox.state).toMatchObject({ player: p(4, 2), boxes: [p(4, 2)] })
    expect(spottedOf(onBox.events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
    ])
  })

  it.each<[string, Direction[], Point]>([
    ['바로 들켜도', ['up'], p(3, 1)],
    ['걷다가 들켜도', ['up', 'right', 'right'], p(5, 1)],
  ])('높은 땅에서 뛰어내려 %s 오르지 않고 반대쪽 옆 칸으로 나온다', (_, path, from) => {
    const stage = field('0000000', '0000000', '0001110', '0000000')
    const { state, events } = run(at(stage, { moves: 8 - path.length }), path)

    expect(state.player).toEqual({ ...from, y: 0 })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from, to: { ...from, y: 0 }, via: [], rise: 0 },
    ])
  })

  it('높은 땅에서 뛰어내렸는데 나올 칸이 하나도 없으면 되짚어 내려온 칸으로 돌아간다', () => {
    const stage = field('0001111', '0000000', '0001111', '0000000')
    const { state, events } = run(at(stage, { moves: 5 }), ['up', 'right', 'right'])

    expect(state.player).toEqual(p(3, 2))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 1), to: p(3, 2), via: [p(4, 1), p(3, 1)], rise: 1 },
    ])
  })

  it('높은 땅에서 뛰어내려 들어왔어도 되짚다가 옆이 같은 높이로 열린 칸에서 나온다', () => {
    const stage = field('0001110', '0000000', '0001010', '0000000')
    const { state, events } = run(at(stage, { moves: 5 }), ['up', 'right', 'right'])

    expect(state.player).toEqual(p(4, 2))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 1), to: p(4, 2), via: [p(4, 1)], rise: 0 },
    ])
  })

  it('길 끝에서 들어와 길을 따라 걸었으면 시선의 오른쪽 옆 칸으로 튕겨 나온다', () => {
    const stage = field('0000000', '0000100', '0000000', '0000000')
    const { state } = run(at(stage, { moves: 6, player: p(4, 1) }), ['left', 'left'])

    expect(state.player).toEqual(p(2, 2))
  })

  it('길 끝에서 들어왔는데 양옆이 막혔으면 들어온 끝으로 곧게 돌아간다', () => {
    const stage = field('0222000', '0000100', '0222000', '0000000')
    const { state, events } = run(at(stage, { moves: 6, player: p(4, 1) }), ['left', 'left'])

    expect(state.player).toEqual(p(4, 1))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(2, 1), to: p(4, 1), via: [p(3, 1)], rise: 1 },
    ])
  })

  it('튕겨 나온 칸의 사다리를 줍고 집이면 클리어다', () => {
    const ladder = move(at(FIELD, { ...INSIDE, ladders: [p(4, 2)] }), 'right')
    const home = move(at({ ...FIELD, goal: p(4, 2) }, INSIDE), 'right')

    expect(ladder.state).toMatchObject({ player: p(4, 2), ladders: [], carrying: 'ladder' })
    expect(ladder.events.map((e) => e.type)).toEqual(['moved', 'awoke', 'spotted', 'pickedUp'])
    expect(home.state).toMatchObject({ player: p(4, 2), cleared: true })
    expect(home.events.at(-1)).toEqual({ type: 'cleared' })
  })

  it('어두워지는 수에 들어와 밝아질 때까지 안에 있으면 들어온 쪽 옆 칸으로 나온다', () => {
    const inside: Direction[] = ['up', 'right', 'right', 'right', 'left']
    const { state, events } = run(at(FIELD, { moves: 3 }), inside)

    expect(state).toMatchObject({ player: p(5, 2), moves: 8, entry: null })
    expect(spottedOf(events)).toMatchObject([{ from: p(5, 1), to: p(5, 2), via: [] }])
  })

  it('어둠 마지막 수에 들어서도 곧장 튕겨 나오고 주운 사다리는 들고 온다', () => {
    const { state, events } = move(at(FIELD, { moves: 7, ladders: [p(3, 1)] }), 'up')

    expect(state).toMatchObject({ player: p(3, 2), carrying: 'ladder', ladders: [] })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(3, 1), to: p(3, 2), via: [], rise: 0 },
    ])
  })

  it('시선 안이라도 가려진 칸과 상자 위에서는 그대로다', () => {
    const hidden = run(at(FIELD, { moves: 4, boxes: [p(2, 1)] }), CAUGHT).state
    const top = move(at(FIELD, { moves: 7, boxes: [p(3, 1), p(3, 0)] }), 'up').state

    expect(hidden).toMatchObject({ player: p(4, 1), entry: { ...p(3, 2), direction: 'up' } })
    expect(top.player).toEqual(p(3, 1))
  })

  it('상자 위에서 내려섰어도 상자에 오르지 않고 옆 칸으로 나온다', () => {
    const inLane = move(at(FIELD, { moves: 7, player: p(3, 1), boxes: [p(3, 1)] }), 'left')
    const beside = move(at(FIELD, { moves: 7, boxes: [p(3, 2)] }), 'up')

    expect(inLane.state).toMatchObject({ player: p(2, 2), boxes: [p(3, 1)] })
    expect(beside.state).toMatchObject({ player: p(3, 2), boxes: [p(3, 3)] })
    for (const { events } of [inLane, beside]) {
      expect(spottedOf(events)).toMatchObject([{ via: [], rise: 0 }])
    }
  })

  it('내려선 상자를 밀어 그 자리도 눈에 보이면 되짚지 않고 바로 옆 칸으로 나온다', () => {
    const { state, events } = run(at(FIELD, { moves: 5, player: p(3, 1), boxes: [p(3, 1)] }), [
      'left',
      'right',
      'left',
    ])

    expect(state).toMatchObject({ player: p(2, 2), boxes: [p(4, 1)] })
    expect(spottedOf(events)).toMatchObject([{ from: p(2, 1), to: p(2, 2), via: [] }])
  })

  it('가리던 해골이 걸어 나가 드러나도 들어온 쪽 옆 칸으로 간다', () => {
    // 사다리 (3,1)을 돌아가느라 둘째 수에 줄 밖으로 나가는 해골
    const { state } = run(
      at(FIELD, { moves: 6, player: p(5, 2), skulls: [p(1, 1)], ladders: [p(3, 1)] }),
      ['up', 'right'],
    )

    expect(state).toMatchObject({ player: p(6, 2), skulls: [p(2, 0)] })
  })

  it('처음 디딘 칸이 무너져 길이 짧아져도 들어온 쪽 옆 칸으로 간다', () => {
    const stage = { ...FIELD, cracks: ['.......', '.....1.', '.......', '.......'] }
    const { state } = run(at(stage, { moves: 6, player: p(5, 0) }), ['down', 'left'])

    expect(state.heights[1][5]).toBe(-1)
    expect(state.player).toEqual(p(4, 0))
  })

  it('옆 칸에 걸어온 해골을 튕겨 나가는 쪽으로 밀고 그 자리에 선다', () => {
    const { state, events } = run(at(FIELD, { moves: 6, skulls: [p(6, 2)] }), ['up', 'right'])

    expect(state).toMatchObject({ player: p(4, 2), skulls: [p(4, 3)], pushes: 0 })
    expect(events).toContainEqual({
      type: 'skullPushed',
      from: p(4, 2),
      to: p(4, 3),
      result: 'slid',
      spotted: true,
    })
    expect(state.gazes).toEqual([{ ...p(4, 3), direction: 'left' }])
  })

  const BOXED = { ...INSIDE, boxes: [p(4, 2)] }

  it('옆 칸의 상자를 한 칸 밀고 그 자리에 선다', () => {
    const { state, events } = move(at(FIELD, BOXED), 'right')

    expect(state).toMatchObject({ player: p(4, 2), boxes: [p(4, 3)], pushes: 0 })
    expect(events.slice(1)).toEqual([
      { type: 'awoke' },
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
      { type: 'boxShoved', from: p(4, 2), to: p(4, 3), result: 'slid' },
    ])
  })

  it('밀린 상자가 구덩이를 메우거나 낮은 땅으로 떨어진다', () => {
    const pit = move(at(field('0000000', '0000000', '0000000', '0000~00'), BOXED), 'right')
    const low = move(at(field('1111111', '1111111', '1111111', '1111011'), BOXED), 'right')

    expect(pit.state).toMatchObject({ player: p(4, 2), boxes: [] })
    expect(pit.state.heights[3][4]).toBe(0)
    expect(pit.events.at(-1)).toMatchObject({ type: 'boxShoved', result: 'filled' })
    expect(low.state).toMatchObject({ player: p(4, 2), boxes: [p(4, 3)] })
    expect(low.events.at(-1)).toMatchObject({ type: 'boxShoved', result: 'fell', drop: 1 })
  })

  it('밀린 상자가 스위치를 누르면 문이 열린다', () => {
    const stage = withEntities(
      { type: 'door', ...p(6, 3), id: 'a' },
      { type: 'switch', ...p(4, 3), target: 'a' },
    )

    expect(move(at(stage, BOXED), 'right').events.at(-1)).toEqual({
      type: 'door',
      id: 'a',
      open: true,
    })
  })

  it('옆 칸의 상자 뒤가 벽이면 상자를 오른쪽 옆 칸으로 튕기고 그 자리에 선다', () => {
    const { state, events } = move(
      at(field('0000000', '0000000', '0000000', '0000100'), BOXED),
      'right',
    )

    expect(state).toMatchObject({ player: p(4, 2), boxes: [p(3, 2)], pushes: 0 })
    expect(events.slice(1)).toEqual([
      { type: 'awoke' },
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
      { type: 'boxShoved', from: p(4, 2), to: p(3, 2), result: 'slid' },
    ])
  })

  it('옆으로 튕긴 상자도 구덩이를 메우고 낮은 땅으로 떨어진다', () => {
    const pit = move(at(field('0000000', '0000000', '000~000', '0000100'), BOXED), 'right')
    const low = move(at(field('1111111', '1111111', '1110111', '1111211'), BOXED), 'right')

    expect(pit.state).toMatchObject({ player: p(4, 2), boxes: [] })
    expect(pit.state.heights[2][3]).toBe(0)
    expect(pit.events.at(-1)).toMatchObject({ type: 'boxShoved', to: p(3, 2), result: 'filled' })
    expect(low.state).toMatchObject({ player: p(4, 2), boxes: [p(3, 2)] })
    expect(low.events.at(-1)).toMatchObject({ type: 'boxShoved', to: p(3, 2), result: 'fell' })
  })

  it.each<[string, Stage]>([
    ['벽', field('0000000', '0000000', '0000000', '0000100')],
    ['구덩이', field('0000000', '0000000', '0000000', '0000~00')],
  ])('옆 칸의 해골 뒤가 %s이면 해골을 오른쪽 옆 칸으로 튕기고 그 자리에 선다', (_, stage) => {
    const { state, events } = run(at(stage, { moves: 6, skulls: [p(6, 2)] }), ['up', 'right'])

    expect(state).toMatchObject({ player: p(4, 2), skulls: [p(3, 2)], pushes: 0 })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
    ])
    expect(events).toContainEqual({
      type: 'skullPushed',
      from: p(4, 2),
      to: p(3, 2),
      result: 'slid',
      spotted: true,
    })
  })

  // 뒤가 벽인 (3,2)의 해골, 오른쪽은 (2,2)
  it.each<[string, Stage, Partial<GameState>]>([
    ['상자', field('0000000', '0000000', '0000000', '0001000'), { boxes: [p(2, 2)] }],
    ['높은 땅', field('0000000', '0000000', '0010000', '0001000'), {}],
    ['구덩이', field('0000000', '0000000', '00~0000', '0001000'), {}],
  ])('뒤가 막힌 해골의 오른쪽이 %s이면 왼쪽 옆 칸으로 튕긴다', (_, stage, blocks) => {
    const inside = at(stage, {
      moves: 7,
      player: p(4, 1),
      entry: { ...p(3, 2), direction: 'up' },
      skulls: [p(3, 2)],
      ...blocks,
    })

    expect(move(inside, 'left').state).toMatchObject({ player: p(3, 2), skulls: [p(4, 2)] })
  })

  it.each<[string, Stage, Partial<GameState>]>([
    [
      '뒤와 양옆이 다 막힌',
      field('0000110', '0000000', '0000100', '0000010'),
      { boxes: [p(5, 2), p(6, 2)] },
    ],
    [
      '밀면 다른 눈에 보이는',
      {
        ...field('0000110', '0000000', '0000100', '0000000'),
        entities: [...FIELD.entities, { type: 'eye', ...p(5, 3), dir: 'up' }],
      },
      { boxes: [p(5, 2)] },
    ],
  ])('옆 칸이 %s 상자면 상자는 그대로이고 온 길로 되짚어 나온다', (_, stage, { boxes }) => {
    const inside = at(stage, {
      moves: 7,
      player: p(4, 1),
      entry: { ...p(2, 2), direction: 'up' },
      boxes,
    })
    const { state, events } = move(inside, 'right')

    expect(state).toMatchObject({ player: p(3, 2), boxes })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 1), to: p(3, 2), via: [p(4, 1), p(3, 1)], rise: 0 },
    ])
  })

  it('되짚어 나온 칸의 상자도 한 칸 밀고 그 자리에 선다', () => {
    const stage = field('0000010', '0000000', '0000010', '0000000')
    const inside: Partial<GameState> = {
      moves: 7,
      player: p(4, 1),
      entry: { ...p(2, 2), direction: 'up' },
      boxes: [p(4, 2)],
    }
    const { state, events } = move(at(stage, inside), 'right')

    expect(state).toMatchObject({ player: p(4, 2), boxes: [p(4, 3)], pushes: 0 })
    expect(events.slice(1)).toEqual([
      { type: 'awoke' },
      { type: 'spotted', from: p(5, 1), to: p(4, 2), via: [p(4, 1)], rise: 0 },
      { type: 'boxShoved', from: p(4, 2), to: p(4, 3), result: 'slid' },
    ])
  })

  const KEG = { ...p(4, 2), fuse: false, lit: 0 }

  it('옆 칸의 화약통도 상자처럼 한 칸 밀고 그 자리에 선다', () => {
    const { state, events } = move(at(FIELD, { ...INSIDE, kegs: [KEG] }), 'right')

    expect(state).toMatchObject({ player: p(4, 2), kegs: [{ ...KEG, ...p(4, 3) }], pushes: 0 })
    expect(events.slice(1)).toEqual([
      { type: 'awoke' },
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
      { type: 'kegShoved', from: p(4, 2), to: p(4, 3), result: 'slid' },
    ])
  })

  it.each<[string, Stage, Partial<GameState>, Point]>([
    ['벽이면 오른쪽', field('0000000', '0000000', '0000000', '0000100'), {}, p(3, 2)],
    ['구덩이면 오른쪽', field('0000000', '0000000', '0000000', '0000~00'), {}, p(3, 2)],
    [
      '벽이고 오른쪽도 막혔으면 왼쪽',
      field('0000000', '0000000', '0000000', '0000100'),
      { boxes: [p(3, 2)] },
      p(5, 2),
    ],
  ])('옆 칸의 화약통 뒤가 %s 옆 칸으로 튕긴다', (_, stage, blocks, to) => {
    const { state } = move(at(stage, { ...INSIDE, kegs: [KEG], ...blocks }), 'right')

    expect(state).toMatchObject({ player: p(4, 2), kegs: [{ ...KEG, ...to }] })
  })

  it('밀린 화약통은 낮은 땅으로 떨어지고 타던 심지는 그대로 탄다', () => {
    const stage = field('1111111', '1111111', '1111111', '1111011')
    const lit = { ...KEG, fuse: true, lit: 3 }
    const { state, events } = move(at(stage, { ...INSIDE, kegs: [lit] }), 'right')

    expect(state).toMatchObject({ player: p(4, 2), kegs: [{ ...lit, ...p(4, 3), lit: 2 }] })
    expect(events.at(-1)).toMatchObject({ type: 'kegShoved', result: 'fell', drop: 1 })
  })

  const BAR = { ...p(4, 2), dir: 'down', length: 2, level: 0, heat: null } as const
  const TALL = field('0000000', '0000000', '0000000', '0000000', '0000000')
  // 막대 맞은편 옆 칸도 벽인 판
  const SHUT = field('0000100', '0000000', '0000000', '0000000', '0000000')

  it('옆 칸의 막대를 길이 쪽으로 한 칸 밀거나 끝을 90도 돌리고 그 자리에 선다', () => {
    const along = move(at(TALL, { ...INSIDE, bars: [BAR] }), 'right')
    const across = { ...BAR, dir: 'right' } as const
    const turned = move(at(TALL, { ...INSIDE, bars: [across] }), 'right')

    expect(along.state).toMatchObject({ player: p(4, 2), pushes: 0 })
    expect(along.state.bars).toEqual([{ ...BAR, ...p(4, 3) }])
    expect(along.events.slice(1)).toEqual([
      { type: 'awoke' },
      { type: 'spotted', from: p(4, 1), to: p(4, 2), via: [], rise: 0 },
      { type: 'barShoved', bar: 0, from: BAR, to: { ...BAR, ...p(4, 3) }, pivot: null },
    ])
    expect(turned.state.player).toEqual(p(4, 2))
    expect(turned.state.bars).toEqual([{ ...BAR, ...p(5, 3), dir: 'up' }])
    expect(turned.events.at(-1)).toMatchObject({ type: 'barShoved', pivot: p(5, 2) })
  })

  it.each<[string, Stage, Partial<GameState>]>([
    [
      '뒤가 벽인',
      field('0000100', '0000000', '0000000', '0000000', '0000100'),
      { bars: [BAR], boxes: [] },
    ],
    ['돌며 지나갈 칸이 막힌', SHUT, { bars: [{ ...BAR, dir: 'right' }], boxes: [p(4, 3)] }],
    [
      '한 층 낮은 땅에 놓인',
      field('1111211', '1111111', '1111000', '1111000', '1111000'),
      { bars: [{ ...BAR, level: 0 }], boxes: [] },
    ],
    [
      '밀면 다른 눈에 보이는',
      { ...SHUT, entities: [...FIELD.entities, { type: 'eye', ...p(6, 2), dir: 'left' }] },
      { bars: [BAR], boxes: [] },
    ],
  ])('옆 칸이 %s 막대면 막대는 그대로이고 온 길로 되짚어 나온다', (_, stage, given) => {
    const { state, events } = move(at(stage, { ...INSIDE, ...given }), 'right')

    expect(state).toMatchObject({ player: p(3, 2), ...given })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(4, 1), to: p(3, 2), via: [p(3, 1)], rise: 0 },
    ])
  })

  it('튕겨 나온 큐브가 스위치를 떠나 내려간 발판 위 막대도 그 수에 내려앉는다', () => {
    const stage = withEntities(
      { type: 'lift', ...p(5, 3), id: 'a' },
      { type: 'lift', ...p(6, 3), id: 'b' },
      { type: 'switch', ...p(4, 1), target: 'a' },
      { type: 'switch', ...p(4, 1), target: 'b' },
    )
    const bar = { ...BAR, ...p(5, 3), dir: 'right' } as const
    const { state } = move(at(stage, { ...INSIDE, bars: [bar] }), 'right')

    expect(state).toMatchObject({ player: p(4, 2), held: [], bars: [bar] })
  })

  it.each<[string, Stage, Point]>([
    ['뒤로', field('0000100', '0000000', '0000100', '0000000'), p(3, 3)],
    ['뒤가 벽이면 옆으로', field('0000100', '0000000', '0000100', '0001000'), p(2, 2)],
  ])('들어오기 전 칸에 온 해골도 %s 밀고 그 자리에 선다', (_, stage, to) => {
    const { state } = move(at(stage, { ...INSIDE, skulls: [p(2, 2)] }), 'right')

    expect(state).toMatchObject({ player: p(3, 2), skulls: [to] })
  })

  // 들어온 칸 (3,2)에 못 밀리는 해골이 선 채 (3,1)에서 들킨 수
  const CORNERED: Partial<GameState> = {
    moves: 7,
    player: p(4, 1),
    entry: { ...p(3, 2), direction: 'up' },
    skulls: [p(3, 2)],
    boxes: [p(2, 2), p(4, 2)],
  }

  it('들어온 칸도 못 쓰면 눈에서 먼 앞뒤 한 칸으로 튕긴 뒤 들어온 쪽 옆 칸으로 나온다', () => {
    const wall = '0001000'
    const far = move(at(field(wall, '0000000', '0000000', wall), CORNERED), 'left')
    const near = move(at(field('0001100', '0000000', '0000010', '0001100'), CORNERED), 'left')

    expect(far.state).toMatchObject({ player: p(4, 2), boxes: [p(2, 2), p(4, 3)] })
    expect(spottedOf(far.events)).toEqual([
      { type: 'spotted', from: p(3, 1), to: p(4, 2), via: [p(4, 1)], rise: 0 },
    ])
    expect(near.state).toMatchObject({ player: p(2, 2), boxes: [p(4, 2), p(2, 3)] })
    expect(spottedOf(near.events)).toEqual([
      { type: 'spotted', from: p(3, 1), to: p(2, 2), via: [p(2, 1)], rise: 0 },
    ])
  })

  it('앞뒤 칸으로도 못 나가면 가장 가까운 열린 칸으로 간다', () => {
    const stage = field('0011100', '0000000', '0100010', '0011100')
    const { state, events } = move(at(stage, CORNERED), 'left')

    expect(state.player).toEqual(p(5, 0))
    expect(spottedOf(events)).toEqual([
      {
        type: 'spotted',
        from: p(3, 1),
        to: p(5, 0),
        via: [p(4, 1), p(5, 1)],
        rise: 0,
        lost: true,
      },
    ])
  })

  it('되돌아간 칸도 닳고 떠난 다 닳은 칸은 무너진다', () => {
    const stage = { ...FIELD, cracks: ['.......', '...1...', '...2...', '.......'] }
    const { state } = move(at(stage, { moves: 7 }), 'up')

    expect(state.cracks).toEqual([
      { ...p(3, 1), left: -1 },
      { ...p(3, 2), left: 1 },
    ])
    expect(state.heights[1][3]).toBe(-1)
  })

  it('튕겨 나와 밟은 스위치가 문을 연다', () => {
    const stage = withEntities(
      { type: 'door', ...p(6, 3), id: 'a' },
      { type: 'switch', ...p(4, 2), target: 'a' },
    )
    const { events } = run(at(stage, { moves: 6 }), ['up', 'right'])

    expect(events).toContainEqual({ type: 'door', id: 'a', open: true })
  })
})

describe('move 밝을 때 드러난 큐브', () => {
  it('앞을 가리던 숯 벽이 타 없어지면 들어온 쪽 옆 칸으로 튕겨 나온다', () => {
    const stage = { ...FIELD, fire: ['.......', '..#....', '.......', '.......'] }
    const inside = at(stage, {
      player: p(4, 1),
      entry: { ...p(4, 2), direction: 'up' },
      burning: [p(2, 1)],
    })
    const { state, events } = move(inside, 'right')

    expect(state).toMatchObject({ player: p(5, 2), moves: 1 })
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(5, 1), to: p(5, 2), via: [], rise: 0 },
    ])
  })
})

describe('move 눈이 뜨이는 수', () => {
  const wakes = (stage: Stage, moves: number, state: Partial<GameState> = {}) =>
    move(at(stage, { moves, ...state }), 'down').events.filter((e) => e.type === 'awoke')

  it('어둠이 끝나는 수에만 이벤트가 있고 도는 판은 도는 표시가 붙는다', () => {
    expect([2, 3, 4, 6, 7, 8].map((moves) => wakes(FIELD, moves).length)).toEqual([
      0, 0, 0, 0, 1, 0,
    ])
    expect(wakes({ ...FIELD, rules: { turn: true } }, 7)).toEqual([{ type: 'awoke', turned: true }])
    expect(wakes({ ...FIELD, entities: [] }, 7)).toEqual([])
  })

  it('튕겨 나오는 수는 눈이 뜨인 뒤에 들킨다', () => {
    const { events } = move(at(FIELD, { moves: 7 }), 'up')

    expect(events.map((e) => e.type)).toEqual(['moved', 'awoke', 'spotted'])
  })
})

describe('move 도는 눈', () => {
  const TURN: Stage = {
    ...FIELD,
    heights: rows('00000', '00000', '00000', '00000', '00000'),
    start: p(4, 4),
    goal: p(0, 0),
    entities: [{ type: 'eye', ...p(2, 2), dir: 'up' }],
    rules: { turn: true },
  }

  it('어둠이 끝날 때마다 시계 방향으로 돈다', () => {
    const facings = [0, 7, 8, 16, 24, 32].map((moves) => sights(at(TURN, { moves }))[0].direction)

    expect(facings).toEqual(['up', 'up', 'right', 'down', 'left', 'up'])
  })

  it('밝아질 때 새 시선 안의 큐브는 그 줄에 들어온 쪽 옆 칸으로 간다', () => {
    const { state } = run(at(TURN, { moves: 6, player: p(4, 3) }), ['up', 'left'])

    expect(state).toMatchObject({ player: p(3, 3), moves: 8, entry: null })
  })

  it('들어선 칸을 모르면 시선 오른쪽 옆 칸으로, 막혔으면 왼쪽 옆 칸으로 간다', () => {
    const { state, events } = move(at(TURN, { moves: 7, player: p(4, 2) }), 'left')
    const walled = { ...TURN, heights: rows('00000', '00000', '00000', '00010', '00000') }

    expect(state.player).toEqual(p(3, 3))
    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(3, 2), to: p(3, 3), via: [], rise: 0 },
    ])
    expect(move(at(walled, { moves: 7, player: p(4, 2) }), 'left').state.player).toEqual(p(3, 1))
  })

  it('들어선 칸을 모르고 양옆이 막혔으면 눈에서 먼 쪽으로 한 칸 튕긴 뒤 옆 칸으로 나온다', () => {
    const stage = { ...TURN, heights: rows('00000', '00010', '00000', '00010', '00000') }
    const { events } = move(at(stage, { moves: 7, player: p(4, 2) }), 'left')

    expect(spottedOf(events)).toEqual([
      { type: 'spotted', from: p(3, 2), to: p(4, 3), via: [p(4, 2)], rise: 0 },
    ])
  })
})
