import { describe, expect, it } from 'vitest'

import type { Direction, GameEvent, GameState, Stage } from '../types'
import { move } from './moveRule'
import { grabbers } from './skullRule'
import { createState } from './stateRule'
import { LURE_STAGE, play } from './testStages'

// 해골 (6,1)이 큐브 (0,1)과 한 줄인 평지
const FIELD: Stage = {
  version: 1,
  id: '22-1',
  name: '해골 테스트',
  heights: [
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 0, y: 0 },
  entities: [{ type: 'skull', x: 6, y: 1 }],
}

// 한 줄 길, 큐브 (0,0)과 해골 (5,0)
const LANE: Stage = {
  ...FIELD,
  heights: [
    [0, 0, 0, 0, 0, 0],
    [-1, -1, -1, -1, -1, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 5, y: 1 },
  entities: [{ type: 'skull', x: 5, y: 0 }],
}

// 윗줄 보스 해골 (0,0)이 오른쪽 끝 집 (6,0)으로 가는 길, 큐브는 떨어진 아랫줄
const RACE: Stage = {
  ...FIELD,
  heights: [
    [0, 0, 0, 0, 0, 0, 0],
    [-1, -1, -1, -1, -1, -1, -1],
    [0, 0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 2 },
  goal: { x: 6, y: 0 },
  entities: [{ type: 'skull', x: 0, y: 0, boss: true }],
}

// 어둠 첫 수부터 두는 상태
const DARK: Partial<GameState> = { moves: 4 }

const at = (stage: Stage, state: Partial<GameState> = {}): GameState => ({
  ...createState(stage),
  ...state,
})

const run = (state: GameState, directions: Direction[]) =>
  directions.reduce<{ state: GameState; events: GameEvent[] }>(
    (result, d) => move(result.state, d),
    { state, events: [] },
  )

describe('createState 해골', () => {
  it('해골 자리를 담는다', () => {
    expect(createState(FIELD).skulls).toEqual([{ x: 6, y: 1 }])
  })
})

describe('move 해골 밀기', () => {
  const near = { skulls: [{ x: 1, y: 1 }] }

  it('상자처럼 밀리고 밀기 횟수를 센다', () => {
    const { state, events } = move(at(FIELD, near), 'right')

    expect(state.skulls).toEqual([{ x: 2, y: 1 }])
    expect(state.player).toEqual({ x: 1, y: 1 })
    expect(state.pushes).toBe(1)
    expect(events[0]).toEqual({
      type: 'skullPushed',
      from: { x: 1, y: 1 },
      to: { x: 2, y: 1 },
      result: 'slid',
    })
  })

  it('낮은 칸으로 밀면 떨어지고 구덩이 쪽으로는 막힌다', () => {
    const ledge = { ...LANE, heights: [[1, 1, 0, 0, 0, 0], LANE.heights[1]] }
    const pit = { ...LANE, heights: [[0, 0, -1, 0, 0, 0], LANE.heights[1]] }
    const beside = { skulls: [{ x: 1, y: 0 }] }

    expect(move(at(ledge, beside), 'right').events[0]).toMatchObject({
      type: 'skullPushed',
      result: 'fell',
      drop: 1,
    })
    expect(move(at(pit, beside), 'right').events).toEqual([
      { type: 'blocked', direction: 'right', skull: true },
    ])
  })

  it('뒤가 상자나 다른 해골이나 집이면 막힌다', () => {
    const stuck = (state: Partial<GameState>, stage = LANE) =>
      move(at(stage, { skulls: [{ x: 1, y: 0 }], ...state }), 'right').state.moves

    expect(stuck({ boxes: [{ x: 2, y: 0 }] })).toBe(0)
    expect(
      stuck({
        skulls: [
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
      }),
    ).toBe(0)
    expect(stuck({}, { ...LANE, goal: { x: 2, y: 0 } })).toBe(0)
  })

  it('높은 칸에서 해골 위로 내려설 수 없다', () => {
    const ledge = { ...LANE, heights: [[1, 0, 0, 0, 0, 0], LANE.heights[1]] }
    const { state, events } = move(at(ledge, { skulls: [{ x: 1, y: 0 }] }), 'right')

    expect(state.player).toEqual({ x: 0, y: 0 })
    expect(events).toEqual([{ type: 'blocked', direction: 'right' }])
  })
})

describe('move 해골 걷기', () => {
  it('밝을 때 둔 수에는 제자리다', () => {
    const { state } = run(at(FIELD), ['down', 'up', 'down', 'up'])

    expect(state.moves).toBe(4)
    expect(state.skulls).toEqual([{ x: 6, y: 1 }])
  })

  it('어둠에 둔 네 수 동안 한 칸씩 걷고 밝아지면 멈춘다', () => {
    const path: Direction[] = ['down', 'up', 'down', 'up', 'down']
    const spots = path.map((_, i) => run(at(FIELD, DARK), path.slice(0, i + 1)).state.skulls[0].x)

    expect(spots).toEqual([5, 4, 3, 2, 2])
    expect(move(at(FIELD, DARK), 'down').events).toContainEqual({
      type: 'skullWalked',
      from: { x: 6, y: 1 },
      to: { x: 5, y: 1 },
      rise: 0,
    })
  })

  it('구덩이와 상자를 돌아가고 상자를 밀지 않는다', () => {
    const wall = [FIELD.heights[0], [0, 0, 0, 0, 0, -1, 0], FIELD.heights[2]]
    const boxes = [{ x: 5, y: 0 }]
    const { state } = move(at({ ...FIELD, heights: wall }, { ...DARK, boxes }), 'right')

    expect(state.skulls).toEqual([{ x: 6, y: 2 }])
    expect(state.boxes).toEqual(boxes)
  })

  it('집과 닫힌 문과 옆에 선 해골은 벽이고 길이 없으면 큐브에 가장 가까운 자리로 걷는다', () => {
    const home = { ...LANE, goal: { x: 3, y: 0 } }
    const door: Stage = {
      ...LANE,
      entities: [...LANE.entities, { type: 'door', x: 3, y: 0, id: 'a' }],
    }
    const pair = [
      { x: 5, y: 0 },
      { x: 2, y: 0 },
    ]

    expect(move(at(home, DARK), 'right').state.skulls).toEqual([{ x: 4, y: 0 }])
    expect(move(at(door, DARK), 'right').state.skulls).toEqual([{ x: 4, y: 0 }])
    expect(move(at(LANE, { ...DARK, skulls: pair }), 'right').state.skulls).toEqual([
      { x: 4, y: 0 },
      { x: 2, y: 0 },
    ])
  })

  it('길이 없는 해골은 가장 가까운 자리에 닿으면 옆 칸과 한 칸씩 오간다', () => {
    const home = { ...LANE, goal: { x: 3, y: 0 } }
    const path: Direction[] = ['right', 'left', 'right', 'left']
    const spots = path.map((_, i) => run(at(home, DARK), path.slice(0, i + 1)).state.skulls[0].x)

    expect(spots).toEqual([4, 5, 4, 5])
  })

  it('사방이 막힌 해골은 제자리에서 움찔한다', () => {
    const cage = { ...LANE, goal: { x: 5, y: 0 } }
    const { state, events } = move(at(cage, { ...DARK, skulls: [{ x: 5, y: 1 }] }), 'right')

    expect(state.skulls).toEqual([{ x: 5, y: 1 }])
    expect(events).toContainEqual({ type: 'skullStuck', at: { x: 5, y: 1 } })
  })

  it('길이가 같은 길이 여럿이면 좌우로 먼저 걷는다', () => {
    const from = { skulls: [{ x: 3, y: 0 }] }
    const left = at(FIELD, { ...DARK, ...from, player: { x: 1, y: 2 } })
    const right = at(FIELD, { ...DARK, ...from, player: { x: 5, y: 2 } })

    expect(move(left, 'left').state.skulls).toEqual([{ x: 2, y: 0 }])
    expect(move(right, 'right').state.skulls).toEqual([{ x: 4, y: 0 }])
  })

  it('같은 칸으로 가는 둘은 좌우로 걷는 해골이 먼저고 다른 해골은 기다린다', () => {
    const fork = [
      [-1, -1, -1, 0, -1, -1, -1],
      [0, 0, 0, 0, 0, 0, 0],
    ]
    const skulls = [
      { x: 3, y: 0 },
      { x: 4, y: 1 },
    ]
    const stage = { ...FIELD, heights: fork, goal: { x: 6, y: 1 } }

    expect(move(at(stage, { ...DARK, skulls }), 'right').state.skulls).toEqual([
      { x: 3, y: 0 },
      { x: 3, y: 1 },
    ])
  })

  it('줄지은 해골은 앞 해골이 비운 칸으로 따라 걷는다', () => {
    const skulls = [
      { x: 5, y: 0 },
      { x: 4, y: 0 },
    ]

    expect(move(at(LANE, { ...DARK, skulls }), 'right').state.skulls).toEqual([
      { x: 4, y: 0 },
      { x: 3, y: 0 },
    ])
  })

  it('낮은 칸으로는 몇 층이든 내려가고 그 층 수를 남긴다', () => {
    const high = { ...LANE, heights: [[0, 0, 0, 0, 0, 2], LANE.heights[1]] }
    const { state, events } = move(at(high, DARK), 'right')

    expect(state.skulls).toEqual([{ x: 4, y: 0 }])
    expect(events).toContainEqual(expect.objectContaining({ type: 'skullWalked', rise: -2 }))
  })

  it('높은 칸으로도 사다리 없이 몇 층이든 오르고 그 층 수를 남긴다', () => {
    const ledge = { ...LANE, heights: [[3, 3, 3, 0, 0, 0], LANE.heights[1]] }
    const skulls = [{ x: 3, y: 0 }]
    const { state, events } = move(at(ledge, { ...DARK, skulls }), 'right')

    expect(state.skulls).toEqual([{ x: 2, y: 0 }])
    expect(events).toContainEqual(expect.objectContaining({ type: 'skullWalked', rise: 3 }))
  })

  it('길이가 같은 길이 여럿이면 큐브에 곧게 가까워지는 쪽으로 먼저 걷는다', () => {
    const stage = {
      ...FIELD,
      heights: [Array(5).fill(2), Array(5).fill(2), ...Array(2).fill(Array(5).fill(0))],
    }
    const { state } = move(
      at(stage, { ...DARK, player: { x: 2, y: 0 }, skulls: [{ x: 2, y: 3 }] }),
      'down',
    )

    expect(state.skulls).toEqual([{ x: 2, y: 2 }])
  })

  it('밟은 무너지는 칸은 해골마다 한 번씩 닳는다', () => {
    const stage = {
      ...LANE,
      heights: [Array(8).fill(0), [...Array(7).fill(-1), 0]],
      goal: { x: 7, y: 1 },
      cracks: ['....2...', '........'],
    }
    const skulls = [
      { x: 5, y: 0 },
      { x: 6, y: 0 },
    ]
    const left = (n: number) =>
      run(at(stage, { ...DARK, skulls }), (['right', 'left', 'right'] as const).slice(0, n)).state
        .cracks[0].left

    expect([1, 2, 3].map(left)).toEqual([1, 0, -1])
  })

  it('한 칸 밀어 두고 앞서 가면 따라온 해골이 밝아질 때 스위치에 서서 문을 연다', () => {
    const path = ['right', 'up', 'right', 'right', 'right', 'down', 'down', 'right'] as const
    const pushed = play(LURE_STAGE, [...path])
    const passed = play(LURE_STAGE, ['up', 'right', ...path.slice(2)])

    expect(pushed.state.moves).toBe(8)
    expect(pushed.state.skulls).toEqual([{ x: 4, y: 1 }])
    expect(pushed.events).toContainEqual({ type: 'door', id: 'a', open: true })
    expect(passed.state.skulls).not.toEqual([{ x: 4, y: 1 }])
  })
})

describe('move 보스 해골', () => {
  const boss = (x: number, y = 0) => ({ x, y, boss: true as const })
  const spots = (state: GameState) => {
    const path: Direction[] = ['right', 'left', 'right', 'left', 'right']
    return path.map((_, i) => {
      const [{ x, y }] = run(state, path.slice(0, i + 1)).state.skulls
      return [x, y]
    })
  }

  it('보스 표시를 담는다', () => {
    expect(createState(RACE).skulls).toEqual([boss(0)])
  })

  it('어둠에 둔 수마다 큐브가 아니라 집 쪽으로 한 칸 걷고 밝아지면 멈춘다', () => {
    expect(spots(at(RACE, DARK))).toEqual([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [4, 0],
    ])
  })

  it('집 앞에 닿으면 남은 어둠에도 그 자리를 막는다', () => {
    expect(spots(at(RACE, { ...DARK, skulls: [boss(3)] })).slice(0, 4)).toEqual([
      [4, 0],
      [5, 0],
      [5, 0],
      [5, 0],
    ])
  })

  it('집 옆 칸이면 높이와 상관없이 그 칸에서 집 앞을 막는다', () => {
    const ledge: Stage = {
      ...RACE,
      heights: [
        [1, 0, 1],
        [1, 1, 1],
        [-1, -1, -1],
        [0, 0, 0],
      ],
      start: { x: 0, y: 3 },
      goal: { x: 2, y: 0 },
    }

    expect(spots(at(ledge, DARK)).slice(0, 4)).toEqual([
      [1, 0],
      [1, 0],
      [1, 0],
      [1, 0],
    ])
  })

  it('큐브나 상자가 길을 다 막으면 제자리다', () => {
    const boxes = [{ x: 2, y: 0 }]

    expect(move(at(RACE, { ...DARK, boxes }), 'right').state.skulls).toEqual([boss(0)])
    expect(move(at(RACE, { ...DARK, player: { x: 2, y: 0 } }), 'left').state.skulls).toEqual([
      boss(0),
    ])
  })

  it('옆에 선 큐브를 물지 않는다', () => {
    const beside = at(RACE, { ...DARK, player: { x: 1, y: 0 } })

    expect(grabbers(beside)).toEqual([])
    expect(move(beside, 'right').state.player).toEqual({ x: 2, y: 0 })
  })

  it('밀려도 보스로 남고 큐브가 비킨 뒤 다시 집으로 간다', () => {
    const pushed = move(at(RACE, { player: { x: 3, y: 0 }, skulls: [boss(2)] }), 'left').state
    const passed = at(RACE, { ...DARK, skulls: pushed.skulls })

    expect(pushed.skulls).toEqual([boss(1)])
    expect(move(passed, 'right').state.skulls).toEqual([boss(2)])
  })

  it('다른 해골보다 먼저 걷고 떠난 칸은 뒤 해골이 이어 걷는다', () => {
    const cross: Stage = {
      ...RACE,
      heights: [
        [-1, -1, 0, -1, -1],
        [0, 0, 0, 0, 0],
        [-1, -1, 0, -1, -1],
        [-1, -1, 0, -1, -1],
      ],
      start: { x: 2, y: 3 },
      goal: { x: 4, y: 1 },
    }
    const walked = (x: number, y: number) =>
      move(at(cross, { ...DARK, skulls: [{ x, y }, boss(1, 1)] }), 'up').state.skulls

    expect(walked(2, 0)).toEqual([{ x: 2, y: 0 }, boss(2, 1)])
    expect(walked(0, 1)).toEqual([{ x: 1, y: 1 }, boss(2, 1)])
  })

  it('집 앞에 멈춘 보스는 다른 해골에게 벽이다', () => {
    const stage: Stage = {
      ...RACE,
      heights: [
        [-1, -1, 0, -1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      start: { x: 0, y: 1 },
      goal: { x: 2, y: 0 },
    }
    const skulls = [{ x: 3, y: 1 }, boss(2, 1)]

    expect(move(at(stage, { ...DARK, skulls }), 'down').state.skulls).toEqual([
      { x: 3, y: 2 },
      boss(2, 1),
    ])
  })
})

describe('move 해골과 다른 요소', () => {
  it('상자와 화약통과 막대를 해골이 선 칸으로 밀 수 없다', () => {
    const skulls = [{ x: 3, y: 0 }]
    const boxes = [{ x: 2, y: 0 }]
    const kegs = [{ x: 2, y: 0, fuse: false, lit: 0 }]
    const bars = [{ x: 1, y: 0, dir: 'right' as const, length: 2, level: 0, heat: null }]
    const player = { x: 1, y: 0 }

    expect(move(at(LANE, { skulls, boxes, player }), 'right').state.boxes).toEqual(boxes)
    expect(move(at(LANE, { skulls, kegs, player }), 'right').state.kegs).toEqual(kegs)
    expect(move(at(LANE, { skulls, bars }), 'right').state.bars).toEqual(bars)
  })

  it('어둠에 해골은 구덩이에 놓인 막대 다리를 건너온다', () => {
    const stage: Stage = { ...LANE, heights: [[0, 0, -1, -1, 0, 0], LANE.heights[1]] }
    const bars = [{ x: 2, y: 0, dir: 'right' as const, length: 2, level: 0, heat: null }]
    const skulls = [{ x: 4, y: 0 }]
    const start = at(stage, { ...DARK, bars, skulls, player: { x: 1, y: 0 } })
    const { state } = run(start, ['left', 'right'])

    expect(state.skulls).toEqual([{ x: 2, y: 0 }])
  })

  it('땅에 놓인 막대는 어둠에도 해골을 막는다', () => {
    const bars = [{ x: 2, y: 0, dir: 'right' as const, length: 2, level: 0, heat: null }]
    const start = at(LANE, { ...DARK, bars, player: { x: 1, y: 0 } })
    const { state } = run(start, ['left', 'right', 'left'])

    expect(state.skulls[0].x).toBeGreaterThanOrEqual(4)
  })

  it('해골이 선 숯에는 불이 번지지 않는다', () => {
    const stage: Stage = { ...LANE, fire: ['.*==..', '......'] }
    const { state, events } = move(at(stage, { skulls: [{ x: 2, y: 0 }] }), 'right')

    expect(state.burning).toEqual([])
    expect(events).toContainEqual({ type: 'ashed', cells: [], smothered: [{ x: 2, y: 0 }] })
  })

  it('화약통이 터지면 해골은 선 칸째 한 층 내려앉는다', () => {
    const stage: Stage = {
      ...FIELD,
      heights: [FIELD.heights[0], [0, 0, 0, 1, 0, 0, 0], FIELD.heights[2]],
      fire: ['.......', '.......', '....#..'],
      entities: [
        { type: 'skull', x: 3, y: 1 },
        { type: 'keg', x: 4, y: 1 },
      ],
    }
    const { state } = move(at(stage, { burning: [{ x: 4, y: 2 }] }), 'right')

    expect(state.kegs).toEqual([])
    expect(state.heights[1][3]).toBe(0)
    expect(state.skulls).toEqual([{ x: 3, y: 1 }])
  })

  it('엘리베이터 발판에 실려 올라간 해골은 옆 큐브를 잡지 않는다', () => {
    const entities: Stage['entities'] = [
      { type: 'skull', x: 2, y: 0 },
      { type: 'lift', x: 2, y: 0, id: 'a' },
    ]
    const flat = { ...LANE, entities }
    const raised: Stage = {
      ...LANE,
      entities: [...entities, { type: 'switch', x: 1, y: 0, target: 'a' }],
    }

    expect(grabbers(move(at(flat, DARK), 'right').state)).toEqual([{ x: 2, y: 0 }])
    expect(grabbers(move(at(raised, DARK), 'right').state)).toEqual([])
  })
})

describe('move 해골에게 붙잡힘', () => {
  // 큐브가 한 칸 다가가면 해골도 한 칸 걸어와 (1,1)과 (2,1)로 맞닿는 자리
  const meet = { skulls: [{ x: 3, y: 1 }] }

  it('어둠에 바로 옆이면 누른 쪽으로 버둥대며 제자리에서 한 수가 간다', () => {
    const held = move(at(FIELD, { ...DARK, ...meet }), 'right').state
    const { state, events } = move(held, 'left')

    expect(grabbers(held)).toEqual([{ x: 2, y: 1 }])
    expect(state.player).toEqual({ x: 1, y: 1 })
    expect(state.moves).toBe(6)
    expect(events).toEqual([{ type: 'wriggled', direction: 'left' }])
  })

  it('밝아지면 풀려 걷는다', () => {
    const held = move(at(FIELD, { moves: 6, ...meet }), 'right').state
    const { state } = run(held, ['left', 'left'])

    expect(state.moves).toBe(9)
    expect(state.player).toEqual({ x: 0, y: 1 })
  })

  it('어둠이 내릴 때 이미 옆이면 네 수를 잃는다', () => {
    const { state } = run(at(FIELD, { moves: 3, skulls: [{ x: 2, y: 1 }] }), [
      'right',
      ...Array<Direction>(4).fill('left'),
    ])

    expect(state.moves).toBe(8)
    expect(state.player).toEqual({ x: 1, y: 1 })
    expect(grabbers(state)).toEqual([])
  })

  it('밝을 때 옆에 선 해골은 잡지 않는다', () => {
    const { state } = move(at(FIELD, { skulls: [{ x: 2, y: 1 }] }), 'right')

    expect(grabbers(state)).toEqual([])
    expect(move(state, 'left').state.player).toEqual({ x: 0, y: 1 })
  })

  it('턱 위의 큐브에게는 발밑에 서지 않고 턱으로 올라와 같은 높이에서 잡는다', () => {
    const stage = { ...FIELD, heights: [FIELD.heights[0], Array(7).fill(1), FIELD.heights[2]] }
    const { state } = move(at(stage, { ...DARK, skulls: [{ x: 2, y: 2 }] }), 'right')

    expect(state.skulls).toEqual([{ x: 2, y: 1 }])
    expect(grabbers(state)).toEqual([{ x: 2, y: 1 }])
  })

  it('같은 높이 옆 칸이 없으면 가장 가까운 옆 칸에서 잡지 않고 기다린다', () => {
    const boxes = [{ x: 1, y: 1 }]
    const onBox = at(FIELD, { ...DARK, boxes, player: { x: 1, y: 1 }, skulls: [{ x: 3, y: 1 }] })
    const { state } = run(onBox, ['up', 'up'])

    expect(state.skulls).toEqual([{ x: 2, y: 1 }])
    expect(grabbers(state)).toEqual([])
  })

  it('상자 위에 선 큐브는 잡히지 않는다', () => {
    const boxes = [{ x: 0, y: 1 }]

    expect(grabbers(at(FIELD, { ...DARK, boxes, skulls: [{ x: 1, y: 1 }] }))).toEqual([])
  })

  it('집에 들어간 수는 잡히지 않는다', () => {
    const { state } = move(at(FIELD, { ...DARK, skulls: [{ x: 1, y: 0 }] }), 'up')

    expect(state.cleared).toBe(true)
    expect(grabbers(state)).toEqual([])
  })

  it('버둥대는 동안 다른 해골은 걸어와 함께 잡고 한 수에 한 번만 버둥댄다', () => {
    const skulls = [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ]
    const { state } = move(at(FIELD, { ...DARK, skulls }), 'right')

    expect(state.moves).toBe(5)
    expect(grabbers(state)).toEqual([
      { x: 1, y: 1 },
      { x: 0, y: 2 },
    ])
  })
})

describe('move 해골이 보는 쪽', () => {
  it('걸으면 가는 쪽, 붙잡으면 큐브 쪽을 보고 밝아져도 그대로 본다', () => {
    const walked = move(at(FIELD, DARK), 'up').state
    const caught = move(at(FIELD, { ...DARK, skulls: [{ x: 3, y: 1 }] }), 'right').state

    expect(walked.gazes).toEqual([{ x: 5, y: 1, direction: 'left' }])
    expect(caught.gazes).toEqual([{ x: 2, y: 1, direction: 'left' }])
    expect(run(caught, ['left', 'left', 'left', 'left']).state.gazes).toEqual(caught.gazes)
  })

  it('밀린 해골은 보던 쪽을 그대로 본다', () => {
    const gazes = [{ x: 1, y: 1, direction: 'up' as const }]
    const { state } = move(at(FIELD, { skulls: [{ x: 1, y: 1 }], gazes }), 'right')

    expect(state.gazes).toEqual([{ x: 2, y: 1, direction: 'up' }])
  })

  it('갈고리에 끌려온 해골은 보던 쪽을 그대로 본다', () => {
    const hook: Stage = { ...LANE, entities: [...LANE.entities, { type: 'hook', x: 1, y: 0 }] }
    const gazesFrom = (x: number) =>
      move(at(hook, { skulls: [{ x, y: 0 }], gazes: [{ x, y: 0, direction: 'up' }] }), 'right')
        .state.gazes

    expect(gazesFrom(5)).toEqual([{ x: 2, y: 0, direction: 'up' }])
    // 갈고리 칸에서 밀려나자마자 걸린 해골
    expect(gazesFrom(1)).toEqual([{ x: 2, y: 0, direction: 'up' }])
  })

  it('갈고리에 끌려온 수에 붙잡으면 큐브 쪽, 걸으면 가는 쪽을 본다', () => {
    const hook: Stage = { ...LANE, entities: [...LANE.entities, { type: 'hook', x: 1, y: 0 }] }
    // 구덩이 (2,0) 너머 (3,0)에 앉아 큐브에게 갈 길이 없는 해골
    const pit: Stage = { ...hook, heights: [[0, 0, -1, 0, 0, 0], LANE.heights[1]] }

    expect(move(at(hook, DARK), 'right').state.gazes).toEqual([{ x: 2, y: 0, direction: 'left' }])
    expect(move(at(pit, DARK), 'right').state.gazes).toEqual([{ x: 4, y: 0, direction: 'right' }])
  })

  it('멈춰 있는 해골은 보던 쪽을 그대로 본다', () => {
    const gazes = [{ x: 5, y: 1, direction: 'up' as const }]
    const stuck = at({ ...LANE, goal: { x: 5, y: 0 } }, { ...DARK, skulls: [{ x: 5, y: 1 }] })

    expect(move({ ...stuck, gazes }, 'right').state.gazes).toEqual(gazes)
  })
})

describe('move 해골 알림', () => {
  it('붙잡은 해골과 놓은 해골을 알린다', () => {
    const grab = move(at(FIELD, { ...DARK, skulls: [{ x: 3, y: 1 }] }), 'right')
    const { events } = run(grab.state, ['left', 'left', 'left'])

    expect(grab.events).toContainEqual({ type: 'grabbed', at: [{ x: 2, y: 1 }] })
    expect(events).toEqual([
      { type: 'wriggled', direction: 'left' },
      { type: 'released', at: [{ x: 2, y: 1 }] },
    ])
  })

  it('어둠이 내리는 수와 버둥대는 동안 다가온 해골도 붙잡음으로 알린다', () => {
    const falling = move(at(FIELD, { moves: 3, skulls: [{ x: 2, y: 1 }] }), 'right')
    const skulls = [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ]
    const joined = move(at(FIELD, { ...DARK, skulls }), 'right')

    expect(falling.events).toContainEqual({
      type: 'grabbed',
      at: [{ x: 2, y: 1 }],
      nightfall: true,
    })
    expect(joined.events).toContainEqual({ type: 'grabbed', at: [{ x: 0, y: 2 }] })
  })

  it('이번 수에 열린 문으로 든 걸음과 그 수가 어둠 마지막 수인지 알린다', () => {
    const stage: Stage = {
      ...LANE,
      entities: [
        { type: 'skull', x: 4, y: 0 },
        { type: 'switch', x: 1, y: 0, target: 'a' },
        { type: 'door', x: 3, y: 0, id: 'a' },
      ],
    }

    const walked = {
      type: 'skullWalked',
      from: { x: 4, y: 0 },
      to: { x: 3, y: 0 },
      rise: 0,
      opened: true,
    }

    expect(move(at(stage, DARK), 'right').events).toContainEqual(walked)
    expect(move(at(stage, { moves: 7 }), 'right').events).toContainEqual({ ...walked, dawn: true })
  })

  it('먼저 걸은 해골이 연 문으로 든 걸음은 해골이 연 문으로 알린다', () => {
    const stage: Stage = {
      ...LANE,
      heights: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [-1, -1, -1, -1, -1, -1, -1, 0],
      ],
      start: { x: 7, y: 0 },
      goal: { x: 7, y: 1 },
      entities: [
        { type: 'skull', x: 1, y: 0 },
        { type: 'skull', x: 2, y: 0 },
        { type: 'switch', x: 0, y: 0, target: 'a' },
        { type: 'door', x: 3, y: 0, id: 'a' },
      ],
    }
    const { events } = move(at(stage, DARK), 'left')

    expect(events.filter((e) => e.type === 'skullWalked')).toEqual([
      { type: 'skullWalked', from: { x: 1, y: 0 }, to: { x: 0, y: 0 }, rise: 0 },
      {
        type: 'skullWalked',
        from: { x: 2, y: 0 },
        to: { x: 3, y: 0 },
        rise: 0,
        opened: true,
        bySkull: true,
      },
    ])
  })
})
