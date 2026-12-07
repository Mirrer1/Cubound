import { describe, expect, it } from 'vitest'

import {
  barVeils,
  bridgeLight,
  cubeCover,
  guideNightOf,
  movingBoxCover,
  nightCellOf,
  nightDisplay,
  nightScene,
  nightVeils,
  sinkingBoxCovers,
  stillBoxCover,
} from './nightFrame'
import { TILE } from '@/game/iso'
import { createState } from '@/game/rules'
import type { Stage } from '@/game/types'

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

describe('nightScene', () => {
  const ROW = [0, 0, 0, 0, 0, 0, 0]
  const WIDE: Stage = {
    ...NIGHT,
    heights: [ROW, ROW, ROW],
    start: { x: 1, y: 1 },
    goal: { x: 6, y: 0 },
  }
  const scene = (from: number, to: number, t: number) =>
    nightScene({ prev: at(from, WIDE), game: at(to, WIDE), events: [], t, cube: { x: 1, y: 1 } })

  it('밝은 수끼리는 막이 없다', () => {
    expect(scene(1, 2, 0.5)).toBeNull()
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
    const prev = at(3, WIDE)
    const game = { ...at(4, WIDE), player: { x: 2, y: 1 } }
    const scene = (x: number) => nightScene({ prev, game, events: [], t: 0.5, cube: { x, y: 1 } })!

    expect(scene(1.5).veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
    expect(scene(1.5).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(1.75).veilOf({ x: 1, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(2).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('낮은 칸으로 떨어지는 수는 큐브가 바닥에 닿을 때 도착 칸이 다 켜진다', () => {
    const STEP: Stage = { ...WIDE, heights: [ROW, [1, 1, 0, 0, 0, 0, 0], ROW] }
    const prev = at(3, STEP)
    const game = { ...at(4, STEP), player: { x: 2, y: 1 } }
    const scene = (level: number) =>
      nightScene({ prev, game, events: [], t: 0.5, cube: { x: 2, y: 1, level } })!

    expect(scene(1).veilOf({ x: 2, y: 1 }, 0).top[0]).toBeGreaterThan(0.2)
    expect(scene(0).veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
  })

  it('폭발에 옆 칸으로 밀리는 수는 터지는 칸에 선 동안 밀려갈 칸을 미리 켜지 않는다', () => {
    const prev = at(3, WIDE)
    const game = { ...at(4, WIDE), player: { x: 2, y: 0 } }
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

  it('재가 되는 숯 다리 불빛은 타기 전 다리 높이에서 이어 꺼진다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[2, 2, 2, 2, 2, 2, 2]],
      fire: ['.....=.'],
      goal: { x: 6, y: 0 },
    }
    const ember = { x: 5, y: 0 }
    const night = (t: number) =>
      nightScene({
        prev: { ...at(4, stage), burning: [ember] },
        game: { ...at(5, stage), ashes: [ember], heights: [[2, 2, 2, 2, 2, -1, 2]] },
        events: [],
        t,
        cube: { x: 0, y: 0 },
      })!
    const lit = (t: number) => night(t).veilOf(ember, 2).top[0]

    expect(lit(0)).toBeLessThan(0.5)
    expect(lit(0.5)).toBeGreaterThan(lit(0))
    expect(lit(1)).toBe(1)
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
})

describe('nightVeils 1수 전 막', () => {
  it('어둠이 내리는 수에는 칸 어둠과 같은 ease-out으로 걷힌다', () => {
    const veils = nightVeils(at(3), at(4), [
      { type: 'moved', from: { x: 0, y: 0 }, to: { x: 1, y: 0 } },
    ])

    expect(veils?.front.transition).toBe(`opacity ${veils?.seconds}s ease-out 0s`)
  })
})
