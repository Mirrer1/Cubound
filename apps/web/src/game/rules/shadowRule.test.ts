import { describe, expect, it } from 'vitest'

import { solve } from '../solver'
import type { Stage } from '../types'
import { play } from './testStages'

// (3,0)~(6,0)이 높이 0의 그림자 다리 네 칸, 그 아래 줄은 구덩이
const SHADOW_STAGE: Stage = {
  version: 1,
  id: 'test-shadow',
  heights: [
    [0, 0, 0, -1, -1, -1, -1, 0, 0],
    [0, 0, 0, -1, -1, -1, -1, 0, 0],
  ],
  shadow: ['...0000..', '.........'],
  start: { x: 8, y: 0 },
  goal: { x: 0, y: 1 },
  entities: [],
}

// (3,0)~(5,0) 세 칸 다리
const THREE_STAGE: Stage = {
  ...SHADOW_STAGE,
  heights: [
    [0, 0, 0, -1, -1, -1, 0, 0, 0],
    [0, 0, 0, -1, -1, -1, 0, 0, 0],
  ],
  shadow: ['...000...', '.........'],
}

// (2,0) 한 칸 다리
const ONE_STAGE: Stage = {
  ...SHADOW_STAGE,
  heights: [
    [0, 0, -1, 0, 0],
    [0, 0, -1, 0, 0],
  ],
  shadow: ['..0..', '.....'],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 1 },
}

// (3,0)~(5,0) 세 칸 다리와 (2,0) 상자
const BOX_STAGE: Stage = {
  ...SHADOW_STAGE,
  heights: [
    [0, 0, 0, -1, -1, -1, 0],
    [0, 0, 0, -1, -1, -1, 0],
  ],
  shadow: ['...000.', '.......'],
  start: { x: 0, y: 0 },
  goal: { x: 6, y: 1 },
  entities: [{ type: 'box', x: 2, y: 0 }],
}

const at = (stage: Stage, x: number, y: number): Stage => ({ ...stage, start: { x, y } })

describe('그림자 다리', () => {
  it('밝을 때 다리 칸은 바닥 없는 칸이다', () => {
    const { state } = play(at(SHADOW_STAGE, 5, 0), ['left'])

    expect(state.player).toEqual({ x: 5, y: 0 })
    expect(state.moves).toBe(0)
  })

  it('어둠 1수 전의 희미한 다리는 밝을 때처럼 바닥 없는 칸이다', () => {
    const { state } = play(at(THREE_STAGE, 1, 0), ['down', 'right', 'up', 'right'])

    expect(state.player).toEqual({ x: 2, y: 0 })
    expect(state.moves).toBe(3)
  })

  it('어두워지는 수에 다리 앞에 서면 어둠 네 수 동안 세 칸 다리를 건넌다', () => {
    const path = ['right', 'left', 'right', 'right', 'right', 'right', 'right', 'right'] as const
    const { state } = play(at(THREE_STAGE, 0, 0), [...path])

    expect(play(at(THREE_STAGE, 0, 0), path.slice(0, 5)).state.player).toEqual({ x: 3, y: 0 })
    expect(state.player).toEqual({ x: 6, y: 0 })
    expect(state.moves).toBe(8)
  })

  it('밝아질 때 다리 위의 큐브는 다리에 오르기 전 칸으로 간다', () => {
    const path = ['right', 'right', 'down', 'up', 'right', 'right', 'right', 'right'] as const
    const { state, events } = play(at(SHADOW_STAGE, 0, 0), [...path])

    expect(state.player).toEqual({ x: 2, y: 0 })
    expect(state.moves).toBe(8)
    expect(events).toContainEqual({ type: 'returned', from: { x: 6, y: 0 }, to: { x: 2, y: 0 } })
  })

  it('세 칸 다리는 박자가 어긋나도 한 번 돌아온 뒤 건너진다', () => {
    const fromLeft = [0, 1].map((y) => solve({ ...at(THREE_STAGE, 1, y), goal: { x: 8, y: 1 } }))
    const fromRight = [0, 1].map((y) => solve({ ...at(THREE_STAGE, 7, y), goal: { x: 0, y: 1 } }))

    expect([...fromLeft, ...fromRight].map((r) => r.status)).toEqual(Array(4).fill('solved'))
  })

  it('네 칸 다리는 어느 쪽에서도 못 건넌다', () => {
    const ends = [0, 1].flatMap((y) => [
      solve({ ...at(SHADOW_STAGE, 1, y), goal: { x: 8, y: 1 } }),
      solve({ ...at(SHADOW_STAGE, 7, y), goal: { x: 0, y: 1 } }),
    ])

    expect(ends.map((r) => r.status)).toEqual(Array(4).fill('unsolvable'))
  })

  it('한 칸 다리는 양쪽에서 건너진다', () => {
    const fromLeft = play(at(ONE_STAGE, 1, 0), ['down', 'up', 'down', 'up', 'right', 'right'])
    const fromRight = play(at(ONE_STAGE, 3, 0), ['down', 'up', 'down', 'up', 'left', 'left'])

    expect(fromLeft.state.player).toEqual({ x: 3, y: 0 })
    expect(fromRight.state.player).toEqual({ x: 1, y: 0 })
  })

  it('어둠에 다리 위로 민 상자는 밝아질 때 그 칸을 다리 높이로 메운다', () => {
    const path = ['right', 'down', 'up', 'down', 'up', 'right', 'right', 'left'] as const
    const { state, events } = play(BOX_STAGE, [...path])

    expect(state.boxes).toEqual([])
    expect(state.heights[0].slice(3, 6)).toEqual([-1, 0, -1])
    expect(events).toContainEqual({ type: 'shadowFilled', at: { x: 4, y: 0 } })
  })

  it('어두워지는 수에 상자 뒤에 서면 세 칸 다리 너머까지 민다', () => {
    const path = ['down', 'up', 'down', 'up', 'right', 'right', 'right', 'right'] as const
    const { state } = play(at(BOX_STAGE, 1, 0), [...path])

    expect(state.boxes).toEqual([{ x: 6, y: 0 }])
    expect(state.heights).toEqual(BOX_STAGE.heights)
    expect(state.player).toEqual({ x: 2, y: 0 })
  })

  it('밝을 때와 희미할 때 다리 칸으로 민 상자는 첫 칸만 메운다', () => {
    const light = play(at(BOX_STAGE, 1, 0), ['right'])
    const faint = play(BOX_STAGE, ['right', 'down', 'up', 'right'])

    expect(light.state.heights[0].slice(3, 6)).toEqual([0, -1, -1])
    expect(faint.state.moves).toBe(4)
    expect(faint.state.boxes).toEqual([])
    expect(faint.state.heights[0].slice(3, 6)).toEqual([0, -1, -1])
  })

  it('메운 칸은 밝을 때도 바닥이다', () => {
    const { state } = play(at(BOX_STAGE, 1, 0), ['right', 'right', 'right'])

    expect(state.player).toEqual({ x: 3, y: 0 })
    expect(state.moves).toBe(2)
  })
})
