import { describe, expect, it } from 'vitest'

import {
  CONTACT,
  type CargoShoved,
  type Spotted,
  THROW,
  type Throw,
  beforeShove,
  flightOf,
  landingsOf,
  shoveSeconds,
  shoveSpot,
  shovedIn,
  swerveGone,
  throwSpot,
} from './eyeTimeFrame'
import { throwAtBar, throwBeside, throwInto } from './testStages'
import { TILE } from '@/game/iso'
import type { GameEvent } from '@/game/types'

const p = (x: number, y: number) => ({ x, y })

const spotted = (extra: Partial<Spotted> = {}): Spotted => ({
  type: 'spotted',
  from: p(3, 1),
  to: p(3, 2),
  via: [],
  rise: 0,
  ...extra,
})

// 1초에 튕겨 나가기 시작하는 길
const thrownBy = (event: Spotted, rest: GameEvent[] = []): Throw => ({
  event,
  own: [],
  rest,
  clear: 1,
  ...flightOf(event, rest, 1),
})

const HOPS: [string, Spotted][] = [
  ['오른쪽 한 칸', spotted({ to: p(4, 1) })],
  ['왼쪽 한 칸', spotted({ to: p(2, 1) })],
  ['위쪽 한 칸', spotted({ to: p(3, 0) })],
  ['아래쪽 한 칸', spotted()],
  ['높은 칸', spotted({ rise: 1 })],
  ['낮은 칸', spotted({ rise: -1 })],
]
const THREE = { from: p(6, 1), via: [p(5, 1), p(4, 1), p(3, 1)] }
const TRAILS: [string, Spotted][] = [
  ['한 칸 되짚어 꺾는 길', spotted({ from: p(4, 1), via: [p(3, 1)] })],
  ['세 칸 되짚어 꺾는 길', spotted(THREE)],
  ['두 번 꺾는 길', spotted({ from: p(5, 2), via: [p(5, 1), p(4, 1), p(3, 1)] })],
  ['곧은 두 칸', spotted({ from: p(5, 1), to: p(3, 1), via: [p(4, 1)] })],
  ['꺾어 높은 칸', spotted({ from: p(4, 1), via: [p(3, 1)], rise: 1 })],
  ['꺾어 낮은 칸', spotted({ from: p(4, 1), via: [p(3, 1)], rise: -1 })],
]
const OVERS: [string, Spotted][] = [
  ['물건을 넘는 길', spotted({ to: p(5, 1), via: [p(4, 1)], over: true })],
  ['꺾으며 넘는 길', spotted({ ...THREE, over: true })],
]
const PATHS = [...HOPS, ...TRAILS, ...OVERS]

const TICK = 0.005
const walk = (thrown: Throw) =>
  Array.from({ length: Math.round((thrown.to - thrown.from) / TICK) + 1 }, (_, i) => {
    const now = Math.min(thrown.to, thrown.from + i * TICK)
    return { now, ...throwSpot(thrown, now) }
  })
const speedsOf = (spots: ReturnType<typeof walk>) =>
  spots.slice(1).map((b, i) => ({
    now: b.now,
    speed: Math.hypot(b.x - spots[i].x, b.y - spots[i].y) / (b.now - spots[i].now || TICK),
  }))

describe('flightOf', () => {
  it('한 칸이 0.3초이고 층마다 늘어나며 물건을 넘는 길은 칸마다도 늘어난다', () => {
    const secondsOf = (extra: Partial<Spotted>) => {
      const { from, to } = flightOf(spotted(extra), [], 1)
      return to - from
    }

    expect(secondsOf({})).toBeCloseTo(0.3)
    expect(secondsOf(OVERS[0][1])).toBeCloseTo(0.3 + THROW.perCell)
    expect(secondsOf({ rise: -2 })).toBeCloseTo(0.3 + 2 * THROW.perLayer)
  })

  it('되짚는 길은 칸마다 같은 시간이 걸리고 마지막 칸으로 튕기는 때를 안다', () => {
    const { from, last, to } = flightOf(spotted(THREE), [], 1)

    expect(last - from).toBeCloseTo(3 * THROW.hop)
    expect(to - last).toBeCloseTo(THROW.hop)
    expect(flightOf(spotted(), [], 1).last).toBe(1)
  })
})

describe('throwSpot', () => {
  it.each(PATHS)('%s은 들킨 칸에서 도착 칸까지 끊기지 않고 간다', (_, event) => {
    const spots = walk(thrownBy(event))

    expect(spots[0]).toMatchObject({ x: event.from.x, y: event.from.y, risen: 0, lift: 0 })
    expect(spots.at(-1)!.x).toBeCloseTo(event.to.x)
    expect(spots.at(-1)!.y).toBeCloseTo(event.to.y)
    expect(spots.at(-1)).toMatchObject({ risen: expect.closeTo(1), lift: expect.closeTo(0) })
    for (let i = 1; i < spots.length; i += 1) {
      const [a, b] = [spots[i - 1], spots[i]]
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(8 * TICK)
      expect(Math.abs(b.lift - a.lift)).toBeLessThan(300 * TICK)
    }
  })

  it.each(PATHS)('%s의 자리는 걸친 칸에서 한 칸 안이다', (_, event) => {
    for (const { x, y, cells } of walk(thrownBy(event))) {
      expect(
        Math.min(...cells.map((c) => Math.max(Math.abs(c.x - x), Math.abs(c.y - y)))),
      ).toBeLessThan(0.75)
    }
  })

  it.each([...HOPS, ...TRAILS])('%s은 비스듬히 가지 않는다', (_, event) => {
    for (const { x, y } of walk(thrownBy(event)))
      expect(Math.min(Math.abs(x - Math.round(x)), Math.abs(y - Math.round(y)))).toBeCloseTo(0)
  })

  it.each(TRAILS)('%s은 한 칸마다 떴다가 바닥에 닿고 멈추지 않는다', (_, event) => {
    const thrown = thrownBy(event)
    const landings = landingsOf(thrown)
    const spots = walk(thrown)
    const tops = spots.filter(
      ({ lift }, i) => lift > (spots[i - 1]?.lift ?? 0) && lift >= (spots[i + 1]?.lift ?? 0),
    )

    expect(landings.map(({ x, y }) => p(x, y))).toEqual(event.via)
    expect(tops).toHaveLength(event.via.length + 1)
    for (const { at, x, y } of landings) {
      expect(throwSpot(thrown, at)).toMatchObject({ x: expect.closeTo(x), y: expect.closeTo(y) })
      expect(throwSpot(thrown, at).lift).toBeCloseTo(0)
      const before = speedsOf(spots).filter(({ now }) => Math.abs(now - at + 0.05) < 0.05)
      for (const { speed } of before) expect(speed).toBeGreaterThan(1.6)
    }
    // 큐브가 멎어 보이는 순간 없음, 높은 칸으로는 먼저 솟는 몫
    for (let i = 1; i < spots.length; i += 1) {
      const [a, b] = [spots[i - 1], spots[i]]
      if (b.now < 1.05 || b.now > thrown.to - 0.05) continue
      const rise = (event.rise * (b.risen - a.risen) * TILE.layer + b.lift - a.lift) / TILE.layer
      expect(Math.hypot(b.x - a.x, b.y - a.y) + Math.abs(rise)).toBeGreaterThan(1.5 * TICK)
    }
  })

  it.each([
    ['바로', spotted({ rise: 1 }), spotted({ rise: -1 })],
    [
      '꺾어',
      spotted({ from: p(4, 1), via: [p(3, 1)], rise: 1 }),
      spotted({ from: p(4, 1), via: [p(3, 1)], rise: -1 }),
    ],
  ])(
    '%s 높은 칸으로는 벽에 닿기 전에 그 윗면보다 뜨고 낮은 칸으로는 벽에서 벗어난 뒤 내려앉는다',
    (_, up, down) => {
      const high = walk(thrownBy(up)).find(({ y }) => y >= 1.25)!
      const low = walk(thrownBy(down)).findLast(({ y }) => y <= 1.75)!

      expect(high.risen + high.lift / TILE.layer).toBeGreaterThan(1)
      expect(low.risen).toBeLessThan(0.05)
    },
  )

  it('물건을 넘는 길만 높이 뜨고 나머지는 몇 칸이든 살짝 뜬다', () => {
    const top = (event: Spotted) => Math.max(...walk(thrownBy(event)).map(({ lift }) => lift))

    for (const [, event] of OVERS) expect(top(event)).toBeGreaterThan(30)
    for (const [, event] of [...HOPS, ...TRAILS]) expect(top(event)).toBeLessThan(12)
  })

  it('물건을 넘는 길은 내려앉는 칸이 없다', () => {
    for (const [, event] of OVERS) expect(landingsOf(thrownBy(event))).toEqual([])
  })

  it('되짚는 칸은 한 번만 튕기는 칸보다 느리고 내려앉을 때마다 느려졌다 다시 빨라진다', () => {
    const thrown = thrownBy(spotted(THREE))
    const speeds = speedsOf(walk(thrown))
    const topNear = (at: number) =>
      Math.max(...speeds.filter(({ now }) => Math.abs(now - at) < 0.02).map(({ speed }) => speed))

    expect(THROW.hop).toBeGreaterThan(THROW.cell)
    for (const { at } of landingsOf(thrown)) {
      expect(topNear(at)).toBeLessThan(2.5)
      expect(topNear(at + THROW.hop / 2)).toBeGreaterThan(3)
      expect(topNear(at + THROW.hop / 2)).toBeLessThan(4.2)
    }
  })

  it('제자리로 튕기는 길은 그 칸에 머문다', () => {
    for (const { x, y } of walk(thrownBy(spotted({ to: p(3, 1) })))) expect([x, y]).toEqual([3, 1])
  })
})

describe('도착 칸에 선 것이 밀리기 시작하는 때', () => {
  const back = (type: 'boxShoved' | 'kegShoved' | 'skullPushed'): GameEvent[] => [
    { type, from: p(3, 2), to: p(3, 3), result: 'slid', spotted: true },
  ]

  it.each(
    [
      ['한 칸', spotted()],
      ['되짚는 길', spotted({ from: p(5, 1), via: [p(4, 1), p(3, 1)] })],
      ['높은 칸', spotted({ rise: 1 })],
    ].flatMap(([name, event]) =>
      [
        ['상자', back('boxShoved'), CONTACT.box] as const,
        ['화약통', back('kegShoved'), CONTACT.keg] as const,
        ['해골', back('skullPushed'), CONTACT.skull] as const,
        ['끝에서 민 막대', throwAtBar('down', 'along').events, CONTACT.barEnd] as const,
        ['옆에서 민 막대', throwAtBar('down', 'right').events, CONTACT.barSide] as const,
      ].map(([thing, rest, contact]) => [name, thing, event, rest, contact] as const),
    ) as [string, string, Spotted, GameEvent[], number][],
  )('%s에서 %s은 큐브 앞면이 닿는 때다', (_, __, event, rest, contact) => {
    const thrown = thrownBy(event, rest)
    const { x, y } = throwSpot(thrown, thrown.hit)

    expect(Math.hypot(event.to.x - x, event.to.y - y)).toBeCloseTo(contact, 2)
    expect(thrown.hit).toBeGreaterThan(thrown.last)
    expect(thrown.touch).toBe(thrown.hit)
  })

  it('밀리는 것이 없으면 다 튕겨 나온 때다', () => {
    const thrown = thrownBy(spotted())

    expect(thrown.hit).toBe(thrown.to)
  })
})

describe('뒤가 막힌 물건을 옆으로 튕기는 수', () => {
  type Kind = 'boxShoved' | 'kegShoved' | 'skullPushed'
  // (3, 1)에서 내려와 (3, 2)의 물건을 옆이나 뒤로 미는 수
  const throwAt = (type: Kind, extra: Partial<Spotted> = {}, to = p(2, 2)) =>
    thrownBy(spotted(extra), [{ type, from: p(3, 2), to, result: 'slid', spotted: true }])

  it('뒤로 밀린 물건은 null이고 옆으로 간 물건은 종류를 안다', () => {
    expect(throwAt('boxShoved', {}, p(3, 3)).swerve).toBeNull()
    expect(thrownBy(spotted()).swerve).toBeNull()
    expect(throwAt('boxShoved').swerve).toMatchObject({ kind: 'box' })
  })

  it('튕겨 나온 쪽으로만 밀리는 막대는 null이다', () => {
    const { events } = throwAtBar('down', 'right')

    expect(shovedIn(events)?.type).toBe('barShoved')
    expect(thrownBy(spotted(), events).swerve).toBeNull()
  })

  const SWERVES = (
    [
      ['상자', 'boxShoved', CONTACT.box],
      ['화약통', 'kegShoved', CONTACT.keg],
      ['해골', 'skullPushed', CONTACT.skull],
    ] as [string, Kind, number][]
  ).flatMap(([name, type, contact]) =>
    (
      [
        ['바로', {}],
        ['되짚어', { from: p(4, 1), via: [p(3, 1)] }],
        ['세 칸 되짚어', THREE],
      ] as [string, Partial<Spotted>][]
    ).map(([way, extra]) => [way, name, throwAt(type, extra), contact] as const),
  )

  it.each(SWERVES)(
    '%s 온 큐브는 %s과 안 겹치고 멈칫하지 않은 채 끝까지 든다',
    (_, __, thrown, contact) => {
      const spots = walk(thrown).filter(({ now }) => now >= thrown.last)
      const speeds = speedsOf(spots).map(({ speed }) => speed)
      const top = speeds.indexOf(Math.max(...speeds))

      for (const { now, x, y } of spots) {
        expect(x).toBeCloseTo(3)
        expect(Math.max(swerveGone(thrown, now), 2 - y)).toBeGreaterThan(contact - 0.01)
      }
      // 한 번 빨라졌다가 느려지기만 하는 큐브
      for (let i = 1; i < speeds.length - 1; i += 1) {
        if (i <= top) expect(speeds[i]).toBeGreaterThan(speeds[i - 1])
        else expect(speeds[i]).toBeLessThan(speeds[i - 1] + 1e-6)
      }
      expect(spots.at(-1)).toMatchObject({ y: expect.closeTo(2), lift: expect.closeTo(0) })
    },
  )

  it('바로 온 큐브는 뒤로 곧게 밀 때와 비슷한 때에 다 든다', () => {
    const straight = throwAt('boxShoved', {}, p(3, 3))
    const shoved = shoveSeconds({ type: 'boxShoved', from: p(3, 2), to: p(3, 3), result: 'slid' })
    const { last, to } = throwAt('boxShoved')

    expect(to - last).toBeCloseTo(straight.hit + shoved - straight.last, 1)
    expect(to - last).toBeLessThan(0.45)
  })

  it.each(SWERVES)(
    '%s 온 큐브가 %s에 닿기 직전에 물건이 닿지 않을 만큼만 먼저 비킨다',
    (way, _, thrown, contact) => {
      const { hit, touch, last } = thrown

      expect(2 - throwSpot(thrown, touch).y).toBeCloseTo(contact, 2)
      expect(swerveGone(thrown, hit)).toBe(0)
      expect(swerveGone(thrown, touch)).toBeLessThan(contact + 0.06)
      if (way === '바로') expect(hit).toBeGreaterThanOrEqual(last)
      else expect(hit).toBeGreaterThan(last - 0.07)
    },
  )

  it.each(SWERVES)(
    '%s 온 큐브가 민 %s은 부드럽게 출발해 평소 밀릴 때보다 느리게 옆 칸까지 간다',
    (_, __, thrown) => {
      const gone = Array.from({ length: 41 }, (_, i) => swerveGone(thrown, thrown.hit + i / 100))
      const steps = gone.slice(1).map((g, i) => g - gone[i])

      expect(gone[0]).toBe(0)
      expect(gone[40]).toBeCloseTo(1)
      expect(steps[0]).toBeLessThan(Math.max(...steps) / 2)
      expect(Math.max(...steps)).toBeLessThan(0.046)
      expect(Math.min(...steps)).toBeGreaterThanOrEqual(0)
    },
  )

  it('높은 칸의 물건은 다 솟은 뒤 닿고 낮은 칸의 물건 자리로는 벽에서 벗어난 뒤 내려앉는다', () => {
    const [up, down] = [1, -1].map((rise) => throwAt('skullPushed', { rise }))
    const wall = walk(up).find(({ y }) => y >= 1.25)!
    const low = walk(down).findLast(({ y }) => y <= 1.75)!

    expect(wall.risen + wall.lift / TILE.layer).toBeGreaterThan(1)
    expect(throwSpot(up, up.touch).risen).toBeGreaterThan(0.8)
    expect(low.risen).toBeLessThan(0.05)
  })
})

describe('beforeShove', () => {
  it.each(['boxes', 'skulls', 'kegs'] as const)('밀린 %s는 아직 옆 칸에 있다', (kind) => {
    const { prev, game, events, start } = throwInto('down', 'right', kind)

    expect(beforeShove(prev, game, events)![kind]).toMatchObject([start])
  })

  it('메운 구덩이는 아직 구덩이다', () => {
    const { prev, game, events, start, end } = throwInto('down', 'back', 'boxes', -1)
    const state = beforeShove(prev, game, events)!

    expect(game.heights[end.y][end.x]).toBe(1)
    expect(state.heights[end.y][end.x]).toBe(-1)
    expect(state.boxes).toEqual([start])
  })

  it('밀린 막대와 걸쳐 멈춰 둔 발판은 그대로다', () => {
    const held = [{ id: 'a', up: true }]
    const { prev, game, events } = throwAtBar('down', 'right', {}, { held })
    const state = beforeShove(prev, game, events)!

    expect(state.bars).toEqual(prev.bars)
    expect(state.held).toEqual(held)
    expect(game.bars).not.toEqual(prev.bars)
  })

  it('민 것이 없는 수는 null이다', () => {
    const { prev, game, events } = throwBeside('down')

    expect(beforeShove(prev, game, events)).toBeNull()
  })
})

describe('shoveSpot', () => {
  const shoved = (result: 'slid' | 'fell' | 'filled', drop?: number): CargoShoved => ({
    type: 'boxShoved',
    from: p(3, 2),
    to: p(3, 3),
    result,
    ...(drop !== undefined && { drop }),
  })
  const walkBox = (event: CargoShoved) =>
    Array.from({ length: 31 }, (_, i) => shoveSpot(event, (shoveSeconds(event) * i) / 30))

  it.each<[string, CargoShoved, number]>([
    ['미끄러진', shoved('slid'), 0],
    ['메우는', shoved('filled'), 1],
    ['한 층 떨어지는', shoved('fell', 1), 1],
    ['세 층 떨어지는', shoved('fell', 3), 3],
  ])('%s 상자는 다 가고 다 내려앉으며 끝나고 되돌아가지 않는다', (_, event, depth) => {
    const spots = walkBox(event)

    expect(spots[0]).toEqual({ gone: 0, sunk: 0 })
    expect(spots[30].gone).toBeCloseTo(1)
    expect(spots[30].sunk).toBeCloseTo(depth)
    for (let i = 1; i < spots.length; i += 1) {
      expect(spots[i].gone).toBeGreaterThanOrEqual(spots[i - 1].gone)
      expect(spots[i].sunk).toBeGreaterThanOrEqual(spots[i - 1].sunk)
    }
  })

  it('내려앉는 상자는 떠난 칸에서 다 벗어난 뒤에 내려간다', () => {
    for (const event of [shoved('filled'), shoved('fell', 1), shoved('fell', 3)])
      for (const { gone, sunk } of walkBox(event))
        if (sunk > 0.02) expect(gone).toBeGreaterThan(0.72)
  })

  it('많이 떨어질수록 오래 걸린다', () => {
    const [one, three] = [1, 3].map((drop) => shoveSeconds(shoved('fell', drop)))

    expect(three).toBeGreaterThan(one)
  })
})
