import { describe, expect, it } from 'vitest'

import { veilMiddle } from '../view'
import { playerFrame } from './cubeFrame'
import { lerp } from './curveFrame'
import { GAZE } from './eyeTimeFrame'
import {
  type NightHold,
  guideNightOf,
  isSlowDawn,
  nightDisplay,
  nightHold,
  nightScene,
  nightShift,
  nightVeils,
} from './nightFrame'
import { SKULL, skullTouch } from './skullFrame'
import {
  EMBER_STAGE,
  EYE_STAGE,
  NIGHT_STAGE,
  nightAt as at,
  enterSight,
  hookShot,
  lastMove,
  leaveSight,
} from './testStages'
import { NO_SWAMP, durationOf, hookShotOf, moveSeconds, throwOf } from './timeFrame'
import { move } from '@/game/rules'
import type { GameEvent, Point, Stage } from '@/game/types'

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
    expect(nightDisplay(at(3, { ...NIGHT_STAGE, id: '20-1' }))).toBeNull()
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

  it('판을 어둡게 할 단계가 든 가이드를 여는 동안은 밝은 수에도 빛 지도까지 그린다', () => {
    const guided = (id: string): Stage => ({ ...NIGHT_STAGE, guides: [{ id, target: 'night' }] })
    const holds = (id: string) => [0, 2, 3, 4].map((m) => nightHold(at(m, guided(id)), true))

    expect(holds('eyeShut')).toEqual(['lit', 'lit', 'lit', null])
    expect(holds('night')).toEqual(['drop', 'keep', 'lit', null])
    expect(nightHold(at(0, guided('eyeShut')))).toBe('drop')
  })

  it('20월드까지는 없다', () => {
    expect(nightHold(at(2, { ...NIGHT_STAGE, id: '20-1' }))).toBeNull()
  })
})

describe('nightScene', () => {
  const ROW = [0, 0, 0, 0, 0, 0, 0]
  const WIDE: Stage = {
    ...NIGHT_STAGE,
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

  it('가이드가 열린 밝은 판도 막과 다리 없이 빛 지도까지 그려 둔다', () => {
    const rested = scene(0, 0, 1, 'lit')

    expect([rested?.field, rested?.bridge]).toEqual([0, 0])
    expect(rested?.veilOf({ x: 1, y: 1 }, 0).top).toEqual([0.2])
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

  describe.each([
    ['어두운 수', 4],
    ['어둠이 내리는 수', 3],
  ])('%s의 빛', (_, moves) => {
    const prev = at(moves, WIDE)
    const game = { ...at(moves + 1, WIDE), player: { x: 2, y: 1 } }
    const fill = (v: number[]) => (v.length === 1 ? Array<number>(64).fill(v[0]) : v)
    const light = (gone: number, t: number, p: Point) => {
      const cube = { x: 1 + gone, y: 1 }
      const { top, sides } = nightScene({ prev, game, events: [], t, cube })!.veilOf(p, 0)
      return { top: fill(top), sides: fill(sides) }
    }
    const cells = [0, 1, 2, 3].flatMap((x) => [0, 1, 2].map((y) => ({ x, y })))
    const unlit = (p: Point) =>
      [light(0, 0, p), light(1, 1, p)].some((v) => v.top.every((d) => d === 1))

    it('바닥과 내내 빛이 닿는 칸의 벽은 수 처음 빛에서 수 끝 빛으로 큐브가 간 몫만큼 고르게 넘어가 큐브가 닿을 때 끝난다', () => {
      const gaps = [0.25, 0.5, 0.75, 1].flatMap((gone) =>
        cells.flatMap((p) => {
          const [start, now, end] = [light(0, 0, p), light(gone, gone / 2, p), light(1, 1, p)]
          const faces = unlit(p) ? (['top'] as const) : (['top', 'sides'] as const)
          return faces.flatMap((face) =>
            now[face].map((v, k) => Math.abs(v - lerp(start[face][k], end[face][k], gone))),
          )
        }),
      )

      expect(Math.max(...gaps)).toBeLessThan(0.06)
    })

    it.each([
      ['새로 밝아지는', 3, [0.125, 0.25, 0.375]],
      ['다 어두워지는', 0, [0.875, 0.75, 0.625]],
    ])('%s 칸의 벽은 윗면 앞 변과 같은 밝기라 까만 면으로 남지 않는다', (_name, x, shares) => {
      const p = { x, y: 0 }
      const rest = light(x === 3 ? 1 : 0, x === 3 ? 1 : 0, p).sides
      const lit = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => 56 + k).filter((k) => rest[k] < 1)
      const ratios = shares.flatMap((gone) => {
        const { top, sides } = light(gone, gone, p)
        return lit.map((k) => (1 - sides[k]) / (1 - top[k]))
      })

      expect(unlit(p) && lit.length > 0).toBe(true)
      expect(Math.min(...ratios)).toBeGreaterThan(0.85)
      expect(Math.max(...ratios)).toBeLessThan(1.02)
      expect(rest.filter((v) => v >= 0.95 && v < 1)).toEqual([])
    })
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

  it.each<[string, number, Point]>([
    ['어두운 수에 옆 칸으로', 4, { x: 3, y: 1 }],
    ['어두운 수에 온 칸으로', 4, { x: 2, y: 0 }],
    ['어둠이 내리는 수에 옆 칸으로', 3, { x: 3, y: 1 }],
  ])('%s 폭발에 밀리는 큐브의 칸은 어둠에 걷는 수만큼 내내 밝다', (_, moves, keg) => {
    const darkest = (stage: Stage, from: number) => {
      const prev = at(from, stage)
      const { state: game, events } = move(prev, 'up')
      // 어둠이 내리는 수는 불씨에 닿은 뒤부터
      const since = from === 3 ? moveSeconds(events, NO_SWAMP) / durationOf(events) : 0
      const list = Array.from({ length: 61 }, (_, i) => {
        const t = since + ((1 - since) * i) / 60
        const cube = playerFrame(prev, game, events, t)
        const cell = { x: Math.round(cube.x), y: Math.round(cube.y) }
        return veilMiddle(nightScene({ prev, game, events, t, cube })!.veilOf(cell, 1).top)
      })
      return Math.max(...list)
    }

    expect(darkest({ ...EMBER_STAGE, entities: [{ type: 'keg', ...keg }] }, moves)).toBeCloseTo(
      darkest(EMBER_STAGE, 4),
      1,
    )
  })

  it('다리에서 되돌아가는 수의 빛은 큐브를 따라 다리 칸까지 간 뒤에 오르기 전 칸으로 옮겨 간다', () => {
    const stage: Stage = {
      ...NIGHT_STAGE,
      heights: [[0, 0, -1, -1, -1, 0]],
      shadow: ['..000.'],
      goal: { x: 5, y: 0 },
    }
    const prev = { ...at(7, stage), player: { x: 3, y: 0 }, entry: { x: 1, y: 0 } }
    const { state: game, events } = move(prev, 'right')
    const walked = moveSeconds(events, NO_SWAMP) / durationOf(events)
    const dimAt = (t: number, x: number) => {
      const cube = playerFrame(prev, game, events, t)
      const night = nightScene({ prev, game, events, t, cube })!
      return veilMiddle(night.veilOf({ x, y: 0 }, 0).top)
    }
    const under = dimAt(0, 3)

    expect(game.player).toEqual({ x: 1, y: 0 })
    expect([dimAt(walked, 4), dimAt(walked, 1)]).toEqual([under, 1])
    expect(dimAt(0.999, 1)).toBe(under)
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

describe('guideNightOf', () => {
  const BEATS = [0, 1, 2, 3, 4, 5, 6, 7]
  const phaseOf = (beat: number, guideId: string | undefined) => {
    const shown = guideNightOf(at(beat), guideId)
    return shown && nightDisplay(shown)?.phase
  }

  it('어둠 1수 전에 가이드를 열면 밝은 판을 보여 주고 밝을 때와 어두울 때는 그대로 둔다', () => {
    expect(BEATS.map((beat) => phaseOf(beat, 'nightLight'))).toEqual([
      null,
      null,
      null,
      'light',
      null,
      null,
      null,
      null,
    ])
  })

  it.each(['shadowFade', 'eyeShut'])(
    '%s 단계는 밝을 때 열면 첫 어둠 박자를 보여 주고 어두울 때는 그대로 둔다',
    (guideId) => {
      expect(BEATS.map((beat) => phaseOf(beat, guideId))).toEqual([
        'dark',
        'dark',
        'dark',
        'dark',
        null,
        null,
        null,
        null,
      ])
    },
  )

  it('어둠 1수 전에 보여 주는 밝은 판은 지난 밝은 첫 수라 도는 눈이 제 쪽을 본다', () => {
    expect(guideNightOf(at(11), 'eyeTurn')?.moves).toBe(8)
  })

  it('가이드를 닫으면 지금 박자 그대로', () => {
    expect(BEATS.map((beat) => phaseOf(beat, undefined))).toEqual(BEATS.map(() => null))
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

  it('어둠이 내리며 해골이 붙잡는 수는 제자리인 수라도 해골이 고개를 돌리기 전에 다 바뀐다', () => {
    const grabbed: GameEvent = { type: 'grabbed', at: [{ x: 1, y: 0 }], nightfall: true }
    const walk: GameEvent = { type: 'moved', from: { x: 1, y: 1 }, to: { x: 0, y: 0 } }
    const placed: GameEvent = { type: 'placed', ladder: { x: 0, y: 0, direction: 'up' } }

    expect(nightVeils(at(3), at(4), [walk, grabbed])?.seconds).toBe(durationOf([walk]))
    expect(nightVeils(at(3), at(4), [placed, grabbed])?.seconds).toBe(SKULL.walk)
  })
})

describe('밝아지는 수에 큐브가 연 문으로 드는 해골', () => {
  const ROW = [0, 0, 0, 0, 0, 0, 0]
  const stage: Stage = { ...NIGHT_STAGE, heights: [ROW, ROW, ROW], goal: { x: 6, y: 0 } }
  const walk: GameEvent = { type: 'moved', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }
  const to = { x: 5, y: 1 }
  const events: GameEvent[] = [
    walk,
    { type: 'skullWalked', from: { x: 5, y: 0 }, to, rise: 0, opened: true, dawn: true },
  ]
  const entered = skullTouch(events, to, durationOf([walk])).arrive!

  it('해골이 다 들고 멈춘 뒤 평소와 같은 빠르기로 어둠이 걷히고 수가 끝난다', () => {
    const { seconds } = nightVeils(at(7), at(8), [walk])!
    const veils = nightVeils(at(7), at(8), events)

    expect(entered).toBeGreaterThan(seconds)
    expect(veils?.field).toMatchObject({ from: 1, to: 0, seconds, delay: entered + SKULL.pause })
    expect(durationOf(events)).toBeCloseTo(entered + SKULL.pause + seconds, 5)
  })

  it('해골이 멈출 때까지 어둠이 이어지고 떠난 칸 빛은 꺼진다', () => {
    const scene = (t: number) =>
      nightScene({
        prev: { ...at(7, stage), player: { x: 1, y: 1 } },
        game: { ...at(8, stage), player: { x: 2, y: 1 } },
        events,
        t,
        cube: { x: 2, y: 1 },
      })
    const waiting = scene((entered + SKULL.pause) / durationOf(events))

    expect(waiting?.field).toBe(1)
    expect(waiting?.veilOf({ x: 2, y: 1 }, 0).top).toEqual([0.2])
    expect(waiting?.veilOf({ x: 0, y: 1 }, 0).top).toEqual([1])
    expect(scene(1)?.field).toBe(0)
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

describe('갈고리가 나간 어둠 마지막 수', () => {
  const dawn = (moves: number) =>
    hookShot('right', { moves, skulls: [{ x: 2, y: 2 }] }, { id: '23-1' })

  it('갈고리가 돌아온 뒤 걷는 해골과 함께 어둠이 걷힌다', () => {
    const { prev, game, events } = dawn(7)
    const veils = nightVeils(prev, game, events)!
    const { times } = hookShotOf(events)!

    expect(events.some((e) => e.type === 'skullWalked')).toBe(true)
    expect(veils.field).toMatchObject({ from: 1, to: 0, delay: times.end })
    expect(veils.field.delay + veils.field.seconds).toBeCloseTo(durationOf(events))
    expect(isSlowDawn(game, events)).toBe(true)
  })

  it('어둠이 이어지는 수와 걷는 해골이 없는 수는 늦추지 않는다', () => {
    const dark = dawn(5)
    const alone = hookShot('right', { moves: 7 }, { id: '23-1' })

    expect(isSlowDawn(dark.game, dark.events)).toBe(false)
    expect(isSlowDawn(alone.game, alone.events)).toBe(false)
    expect(nightVeils(alone.prev, alone.game, alone.events)?.field).toMatchObject({ delay: 0 })
  })
})

describe('눈에 들킨 수의 어둠', () => {
  const p = (x: number, y: number) => ({ x, y })

  it('밝아지는 수는 튕겨 나가기 전에 다 밝아지고 어두워지는 수는 튕겨 나가는 동안 어두워진다', () => {
    const dawn = leaveSight().events
    const dusk = enterSight('up', {}, { moves: 3 }).events
    const light = nightShift(dawn, NO_SWAMP, 'light')
    const dark = nightShift(dusk, NO_SWAMP, 'dark')

    expect(light.delay + light.seconds).toBeLessThan(throwOf(dawn)!.from)
    expect(dark.delay).toBeCloseTo(throwOf(dusk)!.from)
    expect(dark.delay + dark.seconds).toBeCloseTo(durationOf(dusk))
  })

  it('도는 눈의 밝아지는 수는 눈이 다 돌 때까지 밝아진다', () => {
    const dawn = (stage: Stage) => {
      const { events } = lastMove(stage, ['right'], at(7, stage))
      return nightShift(events, NO_SWAMP, 'light')
    }

    expect(dawn(EYE_STAGE)).toMatchObject({ delay: 0, seconds: expect.closeTo(0.24) })
    expect(dawn({ ...EYE_STAGE, rules: { turn: true } })).toMatchObject({
      delay: 0,
      seconds: GAZE.turn,
    })
  })

  it('어두워지는 수에 튕겨 나온 큐브의 칸은 걷는 수만큼 밝다', () => {
    const veils = ({ prev, game, events }: ReturnType<typeof enterSight>) =>
      Array.from({ length: 41 }, (_, i) => {
        const cube = playerFrame(prev, game, events, i / 40)
        const scene = nightScene({ prev, game, events, t: i / 40, cube })!
        const cell = p(Math.round(cube.x), Math.round(cube.y))
        return veilMiddle(scene.veilOf(cell, 1).top) * scene.field
      })
    const [thrown, walked] = [
      enterSight('up', {}, { moves: 3 }),
      lastMove(EYE_STAGE, ['right'], at(3, EYE_STAGE)),
    ].map(veils)

    expect(Math.max(...thrown)).toBeLessThan(Math.max(...walked) + 0.05)
    expect(thrown.at(-1)).toBeCloseTo(walked.at(-1)!)
  })
})
