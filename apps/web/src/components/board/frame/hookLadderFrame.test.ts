import { describe, expect, it } from 'vitest'

import { AIM } from '../view'
import { ladderPieces, ladderSeats, ladderStrips } from './hookLadderFrame'
import { LIFT, dragsAt } from './hookTimeFrame'
import { carved, hookShot, onLine } from './testStages'
import { TILE, toScreen } from '@/game/iso'
import type { Direction, LeaningLadder } from '@/game/types'

const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']

describe('ladderStrips', () => {
  const P = { x: 2, y: 5 }

  // 기대는 쪽과 옆으로 잰 칸 범위
  const reachOf = (direction: Direction, fallen: number) => {
    const { u, v } = AIM[direction]
    const spots = ladderStrips(P, direction, fallen)
      .flat()
      .map(({ x, y }) => [x - P.x, y - P.y])
    const range = (list: number[]) => [Math.min(...list), Math.max(...list)]
    return [
      range(spots.map(([x, y]) => x * u + y * v)),
      range(spots.map(([x, y]) => y * u - x * v)),
    ].map((pair) => pair.map((n) => Math.round(n * 1000) / 1000))
  }

  it.each(DIRECTIONS)('%s 옆대 둘과 가로대 넷이 사다리 끝까지의 범위를 채운다', (direction) => {
    expect(ladderStrips(P, direction, 1)).toHaveLength(6)
    expect(reachOf(direction, 1)).toEqual([
      [-0.48, 0.48],
      [-0.335, 0.335],
    ])
  })

  it.each(DIRECTIONS)('%s 벽에 기대면 발에서 벽까지만 덮는다', (direction) => {
    expect(reachOf(direction, 0)).toEqual([
      [0.261, 0.5],
      [-0.218, 0.218],
    ])
  })
})

describe('ladderSeats', () => {
  it('멈춘 그림으로 바뀌기 전까지 사다리가 앉을 앞 칸을 알려 준다', () => {
    const shot = hookShot('left', { ladders: [onLine('left', 3)] })
    const seats = (now: number) => ladderSeats({ drags: dragsAt(shot, now), now })

    expect(seats(0)).toEqual([onLine('left', 1)])
    expect(seats(shot.times.end - 0.01)).toEqual([onLine('left', 1)])
    expect(seats(shot.times.end)).toEqual([])
  })

  it('기댄 채 못 끌려온 사다리는 기댄 자리 그대로다', () => {
    const ladder: LeaningLadder = { ...onLine('left', 3), direction: 'up' }
    const pits = carved('left', { 1: -1, 2: -1 })
    const shot = hookShot('left', { leaningLadders: [ladder] }, pits)

    expect(ladderSeats({ drags: dragsAt(shot, 0), now: 0 })).toEqual([ladder])
  })

  it('끌려오는 상자는 세지 않는다', () => {
    const shot = hookShot('up', { boxes: [onLine('up', 3)] })

    expect(ladderSeats({ drags: dragsAt(shot, 0), now: 0 })).toEqual([])
    expect(ladderSeats(null)).toEqual([])
  })
})

describe('ladderPieces', () => {
  const pieceAt = (shot: ReturnType<typeof hookShot>, now: number) =>
    ladderPieces({ drags: dragsAt(shot, now), level: 0, now }, () => 0)[0]

  it.each(DIRECTIONS)('%s 놓인 자리에서 떠올라 앞 칸 바닥에 놓인다', (direction) => {
    const shot = hookShot(direction, { ladders: [onLine(direction, 3)] })
    const at = (now: number) => pieceAt(shot, now)
    const [from, to] = [3, 1].map((n) => onLine(direction, n))
    const spot = (p: { x: number; y: number }, lift = 0) => {
      const { x, y } = toScreen(p, 0)
      return { x: expect.closeTo(x, 5), y: expect.closeTo(y - lift, 5) }
    }

    expect(at(0)).toMatchObject({ cell: from, part: { ...spot(from), level: 0 } })
    expect(at(shot.times.down)).toMatchObject({ cell: to, part: spot(to, LIFT.height) })
    expect(at(shot.times.seated)).toMatchObject({ cell: to, part: { ...spot(to), level: 0 } })
    expect(at(shot.times.end)).toBeUndefined()
  })

  it.each(DIRECTIONS)('%s 벽에 기댔던 사다리는 그 방향 그대로 누우며 온다', (direction) => {
    const ladder = { ...onLine('up', 3), direction }
    const shot = hookShot('up', { leaningLadders: [ladder] })

    expect(pieceAt(shot, 0).part).toMatchObject({ direction, fallen: 0 })
    expect(pieceAt(shot, shot.times.seated).part).toMatchObject({ direction, fallen: 1 })
  })

  it('누운 방향이 다른 바닥 사다리도 그 방향 그대로 온다', () => {
    const headOf = (dir?: 'down') =>
      pieceAt(hookShot('up', { ladders: [{ ...onLine('up', 3), dir }] }), 0).part.direction

    expect([headOf(), headOf('down')]).toEqual(['right', 'down'])
  })

  it('낮은 칸으로 내려간 만큼 층이 낮아지고 무너지는 칸이 내려앉은 만큼 아래에 그린다', () => {
    const [drag] = dragsAt(hookShot('right', { ladders: [onLine('right', 3)] }), 0)
    const [{ part }] = ladderPieces({ drags: [{ ...drag, lift: -45 }], level: 2, now: 0 }, () => 3)

    expect(part.level).toBe(2 - 45 / TILE.layer)
    expect(part.y - toScreen(part.lit, 2).y).toBe(3 + 45)
  })
})
