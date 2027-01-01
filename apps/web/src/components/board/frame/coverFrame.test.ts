import { describe, expect, it } from 'vitest'

import { AIM, veilMiddle } from '../view'
import {
  barVeils,
  bridgeLight,
  cubeCover,
  draggedCover,
  hookLit,
  ladderLit,
  litAt,
  litBetween,
  movingBoxCover,
  movingSkullCover,
  nightCellOf,
  sinkingBoxCovers,
  stillBoxCover,
} from './coverFrame'
import { playerFrame } from './cubeFrame'
import { hookScene } from './hookFrame'
import { nightScene } from './nightFrame'
import {
  EMBER_STAGE,
  HOOK_STAGE,
  NIGHT_STAGE,
  SKULL_STAGE,
  nightAt as at,
  hookShot,
  onLine,
} from './testStages'
import { TILE } from '@/game/iso'
import { move } from '@/game/rules'
import type { Direction, GameEvent, Point, Stage } from '@/game/types'

describe('nightCellOf', () => {
  it('큐브 칸은 칸 덮개 없이 옆면 빛을 따로 넘기고, 큐브 덮개는 큐브 그림이 따라간다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const cell = nightCellOf(night, game, { x: 0, y: 0 }, 0, [])
    const cover = cubeCover(night, {
      cube: { x: 0, y: 0, level: 0, lift: 0 },
      cubeCell: { x: 0, y: 0 },
      cubeFaces: [{ points: '0,0 10,5 0,10' }],
      cubeSink: 2,
    })

    expect(cell.veil).toBe('0.2')
    expect(Number(cell.sides)).toBeCloseTo(0.52)
    expect(cell.cover).toBe('')
    expect(cover.d).toBe('M0,2 10,7 0,12Z')
    expect(nightCellOf(night, game, { x: 0, y: 0 }, 0, [cover]).hole).toBe(cover.d)
  })

  it('재가 된 숯 벽 칸에는 덮개가 없다', () => {
    const stage: Stage = { ...NIGHT_STAGE, fire: ['.#.'] }
    const game = { ...at(4, stage), ashes: [{ x: 1, y: 0 }] }
    const night = nightScene({ prev: at(3, stage), game, events: [], t: 1, cube: { x: 0, y: 0 } })!

    expect(nightCellOf(night, game, { x: 1, y: 0 }, 0, []).cover).toBe('')
    expect(nightCellOf(night, at(4, stage), { x: 1, y: 0 }, 0, []).cover).not.toBe('')
  })
})

describe('cubeCover', () => {
  it.each<[string, Point]>([
    ['옆 칸으로', { x: 3, y: 1 }],
    ['온 칸으로', { x: 2, y: 0 }],
  ])('폭발에 %s 밀리는 큐브는 걷는 큐브만큼 내내 밝다', (_, keg) => {
    const darkest = (stage: Stage) => {
      const prev = at(4, stage)
      const { state: game, events } = move(prev, 'up')
      const list = Array.from({ length: 61 }, (_, i) => {
        const t = i / 60
        const cube = playerFrame(prev, game, events, t)
        const night = nightScene({ prev, game, events, t, cube })!
        const cubeCell = { x: Math.round(cube.x), y: Math.round(cube.y) }
        return cubeCover(night, { cube, cubeCell, cubeFaces: [], cubeSink: 0 }).opacity
      })
      return Math.max(...list)
    }

    expect(darkest({ ...EMBER_STAGE, entities: [{ type: 'keg', ...keg }] })).toBeCloseTo(
      darkest(EMBER_STAGE),
      1,
    )
  })
})

describe('movingBoxCover', () => {
  it('밀려 가는 상자는 도착 칸 덮개 대신 상자를 따라가는 덮개를 받고 지나는 칸 바닥 막에 구멍을 낸다', () => {
    const game = { ...at(4), boxes: [{ x: 1, y: 0 }] }
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const to = { x: 1, y: 0 }
    const moving = movingBoxCover(
      night,
      { x: 10, y: 20, to, cell: to },
      { x: 0.5, y: 0, level: 0 },
      [{ type: 'pushed', from: { x: 0, y: 0 }, to, result: 'slid' }],
    )
    const cell = nightCellOf(night, game, to, 0, [moving])

    expect(moving.opacity).toBeLessThan(1)
    expect(cell.cover).toBe('')
    expect(cell.hole).toBe(moving.d)
    expect(nightCellOf(night, game, to, 0, []).cover).not.toBe('')
    expect(nightCellOf(night, game, { x: 2, y: 0 }, 0, [moving]).hole).toBe('')
  })

  it('불이 옆 칸으로 옮겨 붙는 수에 밀리는 상자는 가는 동안 처음 빛과 끝 빛 사이 세기다', () => {
    const row = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    const stage: Stage = { ...NIGHT_STAGE, heights: [row, row, row], goal: { x: 8, y: 0 } }
    const from = { x: 4, y: 1 }
    const to = { x: 5, y: 1 }
    const prev = {
      ...at(5, stage),
      player: { x: 3, y: 1 },
      boxes: [from],
      burning: [{ x: 4, y: 2 }],
    }
    const game = { ...at(6, stage), player: from, boxes: [to], burning: [{ x: 5, y: 2 }] }
    const events: GameEvent[] = [{ type: 'pushed', from, to, result: 'slid' }]
    // 수 절반에 도착하는 상자
    const shade = (t: number) => {
      const x = 4 + Math.min(1, t * 2)
      const night = nightScene({ prev, game, events, t, cube: { x: x - 1, y: 1 } })!
      const frame = { x: 0, y: 0, to, cell: { x: Math.round(x), y: 1 } }
      return movingBoxCover(night, frame, { x, y: 1, level: 0 }, events).opacity
    }
    const [start, end] = [shade(0), shade(1)]
    const between = [0.125, 0.25, 0.375, 0.5, 0.75].map(shade)

    expect(Math.max(...between)).toBeLessThanOrEqual(Math.max(start, end) + 0.001)
    expect(Math.min(...between)).toBeGreaterThanOrEqual(Math.min(start, end) - 0.001)
  })
})

describe('movingSkullCover', () => {
  const from = { x: 4, y: 1 }
  const to = { x: 3, y: 1 }
  const frameAt = (gone: number, pushed: boolean) => ({
    x: 10,
    y: 20,
    from,
    to,
    cell: to,
    grid: { x: 4 - gone, y: 1 },
    fromLevel: 0,
    toLevel: 0,
    pushed,
  })

  it('걸어가는 해골은 출발 칸의 수 처음 빛에서 도착 칸의 수 끝 빛으로 가고 지나는 칸 바닥 막에 구멍을 낸다', () => {
    const cube = { x: 2, y: 1 }
    const prev = { ...at(3, SKULL_STAGE), player: cube, skulls: [from] }
    const game = { ...at(4, SKULL_STAGE), player: cube, skulls: [to] }
    const night = nightScene({ prev, game, events: [], t: 1, cube })!
    const start = veilMiddle(night.edgeVeilOf(0)(from, 0).top)
    const end = veilMiddle(night.edgeVeilOf(1)(to, 0).top)
    const half = movingSkullCover(night, frameAt(0.5, false))

    expect(end).toBeLessThan(start)
    expect(movingSkullCover(night, frameAt(0, false)).opacity).toBeCloseTo(start)
    expect(movingSkullCover(night, frameAt(1, false)).opacity).toBeCloseTo(end)
    expect(nightCellOf(night, game, to, 0, [half]).hole).toBe(half.d)
    expect(nightCellOf(night, game, { x: 2, y: 1 }, 0, [half]).hole).toBe('')
  })

  it('불이 꺼지는 수에 걸어가는 해골은 가는 동안 출발 칸 처음 빛과 도착 칸 끝 빛 사이 세기다', () => {
    const row = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    const stage: Stage = { ...SKULL_STAGE, heights: [row, row, row] }
    const cube = { x: 0, y: 1 }
    const prev = { ...at(5, stage), player: cube, skulls: [from], burning: [{ x: 2, y: 1 }] }
    const game = { ...at(6, stage), player: cube, skulls: [to], burning: [] }
    const events: GameEvent[] = [{ type: 'skullWalked', from, to, rise: 0 }]
    const shade = (t: number) =>
      movingSkullCover(nightScene({ prev, game, events, t, cube })!, frameAt(t, false)).opacity
    const [start, end] = [shade(0), shade(1)]
    const between = [0.25, 0.5, 0.75].map(shade)

    expect(Math.max(...between)).toBeLessThanOrEqual(Math.max(start, end) + 0.001)
    expect(Math.min(...between)).toBeGreaterThanOrEqual(Math.min(start, end) - 0.001)
  })

  it('갈고리를 기다려 늦게 걷는 해골은 출발 칸의 지금 빛에서 걷기 시작한다', () => {
    const cube = { x: 1, y: 1 }
    const prev = { ...at(5, SKULL_STAGE), player: { x: 5, y: 1 }, skulls: [from] }
    const game = { ...at(6, SKULL_STAGE), player: cube, skulls: [to] }
    const night = nightScene({ prev, game, events: [], t: 0.9, cube })!
    const now = veilMiddle(night.veilOf(from, 0).top)

    expect(now).toBeGreaterThan(veilMiddle(night.edgeVeilOf(0)(from, 0).top))
    expect(movingSkullCover(night, frameAt(0, false), true).opacity).toBeCloseTo(now)
    expect(movingSkullCover(night, frameAt(1, false), true).opacity).toBeCloseTo(
      veilMiddle(night.edgeVeilOf(1)(to, 0).top),
    )
  })

  it('밀리는 해골은 출발 칸의 수 처음 빛에서 도착 칸의 수 끝 빛으로 간다', () => {
    const prev = { ...at(4, SKULL_STAGE), player: { x: 5, y: 1 }, skulls: [from] }
    const game = { ...at(5, SKULL_STAGE), player: from, skulls: [to] }
    const night = nightScene({ prev, game, events: [], t: 0.5, cube: { x: 4.5, y: 1 } })!

    expect(movingSkullCover(night, frameAt(0, true)).opacity).toBeCloseTo(
      veilMiddle(night.settledVeilOf(0)(from, 0).top),
    )
    expect(movingSkullCover(night, frameAt(1, true)).opacity).toBeCloseTo(
      veilMiddle(night.settledVeilOf(1)(to, 0).top),
    )
  })
})

describe('litBetween', () => {
  it('두 칸 사이에서는 두 칸 빛을 거리만큼 섞는다', () => {
    const veilOf = (p: Point) => ({ top: [p.x === 2 ? 0.2 : 0.8] })

    expect(litBetween(veilOf, { x: 2, y: 0 }, 0)).toBe(0.2)
    expect(litBetween(veilOf, { x: 2.5, y: 0 }, 0)).toBeCloseTo(0.5)
    expect(litBetween(veilOf, { x: 3, y: 0 }, 0)).toBe(0.8)
  })
})

describe('litAt', () => {
  it('큐브에서 멀어지는 동안 칸 경계에서도 뛰지 않고 어두워진다', () => {
    const cube = { x: 2, y: 1 }
    const game = { ...at(5, SKULL_STAGE), player: cube }
    const night = nightScene({ prev: game, game, events: [], t: 1, cube })!
    const list = Array.from({ length: 129 }, (_, i) =>
      litAt(night.veilOf, { x: 2 + i / 64, y: 1 }, 0),
    )
    const steps = list.slice(1).map((v, i) => v - list[i])

    expect([list[0], list[128]]).toEqual([veilMiddle(night.veilOf(cube, 0).top), 1])
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...steps)).toBeLessThan(0.04)
  })
})

describe('hookLit', () => {
  it.each<[Direction, boolean]>([
    ['right', false],
    ['down', false],
    ['left', false],
    ['up', false],
    ['right', true],
    ['up', true],
  ])('%s 사슬은 조각끼리, 또 갈고리와 밝기가 이어진다 (여럿을 꿰뚫음 %s)', (direction, pierce) => {
    const boxes = (pierce ? [2, 4] : [4]).map((n) => onLine(direction, n))
    const { event, times, prev } = hookShot(direction, { boxes }, { rules: { pierce } })
    const game = { ...at(5, { ...HOOK_STAGE, id: NIGHT_STAGE.id }), player: event.at }
    const night = nightScene({ prev: game, game, events: [], t: 1, cube: event.at })!
    const { u, v } = AIM[direction]

    for (let i = 1; i < 40; i++) {
      const now = times.start + ((times.home - times.start) * i) / 40
      const scene = hookScene({
        shot: { event, times },
        now,
        stage: prev.stage,
        heights: prev.heights,
      })
      const parts = [...scene.layers.values()].flatMap(({ under, over }) => [...under, ...over])
      const ends = parts
        .flatMap((part) => {
          if (part.kind !== 'chain') return []
          const lit = hookLit(night.veilOf, scene, part)
          const dims = typeof lit === 'number' ? [lit] : lit.dims
          return [[part.from, dims[0]] as const, [part.to, dims[dims.length - 1]] as const]
        })
        .map(([p, dim]) => ({ d: p[0] * u + p[1] * v, dim }))
        .sort((a, b) => a.d - b.d)
      const hook = parts.find((part) => part.kind === 'hook')

      // 물건 속에 든 사슬은 안 그려 두 끝 자리가 떨어진 곳은 제외
      ends.slice(1).forEach((end, k) => {
        if (end.d - ends[k].d < 1e-6) expect(end.dim).toBeCloseTo(ends[k].dim, 5)
      })
      if (hook?.kind === 'hook' && ends.length > 0 && !pierce)
        expect(hookLit(night.veilOf, scene, hook)).toBeCloseTo(ends[ends.length - 1].dim, 5)
    }
  })

  it('빛이 안 닿는 사슬 조각은 값 하나다', () => {
    const cube = { x: 0, y: 0 }
    const night = nightScene({ prev: at(5), game: at(5), events: [], t: 1, cube })!
    const lit = (from: number) =>
      hookLit(
        night.veilOf,
        { at: cube, level: 0 },
        { kind: 'chain', from: [from, 0, 5], to: [from + 1, 0, 5], left: 0 },
      )

    expect(lit(2)).toBe(1)
    expect(lit(1)).toMatchObject({ from: [52, 21], to: [104, 47] })
  })
})

describe('ladderLit', () => {
  it('기댄 동안은 발 칸과 기댄 칸 중 밝은 쪽이고 눕는 만큼 지금 칸 빛으로 옮겨 간다', () => {
    const wall = 0.2
    const veilOf = (p: Point, h: number) => ({
      top: [p.y === 0 && h === 1 ? wall : 0.8],
      sides: [],
    })
    const dim = (fallen: number, direction: Direction = 'up') =>
      ladderLit(
        { veilOf },
        { kind: 'ladder', lit: { x: 3, y: 1 }, x: 0, y: 0, level: 0, direction, fallen },
      )

    expect([dim(0), dim(1)]).toEqual([0.2, 0.8])
    expect(dim(0.25)).toBeCloseTo(0.35)
    expect(dim(0, 'down')).toBe(0.8)
  })
})

describe('draggedCover', () => {
  it('갈고리에 끌려오는 것은 지금 걸친 두 칸의 빛을 간 만큼 섞은 세기다', () => {
    const cube = { x: 2, y: 1 }
    const game = { ...at(5, SKULL_STAGE), player: cube }
    const night = nightScene({ prev: game, game, events: [], t: 1, cube })!
    const [near, far] = [3, 4].map((x) => veilMiddle(night.veilOf({ x, y: 1 }, 0).top))
    const dim = (x: number) => draggedCover(night, { x: 3, y: 1 }, { x, y: 1, level: 0 }).opacity

    expect(near).toBeLessThan(far)
    expect(dim(4)).toBe(far)
    expect(dim(3.25)).toBeCloseTo(near + (far - near) / 4)
    expect(dim(3)).toBe(near)
  })

  it('낮은 칸으로 떨어지는 동안은 위아래 두 층 빛을 내려간 만큼 섞은 세기다', () => {
    const cube = { x: 2, y: 1 }
    const game = { ...at(5, SKULL_STAGE), player: cube }
    const night = nightScene({ prev: game, game, events: [], t: 1, cube })!
    const to = { x: 4, y: 1 }
    const [low, high] = [0, 1].map((h) => veilMiddle(night.veilOf(to, h).top))

    expect(draggedCover(night, to, { ...to, level: 0.25 }).opacity).toBeCloseTo(
      low + (high - low) / 4,
    )
  })
})

describe('stillBoxCover', () => {
  it('다리 위 상자는 다리 높이 위에 서고 그 칸 빛만큼 덮인다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const box = stillBoxCover(night, { x: 0, y: 100, p: { x: 2, y: 0 } }, 0)

    expect(box.top).toBe(100 - TILE.layer)
    expect(box.opacity).toBeGreaterThan(0.5)
  })
})

describe('sinkingBoxCovers', () => {
  it('다리에서 빠지는 상자 칸마다 덮개와 바닥 막 구멍을 낸다', () => {
    const game = at(8)
    const night = nightScene({
      prev: at(7),
      game,
      events: [{ type: 'shadowFilled', at: { x: 1, y: 0 } }],
      t: 0.5,
      cube: { x: 0, y: 0 },
    })!
    const covers = sinkingBoxCovers(night, game)

    expect(covers).toHaveLength(1)
    expect(nightCellOf(night, game, { x: 1, y: 0 }, 0, covers).hole).toBe(covers[0].d)
  })
})

describe('bridgeLight', () => {
  it('큐브 칸 다리는 많이, 먼 다리는 빛을 받지 않고, 밝을 때는 0이다', () => {
    const night = nightScene({ prev: at(3), game: at(4), events: [], t: 1, cube: { x: 0, y: 0 } })!

    expect(bridgeLight(night, { x: 0, y: 0 }, 0)).toBeGreaterThan(0.5)
    expect(bridgeLight(night, { x: 2, y: 0 }, 0)).toBeLessThan(0.1)
    expect(bridgeLight(null, { x: 0, y: 0 }, 0)).toBe(0)
  })
})

describe('barVeils', () => {
  it('막대 양 끝 자리 빛을 재서 큐브 쪽 끝이 더 밝고 칸 가운데보다 밝다', () => {
    const stage = { ...NIGHT_STAGE, heights: [[0, 0, 0, 0]], goal: { x: 3, y: 0 } }
    const night = nightScene({
      prev: at(3, stage),
      game: at(4, stage),
      events: [],
      t: 1,
      cube: { x: 0, y: 0 },
    })!
    const ends = [
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ]
    const [near, far] = barVeils(night, { from: ends, to: ends }, 0)
    const middle = night.settledVeilOf(1)({ x: 1, y: 0 }, 0).top

    expect(near).toBeLessThan(far)
    expect(near).toBeLessThan(middle[36])
  })

  it('떨어지는 막대는 내려간 몫만큼 처음 높이 빛에서 닿을 높이 빛으로', () => {
    const stage = { ...NIGHT_STAGE, heights: [[1, 1, 1, 0]], goal: { x: 3, y: 0 } }
    const night = nightScene({
      prev: at(3, stage),
      game: at(4, stage),
      events: [],
      t: 1,
      cube: { x: 0, y: 0 },
    })!
    const ends = { from: [{ x: 1, y: 0 }], to: [{ x: 1, y: 0 }] }
    const high = barVeils(night, ends, 1)
    const low = barVeils(night, ends, 0)

    expect(high).not.toEqual(low)
    expect(barVeils(night, ends, 0, { level: 1, p: 0 })).toEqual(high)
    expect(barVeils(night, ends, 0, { level: 1, p: 1 })).toEqual(low)
  })
})
