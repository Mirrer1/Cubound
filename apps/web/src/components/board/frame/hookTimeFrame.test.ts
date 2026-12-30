import { describe, expect, it } from 'vitest'

import { AIM, HOOK } from '../view'
import {
  BARB,
  HALF,
  HOOK_SECONDS,
  dragFade,
  dragsAt,
  halfOf,
  hookTouch,
  pulledFrames,
  spin,
} from './hookTimeFrame'
import { HOOK_STAGE, carved, hookShot, onLine } from './testStages'
import type { Bar, Direction, LeaningLadder } from '@/game/types'

const near = (list: number[]) => list.map((n) => Math.round(n * 1000) / 1000)
const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']

describe('hookTimes', () => {
  it('상자를 네 칸 앞에서 끌면 닿음, 박힘, 끌림, 앉음, 빠짐, 꽂힘이 차례로 이어진다', () => {
    const t = hookShot('right', { boxes: [onLine('right', 4)] }).times

    expect(near([t.start, t.hit, t.drag, t.down, t.seated, t.free, t.end])).toEqual([
      0, 0.33, 0.39, 0.87, 0.96, 0.96, 1.14,
    ])
  })

  it('구덩이를 메우는 상자는 내려가기 시작하는 때 갈고리를 뺀다', () => {
    const t = hookShot('right', { boxes: [onLine('right', 3)] }, carved('right', { 1: -1 })).times

    expect(near([t.seated - t.down, t.free - t.down])).toEqual([HOOK_SECONDS.fill, 0])
  })

  it('사다리는 들고 있든 아니든 상자와 같은 시간에 끌려온다', () => {
    const box = hookShot('up', { boxes: [onLine('up', 5)] }).times
    const ladders = [onLine('up', 5)]

    expect(hookShot('up', { ladders }).times).toEqual(box)
    expect(hookShot('up', { ladders, carrying: 'ladder' }).times).toEqual(box)
  })

  it('두 층 떨어지는 물건은 한 층마다 시간이 는다', () => {
    const stage = carved('right', {})
    const high = stage.heights.map((row) => row.map(() => 2))
    const lowSeat = onLine('right', 1)
    high[lowSeat.y][lowSeat.x] = 0
    const t = hookShot('right', { boxes: [onLine('right', 3)] }, { heights: high }).times

    expect(near([t.seated - t.down])).toEqual([HOOK_SECONDS.fall + HOOK_SECONDS.fallLayer])
  })

  it('벽과 제자리에 남는 물건은 잠깐 박혔다 빠진다', () => {
    const wall = hookShot('up', {}, carved('up', { 3: 1 })).times
    const pits = carved('up', { 1: -1, 2: -1 })
    const still = hookShot('up', { skulls: [onLine('up', 3)] }, pits).times

    expect(near([wall.free - wall.drag, wall.end - wall.free])).toEqual([0.1, 0.39])
    expect(near([still.free - still.drag, still.end - still.free])).toEqual([0.1, 0.39])
  })

  it('빈손은 줄 끝에서 멈췄다 돌아온다', () => {
    const miss = hookShot('left').times

    expect(near([miss.hit, miss.free - miss.hit, miss.end - miss.free])).toEqual([0.495, 0.1, 0.75])
  })

  it.each([1, 2, 5])('빈손으로 %i칸을 돌아오는 시간은 물건을 그만큼 끌고 올 때와 같다', (n) => {
    const pits = Object.fromEntries([2, 3, 4, 5, 6].filter((c) => c > n).map((c) => [c, -1]))
    const miss = hookShot('left', {}, carved('left', pits)).times
    const pull = hookShot('left', { boxes: [onLine('left', n + 1)] }).times

    expect(miss.home - miss.free).toBeCloseTo(pull.down - pull.drag)
  })

  it('바로 앞이 벽, 판 끝, 끌 자리 없는 물건이면 한 수만큼만 들썩인다', () => {
    const wall = hookShot('up', {}, carved('up', { 1: 1 })).times
    const box = hookShot('up', { boxes: [onLine('up', 1)] }).times
    const row = hookShot(
      'up',
      { boxes: [1, 2, 3].map((n) => onLine('up', n)) },
      { rules: { pierce: true } },
    ).times
    const edge = hookShot(
      'right',
      { player: { x: 11, y: 6 } },
      { entities: [{ type: 'hook', x: 12, y: 6 }] },
    ).times

    for (const t of [wall, box, row, edge]) {
      expect(near([t.hit, t.free, t.end])).toEqual([0.12, 0.12, 0.24])
    }
  })

  it('230은 가장 멀리 오는 물건 시간으로 함께 끌고 맨 끝 물건부터 차례로 앉힌다', () => {
    const boxes = [2, 4, 6].map((n) => onLine('down', n))
    const t = hookShot('down', { boxes }, { rules: { pierce: true } }).times

    expect(near([t.down - t.drag, t.free - t.down, t.home - t.free])).toEqual([0.48, 0, 0.52])
    expect(t.lands[2] - t.free).toBeGreaterThan(0.04)
    expect(t.lands[1] - t.lands[2]).toBeGreaterThan(0.04)
    expect(t.lands[0] - t.lands[1]).toBeGreaterThan(0.04)
    expect(near(t.seats.map((seat, i) => seat - t.lands[i]))).toEqual([0.09, 0.09, 0.09])
    expect(t.seated).toBe(t.seats[0])
  })

  it.each(DIRECTIONS.flatMap((d) => [2, 3, 4, 5].map((n) => [d, n] as const)))(
    '%s 230에서 %i개를 꿴 갈고리는 여섯 칸 앞에서 끌고 오는 것보다 빨리 빠지지 않는다',
    (direction, n) => {
      const boxes = Array.from({ length: n }, (_, i) => onLine(direction, 6 - i))
      const t = hookShot(direction, { boxes }, { rules: { pierce: true } }).times
      const pull = hookShot(direction, { boxes: [onLine(direction, 6)] }).times
      const { u, v } = AIM[direction]
      const way = n + HALF.box + BARB.out - (HOOK.post.u * u + HOOK.post.v * v)

      expect(way / (t.home - t.free)).toBeLessThan(5 / (pull.down - pull.drag))
    },
  )

  it('230에서 하나만 걸리면 보통 갈고리와 같은 시간이다', () => {
    const state = { skulls: [onLine('down', 4)] }
    const pit = carved('down', { 1: -1 })
    const plain = hookShot('down', state, pit).times

    expect(near([plain.home - plain.free])).toEqual([0.235])
    expect(hookShot('down', state, { ...pit, rules: { pierce: true } }).times).toEqual(plain)
  })

  it('갈고리가 꽂힌 뒤에 앉는 물건이 있으면 그것까지 앉아야 끝난다', () => {
    const boxes = [2, 3].map((n) => onLine('right', n))
    const t = hookShot(
      'right',
      { boxes },
      { ...carved('right', { 1: -1 }), rules: { pierce: true } },
    ).times

    expect(t.seated).toBeGreaterThan(t.home)
    expect(t.end).toBe(t.seated)
  })
})

describe('halfOf', () => {
  it('사다리는 가까운 가로대나 옆대까지 거리다', () => {
    const ladder = { kind: 'ladder' as const, from: onLine('right', 3), to: onLine('right', 1) }
    const half = (direction: Direction) => halfOf({ ...ladder, result: 'slid' }, direction)

    expect(near(DIRECTIONS.map(half))).toEqual([0.3, 0.26, 0.3, 0.26])
  })

  it('기댄 사다리는 앞벽이면 가운데 너머의 가로대, 옆벽이면 가까운 옆대까지 거리다', () => {
    const half = (direction: Direction, fallen: number) =>
      halfOf(
        {
          kind: 'ladder',
          from: { ...onLine('up', 3), direction },
          to: { ...onLine('up', 1), dir: 'down' },
          result: 'slid',
        },
        'up',
        fallen,
      )

    expect(near([half('up', 0), half('left', 0)])).toEqual([-0.34, 0.17])
    expect(near([half('up', 1), half('left', 1)])).toEqual([0.3, 0.26])
  })
})

describe('hookTouch', () => {
  it('떠난 칸은 끌리기 시작하는 때, 앉는 칸은 다 앉은 때다', () => {
    const { event, times } = hookShot('right', { boxes: [onLine('right', 4)] })

    expect(hookTouch({ event, times }, onLine('right', 4))).toEqual({
      arrive: null,
      leave: times.drag,
    })
    expect(hookTouch({ event, times }, onLine('right', 1))).toEqual({
      arrive: times.seated,
      leave: null,
    })
    expect(hookTouch({ event, times }, onLine('right', 2))).toEqual({
      arrive: null,
      leave: null,
    })
  })
})

describe('dragsAt', () => {
  it('끌리는 물건은 떠서 오다 앉고 앞뒤로 튀지 않는다', () => {
    const { event, times } = hookShot('left', { boxes: [onLine('left', 5)] })
    const list = Array.from(
      { length: 241 },
      (_, i) => dragsAt({ event, times }, (times.end * i) / 240)[0],
    )

    expect(Math.max(...list.map((d) => d.lift))).toBeCloseTo(8, 5)
    expect([list[0].x, list[240].x, list[240].lift]).toEqual([1, 5, 0])
    list.slice(1).forEach((d, i) => {
      expect(d.x).toBeGreaterThanOrEqual(list[i].x)
      expect(Math.abs(d.x - list[i].x)).toBeLessThan(0.1)
      expect(Math.abs(d.lift - list[i].lift)).toBeLessThan(1.4)
    })
  })

  it.each([2, 5])('%i칸 앞의 기댄 사다리는 끌리기 시작해 한 칸 끌리는 동안 눕는다', (n) => {
    const ladder: LeaningLadder = { ...onLine('left', n), direction: 'up' }
    const { event, times } = hookShot('left', { leaningLadders: [ladder] })
    const at = (now: number) => dragsAt({ event, times }, now)[0].fallen
    const laid = times.drag + HOOK_SECONDS.drag + HOOK_SECONDS.dragCell

    expect(near([at(0), at(times.drag), at(laid), at(times.end)])).toEqual([0, 0, 1, 1])
    expect(at((times.drag + laid) / 2)).toBeCloseTo(0.5)
    expect(laid).toBeLessThanOrEqual(times.down + 1e-9)
  })

  it('못 끌려온 사다리는 내내 기대 있고 바닥 사다리는 처음부터 누워 있다', () => {
    const pits = carved('left', { 1: -1, 2: -1 })
    const ladder = onLine('left', 3)
    const stuck = hookShot('left', { leaningLadders: [{ ...ladder, direction: 'up' }] }, pits)
    const floor = hookShot('left', { ladders: [ladder] })
    const fallen = (shot: typeof stuck) =>
      [0, 0.5, 1].map((t) => dragsAt(shot, shot.times.end * t)[0].fallen)

    expect(fallen(stuck)).toEqual([0, 0, 0])
    expect(fallen(floor)).toEqual([1, 1, 1])
  })

  const barFrom = (cells: { x: number; y: number }[]): Bar => ({
    x: Math.min(...cells.map((c) => c.x)),
    y: Math.min(...cells.map((c) => c.y)),
    dir: cells[0].y === cells[1].y ? 'right' : 'down',
    length: cells.length,
    level: 0,
    heat: null,
  })
  const ENDS = [
    [0, 1],
    [0, -1],
    [0, 1, 2],
    [0, -1, -2],
  ].flatMap((sides) => DIRECTIONS.flatMap((d) => [2, 5].map((n) => [d, n, sides] as const)))

  it.each(ENDS)(
    '%s %i칸 앞에서 끝이 꽂힌 막대(옆 칸 %j)는 반대쪽 끝이 늦게 나서 기울었다 나란히 앉는다',
    (direction, n, sides) => {
      const cells = sides.map((side) => onLine(direction, n, side))
      const { event, times } = hookShot(direction, { bars: [barFrom(cells)] })
      const { u, v } = AIM[direction]
      const [at, end] = [cells[0], cells[cells.length - 1]]
      const list = Array.from({ length: 101 }, (_, i) => {
        const now = times.drag + ((times.down - times.drag) * i) / 100
        const [d] = dragsAt({ event, times }, now)
        const far = spin({ x: end.x - at.x, y: end.y - at.y }, d.turn)
        return {
          hooked: d.x * u + d.y * v,
          far: (d.x + far.x) * u + (d.y + far.y) * v,
          tilt: (Math.abs(d.turn) * 180) / Math.PI,
        }
      })
      const late = list.map((p) => p.far - p.hooked)
      const most = Math.max(...list.map((p) => p.tilt))

      expect(late[0]).toBeCloseTo(0, 6)
      expect(late[100]).toBeCloseTo(0, 6)
      // 한 칸만 끌려오는 긴 막대는 갈 길이 짧아 덜 기우는 예외
      expect(most).toBeGreaterThan(sides.length > n ? 10 : 20)
      expect(most).toBeLessThan(26)
      expect(Math.min(...late)).toBeGreaterThan(-1e-9)
      // 반대쪽 끝이 밀려나는 일 없이 끌리는 쪽으로만 가는 자리
      expect(list.slice(1).every((p, i) => p.far <= list[i].far + 1e-9)).toBe(true)
    },
  )

  it.each(DIRECTIONS)('%s 가운데가 꽂히거나 길게 누운 막대는 돌지 않는다', (direction) => {
    const middle = barFrom([-1, 0, 1].map((side) => onLine(direction, 4, side)))
    const along = barFrom([4, 5].map((n) => onLine(direction, n)))

    for (const bar of [middle, along]) {
      const { event, times } = hookShot(direction, { bars: [bar] })
      const turns = Array.from(
        { length: 41 },
        (_, i) => dragsAt({ event, times }, (times.end * i) / 40)[0].turn,
      )
      expect(turns.every((turn) => turn === 0)).toBe(true)
    }
  })

  it('230에서 꿰인 물건은 저마다 내려앉기 시작하는 때까지 뜬 채 기다린다', () => {
    const boxes = [2, 4, 6].map((n) => onLine('left', n))
    const { event, times } = hookShot('left', { boxes }, { rules: { pierce: true } })
    const lift = (i: number, now: number) => dragsAt({ event, times }, now)[i].lift

    times.lands.forEach((land, i) => {
      expect(lift(i, land)).toBeCloseTo(8, 5)
      expect(lift(i, land + 0.02)).toBeLessThan(8)
      expect(lift(i, times.seats[i])).toBeCloseTo(0, 5)
    })
  })

  it('제자리에 남는 물건은 뜨지 않는다', () => {
    const { event, times } = hookShot('left', { boxes: [onLine('left', 1)] })

    expect(dragsAt({ event, times }, times.drag + 0.02)[0].lift).toBe(0)
  })
})

describe('dragFade', () => {
  it('다 앉기 전까지 끌려오는 것만 떠나기 전 자리로 재고 앉을 칸을 비운다', () => {
    const boxes = [onLine('right', 4)]
    const { event, times, prev } = hookShot('right', { boxes })
    const fade = (now: number) => dragFade({ event, times }, now, prev)

    expect(fade(times.seated - 0.001)).toEqual({ lists: { boxes }, to: [onLine('right', 1)] })
    expect(fade(times.seated)).toEqual({ lists: {}, to: [] })
    expect(dragFade(null, 0, prev)).toEqual({ lists: {}, to: [] })
  })

  it('제자리에 남는 것은 지금 자리 그대로다', () => {
    const { event, times, prev } = hookShot('right', { boxes: [onLine('right', 1)] })

    expect(dragFade({ event, times }, 0, prev)).toEqual({ lists: {}, to: [] })
  })
})

describe('pulledFrames', () => {
  const shot = (...given: Parameters<typeof hookShot>) => {
    const { event, times, prev } = hookShot(...given)
    const at = (now: number) => ({
      drags: dragsAt({ event, times }, now),
      level: prev.heights[6][6],
      now,
    })
    return { times, at }
  }

  it('끌려오는 상자는 갈고리가 받침에 꽂힐 때까지 움직이는 그림이다', () => {
    const { at, times } = shot('left', { boxes: [onLine('left', 4)] })
    const frames = (now: number) => pulledFrames(at(now), 'box')

    expect(frames(0)).toMatchObject([
      { x: 2, y: 6, level: 0, lift: 0, to: { x: 5, y: 6 }, cell: { x: 2, y: 6 } },
    ])
    expect(frames(times.end - 0.001)).toMatchObject([{ x: 5, y: 6, lift: 0 }])
    expect(frames(times.end)).toEqual([])
    expect(pulledFrames(at(0), 'keg')).toEqual([])
  })

  it('구덩이를 메우거나 떨어진 것은 앉자마자 멈춘 그림이다', () => {
    const fill = shot('right', { boxes: [onLine('right', 3)] }, carved('right', { 1: -1 }))
    const fall = shot(
      'right',
      { boxes: [onLine('right', 3)] },
      {
        heights: HOOK_STAGE.heights.map((row, y) =>
          row.map((_, x) => (x === 7 && y === 6 ? 0 : 1)),
        ),
      },
    )

    for (const { at, times } of [fill, fall]) {
      expect(pulledFrames(at(times.seated - 0.001), 'box')).toHaveLength(1)
      expect(pulledFrames(at(times.seated), 'box')).toEqual([])
    }
  })

  it('낮은 칸으로 떨어지는 만큼 층이 내려간다', () => {
    const lowered = {
      heights: HOOK_STAGE.heights.map((row, y) => row.map((_, x) => (x === 7 && y === 6 ? 0 : 1))),
    }
    const { at, times } = shot('right', { boxes: [onLine('right', 3)] }, lowered)

    expect(pulledFrames(at(times.down), 'box')).toMatchObject([{ level: 1, lift: 8 }])
    const [low] = pulledFrames(at(times.seated - 0.001), 'box')
    expect(low.level).toBeCloseTo(0, 1)
    expect(low.lift).toBe(0)
  })
})
