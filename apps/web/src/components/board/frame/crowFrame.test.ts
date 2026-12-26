import { describe, expect, it } from 'vitest'

import { pullLanes } from '../view'
import { crowFlight } from './crowFrame'
import { NO_CHAIN } from './curveFrame'
import { sceneFrame } from './sceneFrame'
import { swampTime } from './swampFrame'
import { HOOK_STAGE, blast, lastMove, nightAt, onLine, shootHook } from './testStages'
import { DARK_FROM, createState } from '@/game/rules'
import type { Bar, Direction, GameEvent, GameState, Point } from '@/game/types'

const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']

interface Turn {
  prev: GameState | null
  game: GameState
  events: GameEvent[]
}

// 한 수가 시작하는 순간 cells에 앉은 까마귀
const flight = ({ prev, game, events }: Turn, cells: Point[], t = 0) =>
  crowFlight(
    sceneFrame({
      game,
      prevGame: prev,
      events,
      prevEvents: [],
      t,
      chain: NO_CHAIN,
      restarting: false,
      swampSeconds: swampTime(prev, game),
      trams: [],
      filled: [],
      lanes: pullLanes(game.stage),
    }),
    game,
    events,
    cells,
  )

const still = (state: Partial<GameState> = {}): Turn => ({
  prev: null,
  game: { ...createState(HOOK_STAGE), ...state },
  events: [],
})

// 두 칸에 걸친 막대
const barOn = (a: Point, b: Point): Bar => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  dir: a.x === b.x ? 'down' : 'right',
  length: 2,
  level: 0,
  heat: null,
})

describe('crowFlight', () => {
  it('아무것도 안 오는 까마귀는 머물고 각자 보던 쪽이다', () => {
    expect(flight(still(), [{ x: 9, y: 3 }])).toEqual({ leave: false, side: 0 })
  })

  it('큐브가 두 칸 중 하나의 옆에 오면 큐브 반대쪽으로 떠난다', () => {
    const cells = [
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ]
    expect(flight(still({ player: { x: 1, y: 0 } }), cells)).toEqual({ leave: false, side: 0 })
    expect(flight(still({ player: { x: 2, y: 0 } }), cells)).toEqual({ leave: true, side: 1 })
    expect(flight(still({ player: { x: 5, y: 0 } }), cells)).toEqual({ leave: true, side: -1 })
  })

  it('어두워지면 떠난다', () => {
    const at = (moves: number) => ({
      prev: null,
      game: nightAt(moves, { ...HOOK_STAGE, id: '21-1' }),
      events: [],
    })
    expect(flight(at(DARK_FROM - 1), [{ x: 9, y: 3 }]).leave).toBe(false)
    expect(flight(at(DARK_FROM), [{ x: 9, y: 3 }]).leave).toBe(true)
  })

  it.each(DIRECTIONS)('%s 갈고리가 끄는 줄 위에서만 그 수가 시작할 때 떠난다', (direction) => {
    const turn = shootHook(direction, { boxes: [onLine(direction, 5)] })

    expect(flight(turn, [onLine(direction, 3)]).leave).toBe(true)
    expect(flight(turn, [onLine(direction, 3, 2)]).leave).toBe(false)
    expect(flight(turn, [onLine(direction, 3, 2), onLine(direction, 3, 1)]).leave).toBe(false)
  })

  it.each(DIRECTIONS)('%s 갈고리에 끌려오는 막대의 옆 끝이 쓸고 가도 떠난다', (direction) => {
    const bars = [barOn(onLine(direction, 5), onLine(direction, 5, 1))]
    const turn = shootHook(direction, { bars })

    expect(flight(turn, [onLine(direction, 3, 1)]).leave).toBe(true)
    expect(flight(turn, [onLine(direction, 3, -1)]).leave).toBe(false)
  })

  it('밀린 막대의 먼 끝이 오는 칸이면 큐브가 멀어도 떠난다', () => {
    const bars = [barOn({ x: 2, y: 2 }, { x: 3, y: 2 })]
    const start = { ...createState(HOOK_STAGE), player: { x: 1, y: 2 }, bars }
    const turn = lastMove(HOOK_STAGE, ['right'], start)

    expect(turn.game.player).toEqual({ x: 2, y: 2 })
    expect(flight(turn, [{ x: 4, y: 2 }])).toEqual({ leave: true, side: 0 })
    expect(flight(turn, [{ x: 5, y: 2 }]).leave).toBe(false)
  })

  it('화약통이 터지는 수에는 둘레 여덟 칸에서 떠나고 다 터진 뒤에는 머문다', () => {
    const turn = blast()

    expect(turn.events.some((e) => e.type === 'exploded')).toBe(true)
    expect(flight(turn, [{ x: 1, y: 2 }]).leave).toBe(true)
    expect(flight(turn, [{ x: 0, y: 2 }]).leave).toBe(false)
    expect(flight(turn, [{ x: 1, y: 2 }], 1).leave).toBe(false)
  })
})
