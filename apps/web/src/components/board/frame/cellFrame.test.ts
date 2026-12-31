import { describe, expect, it } from 'vitest'

import { BAR_HEIGHT, CUBE, barTop } from '../view'
import { boardCells, cubeFirst, drawOrderOf } from './cellFrame'
import { NO_CHAIN } from './curveFrame'
import { CONTACT } from './eyeTimeFrame'
import { sceneFrame } from './sceneFrame'
import { swampTime } from './swampFrame'
import {
  type BarLie,
  type ShoveWay,
  backWays,
  hookShot,
  onLine,
  throwAtBar,
  throwInto,
} from './testStages'
import { durationOf, hookShotOf, throwOf } from './timeFrame'
import type { VineLook } from './vineFrame'
import { TILE, toScreen } from '@/game/iso'
import type { Bar, Direction, GameEvent, GameState, Point, Stage } from '@/game/types'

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

describe('튕겨 나온 큐브와 밀린 물건의 앞뒤', () => {
  const HEADINGS: Direction[] = ['right', 'down', 'left', 'up']
  const WAYS: ShoveWay[] = ['back', 'right', 'left']
  const KINDS = ['boxes', 'skulls', 'kegs'] as const
  const CASES = HEADINGS.flatMap((heading) =>
    KINDS.flatMap((kind) => [
      ...WAYS.map((way) => [heading, way, kind, 1, 1, 0] as const),
      ...WAYS.map((way) => [heading, way, kind, 1, 0, 0] as const),
      ...backWays(heading).map((way) => [heading, way, kind, 1, 1, 1] as const),
    ]),
  )
  // 옆 칸 높이가 다른 수, 어둠에 걷는 해골과 큐브가 윗면에 올라서는 상자는 제외
  const LEDGES = HEADINGS.flatMap((heading) =>
    WAYS.map((way) => [heading, way, 'kegs', 0, 0, 0] as const),
  )

  interface Played {
    prev: GameState
    game: GameState
    events: GameEvent[]
  }

  // 튕겨 나가기 시작한 때부터 0.01초마다의 장면과 칸 그리는 차례
  const scenesOf = ({ prev, game, events }: Played) => {
    const total = durationOf(events)
    const { from } = throwOf(events)!
    const cells = boardCells(game.heights, prev.heights, new Map(), NO_VINES)
    return Array.from({ length: Math.ceil((total - from) / 0.01) }, (_, i) => {
      const s = from + i / 100
      const scene = sceneFrame({
        game,
        prevGame: prev,
        events,
        prevEvents: [],
        t: s / total,
        chain: NO_CHAIN,
        restarting: false,
        swampSeconds: swampTime(prev, game),
        trams: [],
        filled: [],
        lanes: new Map(),
      })
      const order = drawOrderOf(cells, scene, game.heights).map(({ key }) => key)
      return { s, scene, drawnAt: (p: Point) => order.indexOf(`${p.x}-${p.y}`) }
    })
  }

  const isInside = (polygon: string, x: number, y: number) => {
    const corners = polygon.split(' ').map((corner) => corner.split(',').map(Number))
    const sides = corners.map(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length]
      return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    })
    return Math.abs(sides.reduce((sum, side) => sum + side, 0)) === sides.length
  }

  interface Solid {
    x: number
    y: number
    half: number
    z: number // 바닥 높이 px
  }

  // 화면 점에서 보이는 한 층 높이 상자의 높이 px, 클수록 앞, 안 걸리면 null
  const seenAt = ({ x, y, half, z }: Solid, sx: number, sy: number) => {
    const [mid, side] = [TILE.height / 2, TILE.width / 2]
    const spans = [
      [x, sx / side],
      [y, -sx / side],
    ].map(([middle, gap]) => [-half, half].map((d) => (2 * (middle + d) - gap) * mid - sy))
    const low = Math.max(z, ...spans.map(([a]) => a))
    const high = Math.min(z + TILE.layer, ...spans.map(([, b]) => b))
    return low < high ? high : null
  }

  it.each([...CASES, ...LEDGES])(
    '%s 쪽 큐브가 %s 쪽으로 민 %s는 높이 %s에서 %s로 가고 %s칸 되짚어도 화면 점마다 앞에 있는 것이 보인다',
    (...given) => {
      const [heading, way, kind, land, level, back] = given
      const { end, ...played } = throwInto(heading, way, kind, level, back, land)
      const half =
        CONTACT[({ boxes: 'box', skulls: 'skull', kegs: 'keg' } as const)[kind]] - CUBE / 2
      let seen = 0

      expect(played.game[kind]).toMatchObject([end])
      for (const { s, scene, drawnAt } of scenesOf(played)) {
        const { cube, boxFrames, skullFrames, kegFrames } = scene
        const frame = { boxes: boxFrames, skulls: skullFrames, kegs: kegFrames }[kind][0]
        if (!frame) continue
        const at = 'grid' in frame ? { ...frame.grid, level: frame.level } : frame.dragged!
        const thing = { ...at, half, z: at.level * TILE.layer }
        const own = { ...cube, half: CUBE / 2, z: cube.level * TILE.layer + cube.lift }
        const drawn = [frame.cell, cube.cell].map(drawnAt)
        const isAfter = drawn[1] > drawn[0] || (drawn[0] === drawn[1] && !cube.under)
        const middle = toScreen(cube, 0)
        for (let sx = middle.x - 30; sx <= middle.x + 30; sx += 3) {
          for (let sy = middle.y - own.z - 46; sy <= middle.y - own.z + 16; sy += 3) {
            const [mine, its] = [seenAt(own, sx, sy), seenAt(thing, sx, sy)]
            if (mine === null || its === null || Math.abs(mine - its) < 1.5) continue

            seen += 1
            expect([s, sx, sy, isAfter]).toEqual([s, sx, sy, mine > its])
          }
        }
      }
      // 화면 앞쪽으로 뛰는 큐브는 먼저 비킨 물건과 거의 안 겹치는 그림
      if (heading === 'left' || heading === 'up') expect(seen).toBeGreaterThan(0)
    },
  )

  const LIES: BarLie[] = ['along', 'right', 'left']

  it.each(HEADINGS.flatMap((heading) => LIES.map((lie) => [heading, lie] as const)))(
    '%s 쪽 %s 막대에서 큐브와 겹쳐 보이는 곳은 늘 제 앞뒤에 그린다',
    (heading, lie) => {
      let seen = 0
      for (const { s, scene, drawnAt } of scenesOf(throwAtBar(heading, lie))) {
        const { cube, bar } = scene
        const middle = toScreen({ x: cube.x, y: cube.y }, cube.level)
        const [{ pieces, tips }] = bar.draws
        const along = { x: tips[1].x - tips[0].x, y: tips[1].y - tips[0].y }
        const [down, side] = [along.y / TILE.height, along.x / TILE.width]
        const length = Math.hypot(down + side, down - side)
        // 막대 윗면을 길이 쪽 k, 폭 쪽 w로 고르게 찍은 화면 점
        const marks = [-0.1, 0, 0.1].flatMap((w) =>
          Array.from({ length: 45 }, (_, i) => {
            const k = 0.06 + i * 0.02
            const [u, v] = [(-w * (down - side)) / length, (w * (down + side)) / length]
            return {
              x: tips[0].x + along.x * k + ((u - v) * TILE.width) / 2,
              y: tips[0].y + along.y * k + ((u + v) * TILE.height) / 2 - BAR_HEIGHT,
            }
          }),
        )
        for (const { x, y } of marks) {
          // 큐브 그림이 차지하는 육각형 밖
          const reach = (CUBE * TILE.height) / 2 - Math.abs(x - middle.x) / 2
          const base = middle.y - cube.lift
          if (reach <= 0 || y > base + reach || y < base - TILE.layer - reach) continue
          const drawn = pieces.filter(
            (piece) => isInside(barTop(piece), x, y) && (!piece.clip || isInside(piece.clip, x, y)),
          )
          const last = Math.max(...drawn.map((piece) => drawnAt(piece.cell)))
          const cubeAt = drawnAt(cube.cell)
          const isAbove = last > cubeAt || (last === cubeAt && cube.under === true)
          const [sum, gap] = [(y + BAR_HEIGHT + TILE.layer) / TILE.height, x / TILE.width]
          const [dx, dy] = [sum + gap - cube.x, sum - gap - cube.y]

          seen += 1
          expect([s, x, y, isAbove]).toEqual([s, x, y, Math.max(dx, dy) > CUBE / 2 - 0.02])
        }
      }
      // 화면 앞쪽으로 뛰며 미는 큐브는 막대와 거의 안 겹치는 그림
      if (heading === 'left' || heading === 'up') expect(seen).toBeGreaterThan(0)
    },
  )
})
