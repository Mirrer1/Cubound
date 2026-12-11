import { describe, expect, it } from 'vitest'

import {
  type NightHold,
  barVeils,
  bridgeLight,
  cubeCover,
  guideNightOf,
  movingBoxCover,
  nightCellOf,
  nightDisplay,
  nightHold,
  nightScene,
  nightVeils,
  sinkingBoxCovers,
  stillBoxCover,
} from './nightFrame'
import { durationOf } from './timeFrame'
import { TILE } from '@/game/iso'
import { createState } from '@/game/rules'
import type { GameEvent, Stage } from '@/game/types'

const NIGHT: Stage = {
  version: 1,
  id: '21-1',
  heights: [[0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [],
}

const at = (moves: number, stage = NIGHT) => ({ ...createState(stage), moves })

describe('nightDisplay', () => {
  it('밝을 때는 다음 어둠까지 남은 수, 어두울 때는 남은 어둠 수', () => {
    const shown = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => nightDisplay(at(m)))

    expect(shown.map((s) => s?.left)).toEqual([4, 3, 2, 1, 4, 3, 2, 1, 4])
    expect(shown.map((s) => s?.phase)).toEqual([
      'light',
      'light',
      'light',
      'pre',
      'dark',
      'dark',
      'dark',
      'dark',
      'light',
    ])
  })

  it('20월드까지는 없다', () => {
    expect(nightDisplay(at(3, { ...NIGHT, id: '20-1' }))).toBeNull()
    expect(nightDisplay(null)).toBeNull()
  })
})

describe('nightHold', () => {
  it('어둠 2수 전은 붙여 두고 1수 전은 빛 지도까지 그리고 밝은 수는 떼고 어둠 동안은 그대로다', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map((m) => nightHold(at(m)))).toEqual([
      'drop',
      'drop',
      'keep',
      'lit',
      null,
      null,
      null,
      null,
      'drop',
    ])
  })

  it('20월드까지는 없다', () => {
    expect(nightHold(at(2, { ...NIGHT, id: '20-1' }))).toBeNull()
  })
})

describe('nightScene', () => {
  const ROW = [0, 0, 0, 0, 0, 0, 0]
  const WIDE: Stage = {
    ...NIGHT,
    heights: [ROW, ROW, ROW],
    start: { x: 1, y: 1 },
    goal: { x: 6, y: 0 },
  }
  const scene = (from: number, to: number, t: number, hold?: NightHold) =>
    nightScene({
      prev: at(from, WIDE),
      game: at(to, WIDE),
      events: [],
      t,
      cube: { x: 1, y: 1 },
      hold,
    })

  it('밝은 수끼리는 막이 없다', () => {
    expect(scene(1, 2, 0.5)).toBeNull()
  })

  it('멈춘 판에서 붙여 둔 어둠 그림은 밝은 수에도 막과 다리 없이 남는다', () => {
    const held = scene(1, 2, 1, 'keep')

    expect(held?.field).toBe(0)
    expect(held?.bridge).toBe(0)
    expect(held?.veilOf({ x: 1, y: 1 }, 0)).toEqual({ top: [1], sides: [1] })
  })

  it('멈춘 판에서 뗀 어둠 그림은 어둠이 걷힌 장면에만 없다', () => {
    expect(scene(7, 8, 1, 'drop')).toBeNull()
    expect(scene(3, 4, 1, 'drop')).not.toBeNull()
  })

  it('어둠 1수 전에 멈춘 판은 막 세기 0인 채 빛 지도까지 그린다', () => {
    const rested = scene(2, 3, 1, 'lit')

    expect(rested?.field).toBe(0)
    expect(rested?.veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
    expect(scene(2, 3, 1, 'keep')?.veilOf({ x: 1, y: 1 }, 0).top).toEqual([1])
  })

  it('어둠 1수 전은 칸 막 없이 다리만 반 진하기다', () => {
    const half = scene(2, 3, 0.5)

    expect(half?.field).toBe(0)
    expect(scene(2, 3, 1)?.bridge).toBeCloseTo(0.5)
  })

  it('어둠에는 빛 칸만 옅고 나머지는 까맣다', () => {
    const dark = scene(3, 4, 1)

    expect(dark?.field).toBe(1)
    expect(dark?.veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
    expect(dark?.veilOf({ x: 5, y: 1 }, 0).top).toEqual([1])
    expect(dark?.bridge).toBe(1)
  })

  it('도착 칸은 큐브가 가는 내내 켜져 도착할 때 다 켜지고 떠나는 칸은 뒤 절반에 꺼진다', () => {
    const prev = at(4, WIDE)
    const game = { ...at(5, WIDE), player: { x: 2, y: 1 } }
    const scene = (x: number) => nightScene({ prev, game, events: [], t: 0.5, cube: { x, y: 1 } })!

    expect(scene(1.5).veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
    expect(scene(1.5).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(1.75).veilOf({ x: 1, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(2).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('어둠이 내리는 수는 첫 장면 뒤로 떠나는 칸 빛 없이 도착 칸이 큐브가 닿을 때 다 켜진다', () => {
    const prev = at(3, WIDE)
    const game = { ...at(4, WIDE), player: { x: 2, y: 1 } }
    const scene = (x: number, t: number) =>
      nightScene({ prev, game, events: [], t, cube: { x, y: 1 } })!
    const end = scene(2, 1)

    expect(scene(1, 0).veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
    expect(scene(1.5, 0.5).veilOf({ x: 1, y: 1 }, 0).top[0]).toBeGreaterThanOrEqual(
      end.veilOf({ x: 1, y: 1 }, 0).top[0],
    )
    expect(scene(1.5, 0.5).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(2, 0.5).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('어둠이 내리는 수에 새로 붙는 불빛은 큐브가 닿을 때 다 켜진다', () => {
    const prev = at(3, WIDE)
    const game = { ...at(4, WIDE), player: { x: 2, y: 1 }, burning: [{ x: 5, y: 1 }] }
    const scene = (x: number) =>
      nightScene({ prev, game, events: [], t: 0.5, cube: { x, y: 1 } })!.veilOf({ x: 5, y: 1 }, 0)
        .top[0]

    expect(scene(1.25)).toBeGreaterThan(scene(2))
    expect(scene(2)).toBe(0.2)
  })

  it('불씨를 켜는 수의 새 불빛은 덮인 숯으로 수가 길어져도 불꽃이 다 붙을 때 다 켜진다', () => {
    const events: GameEvent[] = [
      { type: 'moved', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } },
      { type: 'kindled', at: { x: 2, y: 1 } },
      { type: 'caught', from: { x: 2, y: 1 }, to: { x: 3, y: 1 } },
      { type: 'ashed', cells: [], smothered: [{ x: 2, y: 2 }] },
    ]
    // 불빛만 닿는 칸 윗면
    const veil = (t: number, x: number) =>
      nightScene({
        prev: at(4, WIDE),
        game: { ...at(5, WIDE), player: { x: 2, y: 1 }, burning: [{ x: 3, y: 1 }] },
        events,
        t,
        cube: { x, y: 1 },
      })!.veilOf({ x: 4, y: 1 }, 0).top

    expect(durationOf(events)).toBeGreaterThan(1.2)
    expect(veil(0.15, 1.8)).toEqual([1])
    expect(Math.min(...veil(0.3, 2))).toBeGreaterThan(Math.min(...veil(1, 2)))
    expect(veil(0.6, 2)).toEqual(veil(1, 2))
  })

  it('어둠이 내리는 수에 낮은 칸으로 떨어지면 큐브가 바닥에 닿을 때 도착 칸이 다 켜진다', () => {
    const STEP: Stage = { ...WIDE, heights: [ROW, [1, 1, 0, 0, 0, 0, 0], ROW] }
    const prev = at(3, STEP)
    const game = { ...at(4, STEP), player: { x: 2, y: 1 } }
    const scene = (level: number) =>
      nightScene({ prev, game, events: [], t: 0.5, cube: { x: 2, y: 1, level } })!

    expect(scene(1).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(0).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('낮은 칸으로 떨어지는 수는 큐브가 바닥에 닿을 때 도착 칸이 다 켜진다', () => {
    const STEP: Stage = { ...WIDE, heights: [ROW, [1, 1, 0, 0, 0, 0, 0], ROW] }
    const prev = at(4, STEP)
    const game = { ...at(5, STEP), player: { x: 2, y: 1 } }
    const scene = (level: number) =>
      nightScene({ prev, game, events: [], t: 0.5, cube: { x: 2, y: 1, level } })!

    expect(scene(1).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(0).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('폭발에 옆 칸으로 밀리는 수는 터지는 칸에 선 동안 밀려갈 칸을 미리 켜지 않는다', () => {
    const prev = at(4, WIDE)
    const game = { ...at(5, WIDE), player: { x: 2, y: 0 } }
    const events = [
      {
        type: 'blasted' as const,
        from: { x: 2, y: 1 },
        to: { x: 2, y: 0 },
        direction: 'up' as const,
      },
    ]
    const scene = (y: number) => nightScene({ prev, game, events, t: 0.5, cube: { x: 2, y } })!

    expect(scene(1).veilOf({ x: 2, y: 0 }, 0).top[0]).toBeGreaterThan(0.5)
    expect(scene(0).veilOf({ x: 2, y: 0 }, 0).top).toEqual([0.2])
  })

  it('빛보다 높은 칸은 윗면이 까맣고 빛 쪽 옆면만 빛을 받는다', () => {
    const dark = scene(3, 4, 1)
    const wall = dark?.veilOf({ x: 1, y: 0 }, 2)

    expect(wall?.top).toEqual([1])
    expect(Math.min(...(wall?.sides ?? []))).toBeLessThan(1)
  })

  it('불이 더 번지는 수의 칸 막 세기와 다리 진하기는 큐브가 닿을 때 다 바뀐다', () => {
    const events: GameEvent[] = [
      { type: 'moved', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } },
      { type: 'ashed', cells: [{ x: 4, y: 0 }] },
    ]
    const half = nightScene({
      prev: at(3, WIDE),
      game: { ...at(4, WIDE), player: { x: 2, y: 1 } },
      events,
      t: 0.5,
      cube: { x: 2, y: 1 },
    })

    expect(durationOf(events) / 2).toBeGreaterThan(durationOf([events[0]]))
    expect(half?.field).toBe(1)
    expect(half?.bridge).toBe(1)
  })

  it('밝아지는 수에 막과 다리가 걷힌다', () => {
    expect(scene(7, 8, 0)?.field).toBe(1)
    expect(scene(7, 8, 1)?.field).toBe(0)
    expect(scene(7, 8, 1)?.bridge).toBe(0)
  })

  it('20월드까지는 막이 없다', () => {
    const plain = { ...WIDE, id: '20-1' }
    expect(
      nightScene({
        prev: at(3, plain),
        game: at(4, plain),
        events: [],
        t: 1,
        cube: { x: 0, y: 0 },
      }),
    ).toBeNull()
  })
})

describe('nightCellOf', () => {
  it('큐브 칸은 칸 덮개 없이 옆면 빛을 따로 넘기고, 큐브 덮개는 큐브 그림이 따라간다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const cell = nightCellOf(night, game, { x: 0, y: 0 }, 0, [])
    const cover = cubeCover(night, at(3), game, {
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
})

describe('nightVeils', () => {
  it('1수 전 막이 그 수의 움직임 시간 동안 짙어진다', () => {
    const veils = nightVeils(at(2), at(3), [
      { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    ])

    expect(veils?.front.opacity).toBeCloseTo(0.22)
    expect(veils?.back.backgroundColor).toBe('var(--color-base-bg)')
    expect(veils?.front.transition).toBe(`opacity ${veils?.seconds}s ease-out 0s`)
    expect(veils?.seconds).toBeGreaterThan(0.2)
  })

  it('어둠에는 게임 화면 바탕이 까매진다', () => {
    const veils = nightVeils(at(3), at(4), [])

    expect(veils?.front.opacity).toBe(0)
    expect(veils?.back.backgroundColor).toBe('var(--color-night)')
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
    const stage: Stage = { ...NIGHT, heights: [row, row, row], goal: { x: 8, y: 0 } }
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

describe('nightCellOf', () => {
  it('재가 된 숯 벽 칸에는 덮개가 없다', () => {
    const stage: Stage = { ...NIGHT, fire: ['.#.'] }
    const game = { ...at(4, stage), ashes: [{ x: 1, y: 0 }] }
    const night = nightScene({ prev: at(3, stage), game, events: [], t: 1, cube: { x: 0, y: 0 } })!

    expect(nightCellOf(night, game, { x: 1, y: 0 }, 0, []).cover).toBe('')
    expect(nightCellOf(night, at(4, stage), { x: 1, y: 0 }, 0, []).cover).not.toBe('')
  })
})

describe('guideNightOf', () => {
  it('다리가 사라지는 가이드 단계에만 첫 어둠 박자를 보여 준다', () => {
    const shown = guideNightOf(at(0), 'shadowFade')

    expect(shown && nightDisplay(shown)?.phase).toBe('dark')
    expect(guideNightOf(at(0), 'shadow')).toBeNull()
    expect(guideNightOf(at(0), undefined)).toBeNull()
  })
})

describe('nightScene', () => {
  it('판 끝에 닿은 빛 칸은 윗면과 옆면이 끝까지 고르게 밝다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const { top, sides } = night.veilOf({ x: 0, y: 0 }, 0)

    expect(top).toEqual([0.2])
    expect(sides.map((v) => Math.round(v * 100) / 100)).toEqual([0.52])
  })

  it('빛을 등진 옆면은 어둡고 빛을 보는 옆면만 밝다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const { sides } = night.veilOf({ x: 1, y: 0 }, 0)
    const right = [0, 1, 2, 3, 4, 5, 6].map((k) => sides[k * 8 + 7])
    const left = [0, 1, 2, 3, 4, 5, 6].map((k) => sides[56 + k])

    expect(right).toEqual(Array(7).fill(1))
    expect(Math.min(...left)).toBeLessThan(1)
  })

  it('빛보다 한 층 낮은 칸 윗면은 같은 층 칸보다 어둡다', () => {
    const game = at(4)
    const night = nightScene({ prev: at(3), game, events: [], t: 1, cube: { x: 0, y: 0 } })!
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

    expect(mean(night.veilOf({ x: 1, y: 0 }, -1).top)).toBeGreaterThan(
      mean(night.veilOf({ x: 1, y: 0 }, 0).top),
    )
  })

  it('상자 위 큐브는 상자 칸과 둘레 칸을 바닥에 선 큐브만큼 밝힌다', () => {
    const stage = {
      ...NIGHT,
      heights: [
        [1, 1, 1],
        [0, 0, 0],
      ],
      goal: { x: 2, y: 1 },
    }
    const veils = (boxed: boolean) => {
      const boxes = boxed ? [{ x: 0, y: 0 }] : []
      const night = nightScene({
        prev: { ...at(5, stage), boxes },
        game: { ...at(6, stage), boxes },
        events: [],
        t: 1,
        cube: { x: 0, y: 0 },
      })!
      return [
        night.veilOf({ x: 0, y: 0 }, 1),
        night.veilOf({ x: 1, y: 0 }, 1),
        night.veilOf({ x: 0, y: 1 }, 0),
      ]
    }

    expect(veils(true)).toEqual(veils(false))
  })

  it('상자를 얹은 화로 불빛은 상자 없는 화로만큼 둘레 칸을 밝힌다', () => {
    const stage = {
      ...NIGHT,
      heights: [
        [1, 1, 1, 1, 1],
        [0, 0, 0, 0, 0],
      ],
      start: { x: 4, y: 0 },
      goal: { x: 4, y: 1 },
      fire: ['@....', '.....'],
    }
    const veils = (boxed: boolean) => {
      const boxes = boxed ? [{ x: 0, y: 0 }] : []
      const night = nightScene({
        prev: { ...at(5, stage), boxes },
        game: { ...at(6, stage), boxes },
        events: [],
        t: 1,
        cube: { x: 4, y: 0 },
      })!
      return [night.veilOf({ x: 1, y: 0 }, 1), night.veilOf({ x: 0, y: 1 }, 0)]
    }

    expect(veils(true)).toEqual(veils(false))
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

describe('nightVeils', () => {
  it('되돌림이 있는 수는 이동 뒤에 바탕 어둠이 걷힌다', () => {
    const veils = nightVeils(at(7), at(8), [
      { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
      { type: 'returned', from: { x: 1, y: 0 }, to: { x: 0, y: 0 } },
    ])

    expect(veils?.back.transition).toMatch(/0\.42s ease-out 0\.\d+s$/)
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

describe('nightScene', () => {
  it('칸 사이 자리의 빛 지도는 판 끝으로 보지 않는다', () => {
    const row = [0, 0, 0, 0, 0]
    const stage: Stage = { ...NIGHT, heights: [row, row, row], start: { x: 2, y: 1 } }
    const night = nightScene({
      prev: at(3, stage),
      game: at(4, stage),
      events: [],
      t: 1,
      cube: { x: 2, y: 1 },
    })!

    expect(night.veilOf({ x: 2.5, y: 1 }, 0).top.every((v) => v < 0.9)).toBe(true)
  })

  it('빛보다 높은 벽 너머 칸에는 빛이 닿지 않는다', () => {
    const night = (row: number[]) => {
      const stage: Stage = { ...NIGHT, heights: [row], start: { x: 1, y: 0 }, goal: { x: 4, y: 0 } }
      const game = { ...at(4, stage), flame: 4 }
      return nightScene({
        prev: { ...at(3, stage), flame: 4 },
        game,
        events: [],
        t: 1,
        cube: { x: 1, y: 0 },
      })!
    }

    expect(night([2, 2, 3, 2, 2]).veilOf({ x: 3, y: 0 }, 2)).toMatchObject({ top: [1], sides: [1] })
    expect(
      night([2, 2, 2, 2, 2])
        .veilOf({ x: 3, y: 0 }, 2)
        .top.some((v) => v < 1),
    ).toBe(true)
  })

  const BURNT: Stage = {
    ...NIGHT,
    heights: [[2, 2, 2, 2, 2, 2, 2]],
    fire: ['.....=.'],
    goal: { x: 6, y: 0 },
  }
  const ember = { x: 5, y: 0 }
  // from 수에서 다음 수로 가며 숯 다리 불이 재가 되는 장면의 불 칸 윗면 어둠 값
  const emberVeil = (from: number, t: number) =>
    nightScene({
      prev: { ...at(from, BURNT), burning: [ember] },
      game: { ...at(from + 1, BURNT), ashes: [ember], heights: [[2, 2, 2, 2, 2, -1, 2]] },
      events: [],
      t,
      cube: { x: 0, y: 0 },
    })!.veilOf(ember, 2).top[0]

  it('재가 되는 숯 다리 불빛은 타기 전 다리 높이에서 이어 꺼진다', () => {
    expect(emberVeil(4, 0)).toBeLessThan(0.5)
    expect(emberVeil(4, 0.5)).toBeGreaterThan(emberVeil(4, 0))
    expect(emberVeil(4, 1)).toBe(1)
  })

  it('어둠이 내리는 수에 재가 되는 숯 다리 불빛은 첫 장면 뒤로 꺼져 있다', () => {
    expect(emberVeil(3, 0.1)).toBe(1)
  })

  it('어둠이 걷히는 수는 켜지는 불빛과 꺼지는 불빛 모두 수 처음 세기 그대로다', () => {
    const caught = (t: number) =>
      nightScene({
        prev: at(7, BURNT),
        game: { ...at(8, BURNT), burning: [ember] },
        events: [],
        t,
        cube: { x: 0, y: 0 },
      })!.veilOf(ember, 2).top[0]

    expect(emberVeil(7, 0.5)).toBe(emberVeil(7, 0))
    expect(caught(0.5)).toBe(caught(0))
  })

  it('불이 옮겨 붙는 수에 큐브 빛과 불빛이 겹친 칸은 수 처음과 끝 빛 사이에서만 바뀐다', () => {
    const row = [0, 0, 0, 0, 0, 0, 0]
    const stage: Stage = { ...NIGHT, heights: [row, row, row, row], goal: { x: 6, y: 0 } }
    const prev = { ...at(4, stage), player: { x: 3, y: 0 }, burning: [{ x: 3, y: 1 }] }
    const game = {
      ...at(5, stage),
      player: { x: 2, y: 0 },
      burning: [{ x: 3, y: 2 }],
      ashes: [{ x: 3, y: 1 }],
    }
    const top = (t: number) => {
      const values = nightScene({ prev, game, events: [], t, cube: { x: 3 - t, y: 0 } })!.veilOf(
        { x: 2, y: 0 },
        0,
      ).top
      return values.length === 1 ? Array<number>(64).fill(values[0]) : values
    }
    const [start, end] = [top(0), top(1)]
    const outside = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].flatMap((t) =>
      top(t).filter(
        (v, k) => v > Math.max(start[k], end[k]) + 0.001 || v < Math.min(start[k], end[k]) - 0.001,
      ),
    )

    expect(outside).toEqual([])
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
    const stage = { ...NIGHT, heights: [[0, 0, 0, 0]], goal: { x: 3, y: 0 } }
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
    const stage = { ...NIGHT, heights: [[1, 1, 1, 0]], goal: { x: 3, y: 0 } }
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

describe('nightVeils 어둠 세기', () => {
  it('어둠이 내리는 수는 바탕과 같은 시간에 ease-out으로 0에서 1', () => {
    const veils = nightVeils(at(3), at(4), [
      { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    ])

    expect(veils?.field).toEqual({
      from: 0,
      to: 1,
      seconds: veils?.seconds,
      delay: 0,
      ease: 'ease-out',
    })
    expect(veils?.back['--night-ease']).toBe('ease-out')
    expect(veils?.back.transition).toBe(
      `background-color ${veils?.seconds}s ease-out 0s, border-color ${veils?.seconds}s ease-out 0s`,
    )
  })

  it('걷히는 수는 ease-out으로 1에서 0, 앞 상태가 없으면 그대로', () => {
    expect(nightVeils(at(7), at(8), [])?.field).toMatchObject({ from: 1, to: 0, ease: 'ease-out' })
    expect(nightVeils(null, at(4), [])?.field).toMatchObject({ from: 1, to: 1 })
  })

  it('큐브가 움직이는 수는 불이 더 번져도 큐브가 닿을 때, 제자리인 수는 그 수 연출이 끝날 때 다 바뀐다', () => {
    const walk: GameEvent = { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }
    const ashed: GameEvent = { type: 'ashed', cells: [{ x: 2, y: 0 }] }
    const torched: GameEvent[] = [{ type: 'torched', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } }]

    expect(durationOf([walk, ashed])).toBeGreaterThan(durationOf([walk]))
    expect(nightVeils(at(3), at(4), [walk, ashed])?.seconds).toBe(durationOf([walk]))
    expect(nightVeils(at(3), at(4), torched)?.seconds).toBe(durationOf(torched))
  })
})

describe('nightVeils 1수 전 막', () => {
  it('어둠이 내리는 수에는 칸 어둠과 같은 ease-out으로 걷힌다', () => {
    const veils = nightVeils(at(3), at(4), [
      { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    ])

    expect(veils?.front.transition).toBe(`opacity ${veils?.seconds}s ease-out 0s`)
  })
})
