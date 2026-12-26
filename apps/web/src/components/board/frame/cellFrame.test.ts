import { describe, expect, it } from 'vitest'

import { boardCells, cubeFirst, drawOrderOf } from './cellFrame'
import { NO_CHAIN } from './curveFrame'
import { sceneFrame } from './sceneFrame'
import { swampTime } from './swampFrame'
import { hookShot, onLine } from './testStages'
import { durationOf, hookShotOf } from './timeFrame'
import type { VineLook } from './vineFrame'
import { toScreen } from '@/game/iso'
import type { Bar, Direction, GameState, Stage } from '@/game/types'

const NO_VINES = new Map<string, VineLook>()

describe('boardCells', () => {
  it('바닥 있는 칸만 화면 좌표와 함께 앞뒤 순서로 모은다', () => {
    const heights = [
      [0, 1],
      [-1, 0],
    ]
    const cells = boardCells(heights, heights, new Map(), NO_VINES)

    expect(cells.map((cell) => cell.key)).toEqual(['0-0', '1-0', '1-1'])
    expect(cells[1]).toEqual({
      ...toScreen({ x: 1, y: 0 }, 1),
      h: 1,
      rail: '',
      pit: false,
      bare: false,
      p: { x: 1, y: 0 },
      key: '1-0',
    })
  })

  it('막대가 걸친 구덩이 칸은 칸 없이 그 위만 그리는 자리로 둔다', () => {
    const heights = [[0, -1, -1]]
    const cells = boardCells(heights, heights, new Map(), NO_VINES, '', '1-0')

    expect(cells.map((cell) => cell.key)).toEqual(['0-0', '1-0'])
    expect(cells[1]).toMatchObject({ h: 0, bare: true, pit: false })
  })

  it('발판 길 칸은 높이 0의 구덩이로 둔다', () => {
    const heights = [[0, -1]]
    const cells = boardCells(heights, heights, new Map([['1-0', '-1,0']]), NO_VINES)

    expect(cells[1]).toMatchObject({ key: '1-0', h: 0, pit: true, rail: '-1,0' })
  })

  it('아직 바닥 없는 덩굴 길은 구덩이로 둔다', () => {
    const heights = [[0, -1]]
    const vines = new Map([['1-0', {} as VineLook]])
    const cells = boardCells(heights, heights, new Map(), vines)

    expect(cells[1]).toMatchObject({ key: '1-0', h: 0, pit: true })
  })

  it('메운 칸이 다시 구멍이 되면 사라지기 전 높이로 그린다', () => {
    const cells = boardCells([[0, -1]], [[0, 0]], new Map(), NO_VINES)

    expect(cells[1]).toMatchObject({ key: '1-0', h: 0, pit: false })
  })

  it('상자가 메우는 중인 칸은 앞 높이로 판정한다', () => {
    const vines = new Map([['1-0', {} as VineLook]])

    expect(boardCells([[0, 0]], [[0, -1]], new Map(), vines, '1-0')[1].pit).toBe(true)
    expect(boardCells([[0, 0]], [[0, -1]], new Map(), vines)[1].pit).toBe(false)
  })
})

describe('cubeFirst', () => {
  const at = (x: number, y: number) => ({ p: { x, y } })
  const order = (cells: { p: { x: number; y: number } }[]) => cells.map(({ p }) => `${p.x},${p.y}`)

  it('큐브 칸을 같은 깊이 칸들 맨 앞으로 옮긴다', () => {
    const cells = [at(0, 0), at(1, 0), at(0, 1), at(2, 0), at(1, 1), at(0, 2)]

    expect(order(cubeFirst(cells, { x: 0, y: 1 }))).toEqual([
      '0,0',
      '0,1',
      '1,0',
      '2,0',
      '1,1',
      '0,2',
    ])
    expect(order(cubeFirst(cells, { x: 0, y: 2 }))).toEqual([
      '0,0',
      '1,0',
      '0,1',
      '0,2',
      '2,0',
      '1,1',
    ])
  })

  it('이미 맨 앞이거나 큐브 칸이 목록에 없으면 그대로다', () => {
    const cells = [at(0, 0), at(1, 0), at(0, 1)]

    expect(cubeFirst(cells, { x: 1, y: 0 })).toBe(cells)
    expect(cubeFirst(cells, { x: 5, y: 5 })).toBe(cells)
  })

  it('맨 뒤 순서를 고르면 같은 깊이 칸들 맨 뒤로 옮긴다', () => {
    const cells = [at(0, 0), at(2, 0), at(1, 1), at(0, 2), at(2, 1)]

    expect(order(cubeFirst(cells, { x: 2, y: 0 }, true))).toEqual([
      '0,0',
      '1,1',
      '0,2',
      '2,0',
      '2,1',
    ])
  })
})

describe('drawOrderOf', () => {
  // 갈고리가 나가는 수의 진행도 t에서 칸을 그리는 차례
  const orderAt = (
    t: number,
    direction: Direction,
    state: Partial<GameState> = {},
    stage: Partial<Stage> = {},
  ) => {
    const { prev, game, events } = hookShot(direction, state, stage)
    const { start, end } = hookShotOf(events)!.times
    const scene = sceneFrame({
      game,
      prevGame: prev,
      events,
      prevEvents: [],
      t: t < 0 ? 0 : (start + (end - start) * t) / durationOf(events),
      chain: NO_CHAIN,
      restarting: false,
      swampSeconds: swampTime(prev, game),
      trams: [],
      filled: [],
      lanes: new Map(),
    })
    const cells = boardCells(
      game.heights,
      prev.heights,
      new Map(),
      NO_VINES,
      scene.hook?.filling,
      scene.hook?.bare,
    )
    const keys = drawOrderOf(cells, scene, game.heights).map((cell) => cell.key)
    return { scene, cells, keys, before: cells.map((cell) => cell.key) }
  }
  const depthOf = (key: string) => key.split('-').reduce((sum, n) => sum + Number(n), 0)

  it('갈고리 칸은 큐브가 오기 전에도 같은 깊이 칸 중 먼저다', () => {
    const { keys } = orderAt(-1, 'left')

    expect(keys.filter((key) => depthOf(key) === 12)[0]).toBe('6-6')
  })

  it('끌려오는 것과 나는 갈고리의 칸은 같은 깊이 칸 중 먼저, 깊이 차례는 그대로다', () => {
    const { scene, keys, before } = orderAt(0.5, 'right', { boxes: [onLine('right', 5)] })
    const moving = scene.hook!.cells.map((p) => `${p.x}-${p.y}`)

    expect(moving.length).toBeGreaterThan(0)
    for (const key of moving) {
      const sameDepth = keys.filter((other) => depthOf(other) === depthOf(key))
      expect(sameDepth.slice(0, moving.length)).toContain(key)
    }
    expect(keys.map(depthOf)).toEqual(before.map(depthOf))
  })

  it.each<Direction>(['right', 'down', 'left', 'up'])(
    '%s 큐브가 선 갈고리 칸은 같은 깊이 칸 중 맨 먼저다',
    (direction) => {
      const { keys } = orderAt(0.5, direction, { boxes: [onLine(direction, 5)] })

      expect(keys.find((key) => depthOf(key) === 12)).toBe('6-6')
    },
  )

  it.each(
    (['right', 'down', 'left', 'up'] as const).flatMap((d) =>
      [1, -1].map((side) => [d, side] as const),
    ),
  )(
    '%s 기울어 오는 막대(옆 칸 %i)는 같은 깊이 조각 중 화면 뒤쪽 조각이 먼저다',
    (direction, side) => {
      const [a, b] = [onLine(direction, 4), onLine(direction, 4, side)]
      const dir = a.y === b.y ? 'right' : 'down'
      const bar = {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        dir,
        length: 2,
        level: 0,
        heat: null,
      }
      const wrong = Array.from({ length: 300 }, (_, i) => {
        const { scene, keys } = orderAt(i / 300, direction, { bars: [bar as Bar] })
        const pieces = scene.bar.draws[0].pieces.map(({ cell }) => cell)
        return pieces.flatMap((p) =>
          pieces.flatMap((q) => {
            const tied = p.x + p.y === q.x + q.y && (dir === 'right' ? p.x < q.x : p.y < q.y)
            const [back, front] = [p, q].map((c) => keys.indexOf(`${c.x}-${c.y}`))
            return tied && back > front ? [i] : []
          }),
        )
      }).flat()

      expect(wrong).toEqual([])
    },
  )

  it('줄 위 구덩이 칸도 갈고리가 나간 수 내내 그린다', () => {
    const heights = Array.from({ length: 13 }, (_, y) =>
      Array.from({ length: 13 }, (_, x) => (y === 6 && x === 8 ? -1 : 0)),
    )
    for (const t of [-1, 0, 0.5, 0.99]) {
      expect(orderAt(t, 'right', { boxes: [onLine('right', 5)] }, { heights }).keys).toContain(
        '8-6',
      )
    }
  })
})
