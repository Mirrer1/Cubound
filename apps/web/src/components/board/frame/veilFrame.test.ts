import { describe, expect, it } from 'vitest'

import { nightScene } from './nightFrame'
import { NIGHT_STAGE, nightAt as at } from './testStages'
import type { Stage } from '@/game/types'

describe('veilMap', () => {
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
      ...NIGHT_STAGE,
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
      ...NIGHT_STAGE,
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

  it('칸 사이 자리의 빛 지도는 판 끝으로 보지 않는다', () => {
    const row = [0, 0, 0, 0, 0]
    const stage: Stage = { ...NIGHT_STAGE, heights: [row, row, row], start: { x: 2, y: 1 } }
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
      const stage: Stage = {
        ...NIGHT_STAGE,
        heights: [row],
        start: { x: 1, y: 0 },
        goal: { x: 4, y: 0 },
      }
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

  it('빛보다 낮은 대각선 칸은 사이 두 칸이 비었으면 빛이 닿지 않는다', () => {
    const night = (heights: number[][]) => {
      const stage: Stage = { ...NIGHT_STAGE, heights, start: { x: 0, y: 0 }, goal: { x: 2, y: 1 } }
      return nightScene({
        prev: at(3, stage),
        game: at(4, stage),
        events: [],
        t: 1,
        cube: { x: 0, y: 0 },
      })!
    }

    expect(
      night([
        [1, -1, 0],
        [-1, 0, 0],
      ]).veilOf({ x: 1, y: 1 }, 0),
    ).toMatchObject({ top: [1], sides: [1] })
    expect(
      night([
        [1, 0, 0],
        [-1, 0, 0],
      ])
        .veilOf({ x: 1, y: 1 }, 0)
        .top.some((v) => v < 1),
    ).toBe(true)
  })

  const BURNT: Stage = {
    ...NIGHT_STAGE,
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
    const stage: Stage = { ...NIGHT_STAGE, heights: [row, row, row, row], goal: { x: 6, y: 0 } }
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

  it('제자리에서 든 불을 숯에 옮기는 수의 첫 장면은 앞 수 끝 빛 그대로다', () => {
    const row = [0, 0, 0, 0, 0]
    const stage: Stage = {
      ...NIGHT_STAGE,
      heights: [[1, 1, 1, 1, 1], row, row],
      fire: ['..#..', '.....', '.....'],
      goal: { x: 4, y: 2 },
    }
    const cube = { x: 1, y: 0 }
    const walked = { ...at(5, stage), player: cube, flame: 4 }
    const arrived = nightScene({
      prev: { ...at(4, stage), player: { x: 0, y: 0 }, flame: 4 },
      game: walked,
      events: [],
      t: 1,
      cube,
    })!
    const handed = nightScene({
      prev: walked,
      game: { ...at(6, stage), player: cube, flame: 0, burning: [{ x: 2, y: 0 }] },
      events: [],
      t: 0,
      cube,
    })!

    for (const p of [
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
    ]) {
      expect(handed.veilOf(p, 0)).toEqual(arrived.veilOf(p, 0))
    }
  })
})
