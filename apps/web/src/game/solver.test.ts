import { describe, expect, it } from 'vitest'

import { createState, move } from './rules'
import { DEVOUR_STAGE, LURE_STAGE } from './rules/testStages'
import { deadEnds } from './searchStats'
import { eachMove, forSearch, minPushes, moveLimit, solve, stars } from './solver'
import type { Entity, Stage } from './types'

const STAGE: Stage = {
  version: 1,
  id: 'test-solver',
  name: '풀이 테스트',
  heights: [
    [0, 0, 0],
    [0, -1, 0],
    [0, 0, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 2 },
  entities: [],
}

// 상자를 (1,2)로 밀면 (2,1)을 메울 수단이 없어 막히는 판
const BOX_TRAP: Stage = {
  version: 1,
  id: 'test-dead-end',
  heights: [
    [0, 0, 0, -1],
    [0, 0, -1, 0],
    [0, -1, -1, -1],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 3, y: 1 },
  entities: [{ type: 'box', x: 1, y: 1 }],
}

// 화로 (0,0)에서 불을 붙여 화약통 (2,0)을 터뜨려야 한 층 벽 (3,0)을 넘는 판
const KEG: Stage = {
  version: 1,
  id: 'test-solver-keg',
  heights: [[0, 0, 0, 1, 0]],
  fire: ['@....'],
  start: { x: 1, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [{ type: 'keg', x: 2, y: 0 }],
}

// 막대 (1,0)-(2,0)을 밀어 두 칸 구덩이 (3,0)-(4,0)에 다리를 놓는 판
const BAR: Stage = {
  version: 1,
  id: 'test-solver-bar',
  heights: [[0, 0, 0, -1, -1, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 6, y: 0 },
  entities: [{ type: 'bar', x: 1, y: 0, axis: 'x' }],
}

// 불씨 (1,1)을 밟아 숯 벽 (1,0)을 태우면 막대 (2,0)-(3,0)이 세 칸이 되어 세 칸 구덩이를 건너는 판
const FORGE: Stage = {
  version: 1,
  id: 'test-solver-forge',
  heights: [
    [0, 0, 0, 0, -1, -1, -1, 0],
    [0, 0, -1, -1, -1, -1, -1, -1],
  ],
  fire: ['.#......', '.*......'],
  start: { x: 0, y: 1 },
  goal: { x: 7, y: 0 },
  entities: [{ type: 'bar', x: 2, y: 0, axis: 'x' }],
  rules: { forge: true, moveLimit: 99 },
}

const TRAM_STAGE: Stage = {
  version: 1,
  id: 'test-solver-tram',
  name: '발판 풀이 테스트',
  heights: [
    [0, 0, 0, 0, -1],
    [0, -1, -1, -1, 0],
    [0, 0, 0, 0, -1],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 4, y: 1 },
  entities: [
    {
      type: 'tram',
      x: 1,
      y: 1,
      id: 'tram-a',
      level: 0,
      cells: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
      ],
      dir: 1,
    },
  ],
}

const SWAMP_STAGE: Stage = {
  version: 1,
  id: 'test-swamp-solver',
  heights: [[0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 3, y: 0 },
  entities: [],
  swamp: ['.#..'],
}

// 늪을 지나는 짧은 길과 늪이 없는 먼 길이 같은 갈림목에서 만나는 판
const DEEP_SWAMP_STAGE: Stage = {
  version: 1,
  id: 'test-swamp-deepen-solver',
  heights: [
    [0, 0, 0, -1, -1, -1, -1],
    [0, -1, 0, -1, -1, -1, -1],
    [0, 0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 2 },
  goal: { x: 6, y: 2 },
  entities: [],
  swamp: ['.......', '.......', '.#.###.'],
  rules: { swampDeepen: true },
}

const MUSHROOM_STAGE: Stage = {
  version: 1,
  id: 'test-solver-mushroom',
  heights: [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 5, y: 1 },
  entities: [],
  mushroom: ['......', '.#....', '......'],
}

// (2,1) 버섯을 밟아야 끝나 구멍을 지나쳐 다녀오는 판
const WITHER_STAGE: Stage = {
  ...MUSHROOM_STAGE,
  id: 'test-solver-wither',
  goal: { x: 0, y: 0 },
  mushroom: ['......', '..#...', '......'],
  rules: { mushroomWither: true },
}

// 뿌리에 선 채 시작해 덩굴이 세 칸 다 자라야 건너는 판
const VINE_STAGE: Stage = {
  version: 1,
  id: 'test-solver-vine',
  heights: [[0, 0, -1, -1, -1, 0]],
  start: { x: 1, y: 0 },
  goal: { x: 5, y: 0 },
  entities: [
    {
      type: 'vine',
      id: 'a',
      x: 1,
      y: 0,
      cells: [
        { x: 2, y: 0 },
        { x: 3, y: 0 },
        { x: 4, y: 0 },
      ],
    },
  ],
}

// 한 층 내려선 (2, 0)에 심고 올라선 채 솟아야 구멍에 닿는 판, 나갈 길도 탈 발판도 없는 자리
// 발판 길 쪽으로 밀어 제자리에서 기다리는 네 수
const SEED_STAGE: Stage = {
  version: 1,
  id: 'test-solver-seed',
  heights: [
    [1, 1, 0, 1],
    [-1, -1, -1, -1],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 3, y: 0 },
  entities: [
    { type: 'seed', x: 1, y: 0 },
    {
      type: 'tram',
      id: 't',
      level: 1,
      dir: 1,
      x: 3,
      y: 1,
      cells: [
        { x: 2, y: 1 },
        { x: 3, y: 1 },
      ],
    },
  ],
}

describe('solve', () => {
  it('최소 이동 수와 그대로 따라 하면 클리어되는 경로를 돌려준다', () => {
    const result = solve(STAGE)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(4)
    expect(result.path).toHaveLength(4)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(STAGE))
    expect(end.cleared).toBe(true)
  })

  it('목표에 갈 수 없으면 unsolvable을 돌려준다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 1],
      ],
      goal: { x: 2, y: 2 },
    }

    expect(solve(stage).status).toBe('unsolvable')
  })

  it('상자를 밀어야 하는 경로도 찾는다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 1, 1]],
      start: { x: 0, y: 0 },
      goal: { x: 4, y: 0 },
      entities: [{ type: 'box', x: 1, y: 0 }],
    }
    const result = solve(stage)

    expect(result).toEqual({
      status: 'solved',
      moves: 4,
      path: ['right', 'right', 'right', 'right'],
    })
  })

  // (1,2)를 낮은 (1,1)에서 메우면 4수, 높은 (2,2)에서 메우면 6수이고 집에는 높게 메워야 닿는 판
  it('상자로 메운 높이가 다르면 다른 상태로 본다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [-1, 0, 1, 1],
        [-1, 0, 1, 1],
        [1, -1, 1, 1],
      ],
      start: { x: 3, y: 1 },
      goal: { x: 0, y: 2 },
      entities: [{ type: 'box', x: 2, y: 1 }],
    }

    expect(solve(stage)).toMatchObject({ status: 'solved', moves: 8 })
  })

  it('얼음 미끄러짐을 반영해 최소 이동 수를 찾는다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 0, 0]],
      start: { x: 0, y: 0 },
      goal: { x: 4, y: 0 },
      ice: ['.###.'],
    }

    expect(solve(stage)).toEqual({ status: 'solved', moves: 1, path: ['right'] })
  })

  it('탐색 상태 수 한도를 넘으면 limit을 돌려준다', () => {
    expect(solve(STAGE, { maxStates: 2 }).status).toBe('limit')
  })

  it('보스 이동 제한이 있어도 최소 이동 수는 달라지지 않는다', () => {
    const limited: Stage = { ...STAGE, rules: { moveLimit: 1 } }

    expect(solve(limited)).toEqual(solve(STAGE))
  })

  it('불 상태가 다르면 다른 상태로 보고 숯 벽이 재가 되기를 기다린다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 0]],
      fire: ['.*#.'],
      start: { x: 0, y: 0 },
      goal: { x: 3, y: 0 },
    }

    expect(solve(stage)).toEqual({
      status: 'solved',
      moves: 5,
      path: ['right', 'left', 'right', 'right', 'right'],
    })
  })

  it('큐브 불의 남은 수가 다르면 다른 상태로 보고 화로에 다녀온다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 0]],
      fire: ['@.#.'],
      start: { x: 1, y: 0 },
      goal: { x: 3, y: 0 },
    }

    expect(solve(stage)).toEqual({
      status: 'solved',
      moves: 7,
      path: ['left', 'right', 'right', 'left', 'right', 'right', 'right'],
    })
  })
})

describe('moveLimit', () => {
  it('최소 이동 수에 20% 여유를 올림해 더한다', () => {
    expect(moveLimit(20)).toBe(24)
    expect(moveLimit(7)).toBe(9)
  })
})

describe('stars', () => {
  it('★★ 여유의 절반 안이면 3개, 여유 안이면 2개, 그 밖은 1개다', () => {
    expect(stars(20, 20)).toBe(3)
    expect(stars(22, 20)).toBe(3)
    expect(stars(23, 20)).toBe(2)
    expect(stars(24, 20)).toBe(2)
    expect(stars(25, 20)).toBe(1)
  })

  it('보통 판 ★★★ 기준은 최소 이동 + 10%(올림)다', () => {
    expect(stars(33, 30)).toBe(3)
    expect(stars(34, 30)).toBe(2)
    expect(stars(66, 60)).toBe(3)
    expect(stars(99, 90)).toBe(3)
    expect(stars(100, 90)).toBe(2)
  })

  it('보스 이동 제한을 넘기면 그 제한을 별 기준으로 쓴다', () => {
    expect(stars(21, 20, 22)).toBe(3)
    expect(stars(22, 20, 22)).toBe(2)
    expect(stars(23, 20, 22)).toBe(1)
  })

  it('제한 안에 클리어하면 항상 별이 2개 이상이다', () => {
    const limit = 22
    const inside = Array.from({ length: limit - 20 + 1 }, (_, i) => stars(20 + i, 20, limit))

    expect(inside.every((count) => count >= 2)).toBe(true)
  })
})

describe('minPushes', () => {
  it('상자가 없으면 0번이다', () => {
    expect(minPushes(STAGE)).toEqual({ status: 'solved', pushes: 0 })
  })

  it('상자를 꼭 밀어야 하는 맵은 최소로 미는 횟수를 돌려준다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 0, 1, 1]],
      start: { x: 0, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [{ type: 'box', x: 1, y: 0 }],
    }

    expect(minPushes(stage)).toEqual({ status: 'solved', pushes: 2 })
  })

  it('밀지 않고 돌아가는 길이 있으면 최소 이동 풀이가 밀어도 0번이다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [0, 0, 0, 0, 0],
        [0, 0, -1, 0, 0],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 0, y: 1 },
      goal: { x: 4, y: 1 },
      entities: [{ type: 'box', x: 1, y: 1 }],
    }
    const solved = solve(stage)

    expect(solved.status === 'solved' && solved.moves).toBe(4)
    expect(minPushes(stage)).toEqual({ status: 'solved', pushes: 0 })
  })

  it('목표에 갈 수 없으면 unsolvable을 돌려준다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [0, 0, 0],
        [0, 0, 1],
        [0, 1, 1],
      ],
    }

    expect(minPushes(stage)).toEqual({ status: 'unsolvable' })
  })

  it('탐색 상태 수 한도를 넘으면 limit을 돌려준다', () => {
    expect(minPushes(STAGE, { maxStates: 2 })).toEqual({ status: 'limit' })
  })
})

describe('eachMove', () => {
  it('시작에서 닿는 모든 이동을 이벤트와 함께 넘긴다', () => {
    const reached = new Set<string>()
    const fills: string[] = []
    const done = eachMove(BOX_TRAP, (moved, events) => {
      reached.add(`${moved.player.x},${moved.player.y}`)
      events.forEach((e) => {
        if (e.type === 'pushed' && e.result === 'filled') fills.push(`${e.to.x},${e.to.y}`)
      })
    })

    expect(done).toBe(true)
    expect(reached.has('3,1')).toBe(true)
    expect(new Set(fills)).toEqual(new Set(['2,1', '1,2']))
  })

  it('막힌 이동도 그 이벤트와 함께 넘긴다', () => {
    const blocked: string[] = []
    eachMove(STAGE, (_, events) => {
      events.forEach((e) => e.type === 'blocked' && blocked.push(e.direction))
    })

    expect(blocked).toContain('up')
  })

  it('탐색 상태 수 한도를 넘으면 false를 돌려준다', () => {
    expect(eachMove(STAGE, () => {}, { maxStates: 2 })).toBe(false)
  })
})

describe('solve 화약통', () => {
  it('화약통을 터뜨려 깎은 칸을 다른 상태로 보고 길을 찾는다', () => {
    const solved = solve(KEG)

    expect(solved.status).toBe('solved')
    expect(solved.status === 'solved' && solved.moves).toBe(7)
  })

  it('터진 자리만 다른 상태는 같은 상태로 본다', () => {
    // 평지에서 화약통을 (2,0)에서 터뜨리거나 (3,0)으로 밀고 터뜨려도 높이와 화약통은 같은 판
    const flat: Stage = {
      ...KEG,
      heights: [[0, 0, 0, 0, 0, 0, 0]],
      fire: ['@......'],
      goal: { x: 6, y: 0 },
    }
    const result = deadEnds(flat)

    expect(result.status === 'ok' && result.states).toBe(38)
  })
})

describe('solve 막대', () => {
  it('막대 자리와 높이를 상태로 보고 다리를 놓아 건넌다', () => {
    const solved = solve(BAR)

    expect(solved.status === 'solved' && solved.moves).toBe(6)
  })

  it('달군 쇠 판은 이동 제한을 빼도 늘어나는 규칙을 남긴다', () => {
    expect(solve(FORGE).status).toBe('solved')
    expect(solve({ ...FORGE, rules: undefined }).status).toBe('unsolvable')
  })
})

describe('solve 삼키는 불', () => {
  it('상자를 써서 불씨를 밟고 다 탄 숯 벽 줄을 지나 집에 가는 길을 찾는다', () => {
    const solved = solve(DEVOUR_STAGE)

    expect(solved.status === 'solved' && solved.moves).toBe(10)
  })

  it('상자가 없으면 불씨를 밟는 순간 다리까지 다 타서 풀리지 않는다', () => {
    expect(solve({ ...DEVOUR_STAGE, entities: [] }).status).toBe('unsolvable')
  })

  it('탐색 판에도 한꺼번에 타는 규칙을 남긴다', () => {
    expect(forSearch(DEVOUR_STAGE).rules).toEqual({ devour: true })
  })
})

describe('solve 움직이는 발판', () => {
  it('발판을 타고 건너는 최소 이동 경로를 찾는다', () => {
    const result = solve(TRAM_STAGE)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return

    const end = result.path.reduce((state, d) => move(state, d).state, createState(TRAM_STAGE))
    expect(end.cleared).toBe(true)
    expect(result.moves).toBe(3)
  })
})

describe('solve 늪', () => {
  it('늪 한 칸을 지나면 버둥거리는 두 수가 더 든다', () => {
    const plain = solve({ ...SWAMP_STAGE, swamp: undefined })
    const swamp = solve(SWAMP_STAGE)

    expect(plain).toEqual({ status: 'solved', moves: 3, path: ['right', 'right', 'right'] })
    expect(swamp.status === 'solved' && swamp.moves).toBe(5)
  })
})

describe('solve 깊어지는 늪', () => {
  it('빠진 횟수가 다르면 다른 상태로 보고 먼 길을 고른다', () => {
    const plain = solve({ ...DEEP_SWAMP_STAGE, rules: undefined })
    const deepen = solve(DEEP_SWAMP_STAGE)

    expect(plain.status === 'solved' && plain.moves).toBe(14)
    expect(deepen.status === 'solved' && deepen.moves).toBe(19)
    expect(deepen.status === 'solved' && deepen.path[0]).toBe('up')
  })

  it('깊어짐은 남기고 이동 제한만 빼고 찾는다', () => {
    const stage: Stage = { ...DEEP_SWAMP_STAGE, rules: { swampDeepen: true, moveLimit: 3 } }

    const result = solve(stage)

    expect(result.status === 'solved' && result.moves).toBe(19)
  })
})

describe('solve 버섯', () => {
  it('버섯으로 두 칸을 건너뛰는 최소 이동 수를 구한다', () => {
    const result = solve(MUSHROOM_STAGE)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(3)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(MUSHROOM_STAGE))
    expect(end.cleared).toBe(true)
  })

  it('시드는 판은 버섯을 다 밟아야 끝나는 것을 반영한다', () => {
    const plain = solve({ ...WITHER_STAGE, rules: undefined })
    const result = solve(WITHER_STAGE)

    expect(plain.status === 'solved' && plain.moves).toBe(1)
    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(6)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(WITHER_STAGE))
    expect(end.cleared).toBe(true)
    expect(end.mushrooms).toEqual([])
  })
})

describe('solve 덩굴', () => {
  it('제자리로 돌아와도 덩굴이 더 자랐으면 다른 상태로 보고 기다려서 건넌다', () => {
    const result = solve(VINE_STAGE)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(6)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(VINE_STAGE))
    expect(end.cleared).toBe(true)
  })

  it('굳는 자리는 남기고 찾아 다 자랄 때까지 밟지 않는다', () => {
    const stage: Stage = { ...VINE_STAGE, rules: { vineStop: true } }
    const result = solve(stage)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(8)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(stage))
    expect(end.cleared).toBe(true)
  })
})

describe('solve 씨앗', () => {
  it('평지에서 옆 칸을 오가며 기다려 올라탄 채 솟아야만 한 층 위 구멍에 닿는다', () => {
    const stage: Stage = {
      version: 1,
      id: 'test-solver-seed-flat',
      heights: [[0, 0, 0, 1]],
      start: { x: 0, y: 0 },
      goal: { x: 3, y: 0 },
      entities: [{ type: 'seed', x: 1, y: 0 }],
    }
    const result = solve(stage)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(8)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(stage))
    expect(end.cleared).toBe(true)
  })

  it('심은 칸 위에서 기다린 수를 다른 상태로 보고 같이 솟아 건넌다', () => {
    const result = solve(SEED_STAGE)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(8)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(SEED_STAGE))
    expect(end.cleared).toBe(true)
  })

  it('콩나무는 남기고 찾아 두 번 솟은 칸에서 두 층 높은 구멍으로 간다', () => {
    // (2, 1)에 위쪽을 보고 심는 판, 세 칸 발판 길로 솟은 칸 위에서도 기다리는 자리
    const stage: Stage = {
      ...SEED_STAGE,
      heights: [
        [0, 0, 1, 0],
        [0, 0, 0, 2],
        [0, 0, -1, -1],
        [0, 0, -1, -1],
      ],
      start: { x: 0, y: 1 },
      goal: { x: 3, y: 1 },
      entities: [
        { type: 'seed', x: 1, y: 1 },
        {
          type: 'tram',
          id: 't',
          level: 0,
          dir: 1,
          x: 2,
          y: 3,
          cells: [
            { x: 2, y: 2 },
            { x: 2, y: 3 },
            { x: 3, y: 3 },
          ],
        },
      ],
      rules: { seedGrow: true },
    }
    const result = solve(stage)

    expect(solve({ ...stage, rules: undefined }).status).toBe('unsolvable')
    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(12)

    const end = result.path.reduce((state, d) => move(state, d).state, createState(stage))
    expect(end.cleared).toBe(true)
  })
})

describe('solve 바람', () => {
  it('바람에 밀려 같은 칸을 다시 지나도 남은 수가 다르면 다른 상태로 본다', () => {
    // 네 수째에 왼쪽으로 한 칸 밀려 두 수를 더 걷는 판
    const stage: Stage = {
      version: 1,
      id: 'test-wind',
      heights: [[0, 0, 0, 0, 0, 0]],
      start: { x: 0, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [],
      rules: { wind: 'left' },
    }
    const result = solve(stage)

    expect(result.status).toBe('solved')
    if (result.status !== 'solved') return
    expect(result.moves).toBe(6)
    expect(solve({ ...stage, rules: undefined })).toMatchObject({ status: 'solved', moves: 5 })
  })
})

describe('solve 물', () => {
  it('상자를 띄워 타고 물길을 건너는 최소 풀이를 찾는다', () => {
    const stage: Stage = {
      version: 1,
      id: 'test-water',
      heights: [
        [1, 1, 0, 1, 1],
        [1, 1, 0, 1, 1],
        [1, 1, 0, 1, 1],
      ],
      water: 1,
      start: { x: 0, y: 1 },
      goal: { x: 4, y: 1 },
      entities: [{ type: 'box', x: 1, y: 0 }],
    }

    expect(solve(stage)).toEqual({
      status: 'solved',
      moves: 6,
      path: ['up', 'right', 'right', 'right', 'right', 'down'],
    })
  })
})

describe('solve 묶인 배', () => {
  // 물 높이 1, y 1~3이 물 칸, (2,0) 말뚝에 줄 길이 2로 묶인 배가 (1,1), 자유 배가 (2,3)
  const TETHER_STAGE: Stage = {
    version: 1,
    id: 'test-solver-tether',
    heights: [
      [1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [1, 1, 1, 1, 1],
    ],
    water: 1,
    start: { x: 1, y: 0 },
    goal: { x: 0, y: 4 },
    entities: [
      { type: 'box', x: 1, y: 1 },
      { type: 'box', x: 2, y: 3 },
      { type: 'post', x: 2, y: 0, length: 2, boat: { x: 1, y: 1 } },
    ],
  }

  it('묶인 배가 못 가는 곳은 자유 배로 갈아타 건너는 길을 찾는다', () => {
    expect(solve(TETHER_STAGE)).toEqual({
      status: 'solved',
      moves: 7,
      path: ['down', 'right', 'down', 'down', 'down', 'left', 'left'],
    })
  })

  it('묶인 배와 자유 배가 자리를 맞바꾸면 다른 상태로 센다', () => {
    const pond: Stage = {
      ...TETHER_STAGE,
      heights: [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
      ],
      goal: { x: 3, y: 3 },
      entities: [
        { type: 'box', x: 1, y: 1 },
        { type: 'box', x: 2, y: 2 },
        { type: 'post', x: 0, y: 1, length: 3, boat: { x: 1, y: 1 } },
      ],
    }
    const found = deadEnds(pond)

    expect(found.status === 'ok' && found.states).toBe(148)
  })
})

describe('solve 마개', () => {
  // 물 높이 1, (1,1) 땅 상자 아래 (1,2)와 오른쪽 (2,1)에 소용돌이, 어느 쪽을 막아도 큐브는 (1,1)
  const PLUG_STAGE: Stage = {
    version: 1,
    id: 'test-solver-plug',
    heights: [
      [1, 1, 1, 1],
      [1, 1, 0, 1],
      [1, 0, 1, 1],
      [1, 1, 1, 1],
    ],
    water: 1,
    start: { x: 0, y: 0 },
    goal: { x: 3, y: 3 },
    entities: [
      { type: 'whirlpool', x: 1, y: 2 },
      { type: 'whirlpool', x: 2, y: 1 },
      { type: 'box', x: 1, y: 1 },
    ],
    rules: { plug: true },
  }

  it('어느 소용돌이를 막았는지가 다르면 다른 상태로 센다', () => {
    const found = deadEnds(PLUG_STAGE)

    expect(found.status === 'ok' && found.states).toBe(41)
  })

  it('막은 소용돌이 칸을 배로 지나는 길을 찾는다', () => {
    // (2,2) 소용돌이를 (2,1) 상자로 막아야 (1,2) 배로 건너는 판, x 3의 높이 3 벽
    const channel: Stage = {
      ...PLUG_STAGE,
      heights: [
        [1, 1, 1, 3, 1],
        [1, 1, 1, 3, 1],
        [1, 0, 0, 0, 1],
      ],
      goal: { x: 4, y: 0 },
      entities: [
        { type: 'whirlpool', x: 2, y: 2 },
        { type: 'box', x: 2, y: 1 },
        { type: 'box', x: 1, y: 2 },
      ],
    }
    const result = solve(channel)

    expect(result.status === 'solved' && result.moves).toBe(10)
  })
})

describe('solve 얼음 돌', () => {
  // 물 높이 1, y 2 줄이 물 칸, x 2의 높이 3 벽, (1,1) 돌을 아래로 띄워 언 칸 (0,2)로 건너는 판
  const STONE_STAGE: Stage = {
    version: 1,
    id: 'test-solver-ice-stone',
    heights: [
      [1, 1, 3],
      [1, 1, 3],
      [0, 0, 0],
      [1, 1, 1],
    ],
    water: 1,
    start: { x: 0, y: 0 },
    goal: { x: 1, y: 3 },
    entities: [{ type: 'iceStone', x: 1, y: 1 }],
  }

  it('돌 자리가 다른 상태를 합치지 않아 같은 칸으로 돌아오는 풀이를 찾는다', () => {
    const result = solve(STONE_STAGE)

    expect(result.status === 'solved' && result.path).toEqual([
      'right',
      'down',
      'left',
      'down',
      'right',
    ])
  })

  it('녹는 판은 숫자를 지킨 채 푼다', () => {
    expect(solve({ ...STONE_STAGE, rules: { melt: 2 } }).status).toBe('solved')
    expect(solve({ ...STONE_STAGE, rules: { melt: 1 } }).status).toBe('unsolvable')
  })
})

describe('solve 갑문', () => {
  // 물 높이 1, 가 웅덩이 (1,0)의 배가 장치가 빈 동안 높은 물에 떠 집 (2,0)과 같은 높이
  const LOCK: Stage = {
    version: 1,
    id: 'test-solver-lock',
    heights: [[2, 0, 2, 2, 0]],
    water: 1,
    start: { x: 0, y: 0 },
    goal: { x: 2, y: 0 },
    entities: [
      { type: 'box', x: 1, y: 0 },
      { type: 'sluice', x: 3, y: 0 },
    ],
    rules: { lock: { x: 1, y: 0 } },
  }

  it('갑문 규칙을 지킨 채 푼다', () => {
    expect(solve(LOCK)).toEqual({ status: 'solved', moves: 2, path: ['right', 'right'] })
    expect(solve({ ...LOCK, rules: undefined }).status).toBe('unsolvable')
  })
})

describe('solve 밀물', () => {
  // 물 높이 2, (1,1) 물에 배, (2,1)과 골 (3,1)이 높이 3, 밀물 때 배로 오르는 판
  const TIDE: Stage = {
    version: 1,
    id: 'test-solver-tide',
    heights: [
      [3, 3, 5, 5],
      [3, 0, 3, 3],
    ],
    water: 2,
    start: { x: 1, y: 0 },
    goal: { x: 3, y: 1 },
    entities: [{ type: 'box', x: 1, y: 1 }],
    rules: { tide: true },
  }

  it('같은 자리라도 물때가 다르면 다른 상태로 보고 밀물을 기다려 푼다', () => {
    const solved = solve(TIDE)

    expect(solved.status).toBe('solved')
    expect(solved.status === 'solved' && solved.moves).toBe(7)
    expect(solve({ ...TIDE, rules: undefined }).status).toBe('unsolvable')
  })
})

describe('solve 어둠', () => {
  it('그림자 다리가 없는 어둠 판은 박자를 상태에 넣지 않는다', () => {
    const night = deadEnds({ ...STAGE, id: '21-1' })
    const plain = deadEnds(STAGE)

    expect(night.status === 'ok' && night.states).toBe(plain.status === 'ok' && plain.states)
  })
})

describe('solve 해골', () => {
  it('어둠에 걷는 해골을 불러 스위치에 세워 푼다', () => {
    expect(solve(LURE_STAGE)).toMatchObject({ status: 'solved', moves: 11 })
    expect(solve({ ...LURE_STAGE, id: 'test-day' }).status).toBe('unsolvable')
  })

  it('보스 해골이 먼저 집 앞을 막으면 못 푼다', () => {
    // 큐브가 7수에 닿는 집 앞 (5,0)으로 윗줄 (x,0)의 보스 해골도 가는 판
    const race = (x: number): Stage => ({
      version: 1,
      id: '22-1',
      heights: [
        [0, 0, 0, 0, 0, 0, 0],
        [-1, -1, -1, -1, -1, 0, -1],
        [0, 0, 0, 0, 0, 0, -1],
      ],
      start: { x: 0, y: 2 },
      goal: { x: 6, y: 0 },
      entities: [{ type: 'skull', x, y: 0, boss: true }],
    })

    expect(solve(race(2))).toMatchObject({ status: 'solved', moves: 8 })
    expect(solve(race(3)).status).toBe('unsolvable')
    expect(solve({ ...race(3), id: 'test-day' })).toMatchObject({ status: 'solved', moves: 8 })
  })

  it('같은 자리라도 어둠 박자가 다르면 다른 상태로 본다', () => {
    // 두 칸을 오가는 큐브, 해골과 골은 떨어진 칸
    const apart: Stage = {
      version: 1,
      id: '22-1',
      heights: [[0, 0, -1, 0, -1, 0]],
      start: { x: 0, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [{ type: 'skull', x: 3, y: 0 }],
    }
    const result = deadEnds(apart)

    expect(result.status === 'ok' && result.states).toBe(8)
  })
})

describe('solve 눈', () => {
  // 눈 (0,1)이 보는 가운뎃줄 너머의 집 (2,0)
  const EYE: Stage = {
    version: 1,
    id: '24-1',
    heights: [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    start: { x: 2, y: 2 },
    goal: { x: 2, y: 0 },
    entities: [{ type: 'eye', x: 0, y: 1, dir: 'right' }],
  }

  it('어둠을 기다려 시선을 건넌다', () => {
    expect(solve(EYE)).toMatchObject({ status: 'solved', moves: 5 })
    expect(solve({ ...EYE, id: 'test-day' }).status).toBe('unsolvable')
  })

  it('한 어둠에 닿지 않는 집은 눈이 도는 판에서만 닿는다', () => {
    // 눈 (0,0)이 보는 외길 끝의 집 (1,0), 들어서는 칸은 반대쪽 끝
    const lane: Stage = {
      ...EYE,
      heights: [
        [0, 0, 0, 0, 0, 0, 0],
        [-1, -1, -1, -1, -1, 0, 0],
      ],
      start: { x: 5, y: 1 },
      goal: { x: 1, y: 0 },
      entities: [{ type: 'eye', x: 0, y: 0, dir: 'right' }],
    }
    const long: Stage = {
      ...lane,
      heights: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [-1, -1, -1, -1, -1, -1, 0, 0],
      ],
      start: { x: 6, y: 1 },
    }

    expect(solve(lane)).toMatchObject({ status: 'solved', moves: 8 })
    expect(solve(long).status).toBe('unsolvable')
    expect(solve({ ...long, rules: { turn: true } }).status).toBe('solved')
  })
})

describe('solve 갈고리', () => {
  // 갈고리 (2,2)로 상자 하나는 구덩이 (3,2)에, 하나는 스위치 옆에 끌어와 문 (6,2)를 여는 판
  const HOOK: Stage = {
    version: 1,
    id: 'test-solver-hook',
    heights: [
      [2, 2, 0, 2, 2, 2, 2],
      [0, 0, 0, 0, 2, 2, 2],
      [0, 0, 0, -1, 0, 0, 0],
      [2, 0, 0, 2, 2, 2, 0],
    ],
    start: { x: 0, y: 2 },
    goal: { x: 6, y: 3 },
    entities: [
      { type: 'hook', x: 2, y: 2 },
      { type: 'box', x: 2, y: 0 },
      { type: 'box', x: 5, y: 2 },
      { type: 'switch', x: 1, y: 1, target: 'd' },
      { type: 'door', x: 6, y: 2, id: 'd' },
    ],
  }

  // 쏘기 전에 상자 (5,1)을 갈고리 (1,1) 줄 밖으로 치워 두어야 하는 판
  const PIERCE: Stage = {
    version: 1,
    id: 'test-solver-pierce',
    heights: [
      [0, 0, 0, 0, 0, 0, 2, 2],
      [0, 0, 0, -1, 0, 0, 2, 2],
      [2, 2, 0, 2, 2, -1, 0, 0],
    ],
    start: { x: 0, y: 1 },
    goal: { x: 7, y: 2 },
    entities: [
      { type: 'hook', x: 1, y: 1 },
      { type: 'box', x: 4, y: 1 },
      { type: 'box', x: 5, y: 1 },
      { type: 'switch', x: 2, y: 2, target: 'd' },
      { type: 'door', x: 6, y: 2, id: 'd' },
    ],
    rules: { pierce: true },
  }

  // 갈고리 (4,1)로 구덩이 (3,1)을 한 층 높이로 메워야 집에 닿는 판, 상자를 밀어 메우면 바닥 높이
  const DEPTH: Stage = {
    version: 1,
    id: 'test-solver-depth',
    heights: [
      [0, 1, -1, 1, -1, -1],
      [0, 1, 0, -1, 1, 1],
      [0, 0, 0, 0, 0, 0],
      [-1, -1, 0, 0, -1, -1],
    ],
    start: { x: 1, y: 0 },
    goal: { x: 3, y: 0 },
    entities: [
      { type: 'hook', x: 4, y: 1 },
      { type: 'box', x: 1, y: 1 },
      { type: 'box', x: 5, y: 2 },
    ],
  }

  const withoutHook = (stage: Stage): Stage => ({
    ...stage,
    entities: stage.entities.filter((e) => e.type !== 'hook'),
  })

  it('상자를 끌어와야 하는 판의 최소 이동 수를 구한다', () => {
    expect(solve(HOOK)).toMatchObject({ status: 'solved', moves: 13 })
    expect(solve(withoutHook(HOOK)).status).toBe('unsolvable')
  })

  it('같은 구덩이라도 메운 높이가 다르면 다른 상태로 본다', () => {
    expect(solve(DEPTH)).toMatchObject({ status: 'solved', moves: 12 })
  })

  it('이동 제한을 빼도 꿰뚫는 규칙을 남긴다', () => {
    const limited: Stage = { ...PIERCE, rules: { pierce: true, moveLimit: 5 } }

    expect(solve(limited)).toMatchObject({ status: 'solved', moves: 26 })
    expect(solve({ ...PIERCE, rules: undefined })).toMatchObject({ status: 'solved', moves: 12 })
    expect(solve(withoutHook(PIERCE)).status).toBe('unsolvable')
  })

  it('꿰뚫는 판은 첫 수에 바로 쏘면 못 푼다', () => {
    const { player, heights, boxes } = move(createState(PIERCE), 'right').state
    const fixed = PIERCE.entities.filter((e) => e.type !== 'box')
    const entities = [...fixed, ...boxes.map((p): Entity => ({ type: 'box', ...p }))]

    expect(solve({ ...PIERCE, heights, start: player, entities }).status).toBe('unsolvable')
  })
})
