import { describe, expect, it } from 'vitest'

import {
  AIM,
  BAR,
  BAR_HEIGHT,
  type BarPiece,
  CUBE,
  HOOK,
  type HookPaint,
  KEG_HEIGHT,
  KEG_SHAPE,
  SKULL_SIZE,
  type Spot3,
  chainLength,
  hookBounds,
  hookPaint,
  ladderPose,
  leaningOf,
  pullLanes,
} from '../view'
import { barKeys } from './barFrame'
import { boardCells, drawOrderOf } from './cellFrame'
import { cellLook } from './cellLookFrame'
import { NO_CHAIN, clamp01, lerp } from './curveFrame'
import { type HookPart, hookLookOf, hookScene } from './hookFrame'
import { type Drag, HOOK_SECONDS, halfOf, hookTimes, spin } from './hookTimeFrame'
import { sceneFrame } from './sceneFrame'
import { swampTime } from './swampFrame'
import { HOOK_STAGE, carved, hookShot, onLine } from './testStages'
import { durationOf, hookShotOf } from './timeFrame'
import { vineLooks } from './vineFrame'
import { TILE } from '@/game/iso'
import { barCells, createState, move, same } from '@/game/rules'
import type { Direction, GameState, HookPull, Point } from '@/game/types'

const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']
const isFront = (direction: Direction) => direction === 'right' || direction === 'down'

const shot = (...given: Parameters<typeof hookShot>) => {
  const { event, times, prev } = hookShot(...given)
  const at = (now: number, sinkAt?: (x: number, y: number) => number) =>
    hookScene({ shot: { event, times }, now, stage: prev.stage, heights: prev.heights, sinkAt })
  return { event, times, at }
}

describe('hookScene', () => {
  type Placed = { p: Point; layer: 'under' | 'over'; part: HookPart }

  const placed = (scene: ReturnType<typeof hookScene>): Placed[] =>
    [...scene.layers].flatMap(([key, layers]) => {
      const [x, y] = key.split('-').map(Number)
      return (['under', 'over'] as const).flatMap((layer) =>
        layers[layer].map((part) => ({ p: { x, y }, layer, part })),
      )
    })

  // 갈고리 칸에서 잰 칸 수와 층, 그리는 차례
  const table = (scene: ReturnType<typeof hookScene>, direction: Direction, kinds: string[]) => {
    const { u, v } = AIM[direction]
    return placed(scene)
      .filter(({ part }) => kinds.includes(part.kind))
      .map(({ p, layer, part }) => `${part.kind} ${(p.x - 6) * u + (p.y - 6) * v} ${layer}`)
  }

  const spots = (scene: ReturnType<typeof hookScene>, kind: HookPart['kind']) =>
    placed(scene).flatMap(({ part }) => (part.kind === kind ? [part] : []))

  // 갈고리 칸에서 잰 보이는 앞뒤 끝 칸
  const hookSpan = (part: HookPart, direction: Direction) => {
    if (part.kind !== 'hook') throw new Error('갈고리가 아님')
    const { angle, tilt, fly, span = [-Infinity, Infinity] } = part.pose
    const line = { right: 0, up: -90, down: 90, left: -180 }[direction]
    const [rad, off] = [angle, angle - line].map((deg) => (deg * Math.PI) / 180)
    const unit = Math.hypot(...project(Math.cos(rad), Math.sin(rad), 0)) / Math.cos(off)
    const [lo, hi] = hookBounds(tilt, fly).ahead
    const ends = [Math.max(lo, span[0]), Math.min(hi, span[1])].map(
      (px) => part.at[0] * AIM[direction].u + part.at[1] * AIM[direction].v + px / unit,
    )
    return [Math.min(...ends), Math.max(...ends)]
  }

  it.each<[Direction, string]>([
    ['right', 'over'],
    ['down', 'over'],
    ['left', 'under'],
    ['up', 'under'],
  ])('%s 사슬은 내내 받침에서 나오고 갈고리 칸에서는 %s다', (direction, layer) => {
    const { at, times } = shot(direction, { boxes: [onLine(direction, 4)] })
    const { u, v } = HOOK.post

    for (let i = 1; i < 60; i++) {
      const scene = at(times.start + ((times.end - times.start) * i) / 60)
      const first = placed(scene).filter(
        ({ part }) => part.kind === 'chain' && part.from[0] === u && part.from[1] === v,
      )
      expect(first).toMatchObject([{ p: { x: 6, y: 6 }, layer }])
    }
  })

  it.each<[Direction, string, string]>([
    ['right', 'hook 1 over', 'hook 1 under'],
    ['down', 'hook 1 over', 'hook 1 under'],
    ['left', 'hook 0 under', 'hook 0 under'],
    ['up', 'hook 0 under', 'hook 0 under'],
  ])('%s 받침에서 나갈 때는 %s, 물건을 앉히고 돌아올 때는 %s다', (direction, out, back) => {
    const { at, times } = shot(direction, { boxes: [onLine(direction, 4)] })
    const spotsAt = (list: number[]) => list.flatMap((now) => table(at(now), direction, ['hook']))

    expect(spotsAt([0, 0.015, 0.03].map((s) => times.start + s))).toEqual([out, out, out])
    expect(spotsAt([0.1, 0.03, 0.001].map((s) => times.end - s))).toEqual([back, back, back])
  })

  it.each<[Direction, string[]]>([
    ['right', ['chain 0 over', 'chain 1 over', 'chain 2 over', 'hook 3 over']],
    ['down', ['chain 0 over', 'chain 1 over', 'chain 2 over', 'hook 3 over']],
    ['left', ['chain 0 under', 'chain 1 over', 'chain 2 over', 'hook 2 over']],
    ['up', ['chain 0 under', 'chain 1 over', 'chain 2 over', 'hook 2 over']],
  ])('%s 날아갈 때는 사슬 다음에 갈고리고 걸친 두 칸 중 앞 칸이다', (direction, expected) => {
    // 밑동이 2.4칸, 갈고리 앞끝이 셋째 칸에 걸친 때
    const { at, times } = shot(direction)
    const { u, v } = AIM[direction]
    const scenes = Array.from({ length: 500 }, (_, i) => at((times.hit * i) / 500))
    const scene = scenes.find((s) =>
      spots(s, 'hook').some((p) => p.kind === 'hook' && p.at[0] * u + p.at[1] * v > 2.4),
    )!

    expect(table(scene, direction, ['chain', 'hook', 'mark'])).toEqual(expected)
  })

  it.each<[Direction, string[]]>([
    ['right', ['hook 4 under', 'chain 4 under']],
    ['down', ['hook 4 under', 'chain 4 under']],
    ['left', ['mark 4 over', 'hook 3 over', 'chain 3 over']],
    ['up', ['mark 4 over', 'hook 3 over', 'chain 3 over']],
  ])(
    '%s 꽂힌 갈고리와 사슬은 앞쪽이면 물건보다 먼저, 뒤쪽이면 나중이고 뒤쪽만 자국이 있다',
    (direction, expected) => {
      const { at, times } = shot(direction, { boxes: [onLine(direction, 4)] })
      const list = table(at(times.drag), direction, ['chain', 'hook', 'mark'])

      expect(list).toEqual(expect.arrayContaining(expected))
      expect(list.some((line) => line.startsWith('mark'))).toBe(
        direction === 'left' || direction === 'up',
      )
    },
  )

  it.each<[Direction, string, string]>([
    ['right', 'hook 1 under', 'chain 1 under'],
    ['down', 'hook 1 under', 'chain 1 under'],
    ['left', 'hook 0 under', 'chain 1 over'],
    ['up', 'hook 0 under', 'chain 1 over'],
  ])('%s 바로 앞에 앉은 물건은 앞쪽 방향에서만 갈고리를 덮는다', (direction, hook, chain) => {
    const { at, times } = shot(direction, { boxes: [onLine(direction, 3)] })
    const list = table(at(times.seated), direction, ['chain', 'hook'])

    expect(list).toContain(hook)
    expect(list).toContain(chain)
  })

  it.each(DIRECTIONS)('%s 벽에 박히면 벽 바로 앞 칸에 그린다', (direction) => {
    const { at, times } = shot(direction, {}, carved(direction, { 3: 1 }))
    const list = table(at(times.drag + 0.01), direction, ['hook', 'mark'])
    const back = direction === 'left' || direction === 'up'

    expect(list).toEqual(back ? ['mark 2 over', 'hook 2 over'] : ['hook 2 over'])
  })

  it.each(DIRECTIONS)(
    '%s 바로 앞이 벽, 판 끝, 끌 자리 없는 물건이면 제자리에서 들썩이기만 한다',
    (direction) => {
      const wall = hookShot(direction, {}, carved(direction, { 1: 1 }))
      const box = hookShot(direction, { boxes: [onLine(direction, 1)] })
      const { stage, heights } = wall.prev
      const edge = { ...wall.event, reach: 0, end: 'miss' as const }

      for (const event of [wall.event, box.event, edge]) {
        const times = hookTimes(event, 0)
        const list = Array.from({ length: 25 }, (_, i) =>
          hookScene({ shot: { event, times }, now: (times.end * i) / 25, stage, heights }),
        )
        const tops = list.map((scene) => {
          const parts = placed(scene)
          const [hook] = spots(scene, 'hook')
          expect(parts.filter(({ p }) => p.x !== 6 || p.y !== 6)).toEqual([])
          expect(hook).toMatchObject({ pose: { angle: -45, tilt: 0, fly: 0 } })
          return hook.kind === 'hook' ? hook.at : []
        })

        expect(tops.every(([x, y]) => x === 0.345 && y === -0.345)).toBe(true)
        expect(tops[0][2]).toBe(5.5)
        expect(Math.max(...tops.map(([, , z]) => z))).toBeCloseTo(12.5, 1)
      }
    },
  )

  it.each(DIRECTIONS)('%s 빈손으로 땅이 한 칸이어도 그 칸까지 나갔다 온다', (direction) => {
    const { at, times } = shot(
      direction,
      {},
      carved(direction, { 2: -1, 3: -1, 4: -1, 5: -1, 6: -1 }),
    )

    expect(table(at(times.hit), direction, ['hook'])).toEqual(['hook 1 over'])
  })

  // 받침에서 나가 멈췄다 돌아오는 동안 줄 가운데에서 옆으로 비킨 칸 거리
  const besides = (direction: Direction, state: Partial<GameState>, line = {}) => {
    const { at, times } = shot(direction, state, carved(direction, line))
    return Array.from({ length: 41 }, (_, i) => {
      const [hook] = spots(at(lerp(times.start, times.home, i / 41)), 'hook')
      if (hook?.kind !== 'hook') throw new Error('빈 순간')
      return Math.abs(hook.at[0] * AIM[direction].v) + Math.abs(hook.at[1] * AIM[direction].u)
    })
  }

  it.each(DIRECTIONS.flatMap((d) => [1, 2, 3, 6].map((n) => [d, n] as const)))(
    '%s 빈손 %i칸은 받침에서 줄과 나란히 나가 대각선으로 꺾이지 않는다',
    (direction, n) => {
      const pits = Object.fromEntries([2, 3, 4, 5, 6].filter((c) => c > n).map((c) => [c, -1]))

      for (const beside of besides(direction, {}, pits)) expect(beside).toBeCloseTo(0.345, 5)
    },
  )

  it.each(DIRECTIONS)('%s 끌 물건과 벽에는 한가운데에 박힌다', (direction) => {
    const box = besides(direction, { boxes: [onLine(direction, 2)] })
    const wall = besides(direction, {}, { 2: 1 })

    expect(Math.min(...box)).toBeCloseTo(0, 5)
    expect(Math.min(...wall)).toBeCloseTo(0, 5)
  })

  it.each(DIRECTIONS)('%s 230 사슬은 물건 속을 비우고 물건 사이마다 이어진다', (direction) => {
    const boxes = [2, 4, 6].map((n) => onLine(direction, n))
    const { at, times } = shot(direction, { boxes }, { rules: { pierce: true } })
    const { u, v } = AIM[direction]
    const spans = spots(at(times.drag), 'chain').flatMap((part) =>
      part.kind === 'chain'
        ? [[part.from, part.to].map((p) => Math.round((p[0] * u + p[1] * v) * 100) / 100)]
        : [],
    )
    const filled = (d: number) => spans.some(([a, b]) => d > a && d < b)

    expect([1.2, 2, 3, 4, 5, 6].map(filled)).toEqual([true, false, true, false, true, false])
    // 사이 사슬은 앞 물건보다 나중이고 뒤 물건보다 먼저인 차례
    const list = table(at(times.drag), direction, ['chain'])
    const back = direction === 'left' || direction === 'up'
    expect(list).toEqual(
      expect.arrayContaining(
        back ? ['chain 4 over', 'chain 2 under'] : ['chain 2 over', 'chain 4 under'],
      ),
    )
  })

  // 종류가 다른 것 넷이 꿰인 줄과 저마다의 키
  const mixed = (direction: Direction, line: Record<number, number> = {}) =>
    shot(
      direction,
      {
        boxes: [onLine(direction, 2)],
        skulls: [onLine(direction, 3)],
        kegs: [{ ...onLine(direction, 5), fuse: false, lit: 0 }],
        bars: [
          {
            ...onLine(direction, 4, -1),
            dir: AIM[direction].u === 0 ? 'right' : 'down',
            length: 3,
            level: 0,
            heat: null,
          },
        ],
      },
      { ...carved(direction, line), rules: { pierce: true } },
    )
  const TALL: Partial<Record<HookPull['kind'], number>> = {
    box: TILE.layer,
    skull: SKULL_SIZE.height,
    bar: BAR_HEIGHT,
    keg: KEG_HEIGHT,
  }

  it.each(DIRECTIONS)('%s 230 사슬은 물건마다 한가운데를 지난다', (direction) => {
    const { at, times } = mixed(direction)
    const { u, v } = AIM[direction]

    for (const now of [times.hit, times.drag + 0.06, (times.drag + times.down) / 2, times.down]) {
      const scene = at(now)
      const ends = spots(scene, 'chain')
        .flatMap((part) =>
          part.kind === 'chain'
            ? [part.from, part.to].map((p) => ({ d: p[0] * u + p[1] * v, z: p[2] }))
            : [],
        )
        .sort((a, b) => a.d - b.d)
      scene.drags.forEach(({ pull, x, y, lift }, i) => {
        const s = Math.abs(x - 6) + Math.abs(y - 6)
        const [before, after] = [ends.filter(({ d }) => d < s).at(-1)!, ends.find(({ d }) => d > s)]
        expect(before.z).toBeCloseTo(lift + TALL[pull.kind]! / 2, 5)
        if (i < scene.drags.length - 1) expect(after!.z).toBeCloseTo(before.z, 5)
      })
    }
  })

  const LINES: Record<number, number>[] = [{}, { 1: -1 }]

  it.each(DIRECTIONS.flatMap((d) => LINES.map((line) => [d, line] as const)))(
    '%s 230 물건은 갈고리와 사슬이 다 빠지자마자 내려앉는다 %j',
    (direction, line) => {
      const { at, times } = mixed(direction, line)
      const { u, v } = AIM[direction]
      // 물건 앞면에 닿은 사슬이나 갈고리, 물건 속에 든 끝은 앞면에서 잘린 그림
      const isIn = (now: number, i: number) => {
        const scene = at(now)
        const { pull, x, y } = scene.drags[i]
        const face = Math.abs(x - 6) + Math.abs(y - 6) - halfOf(pull, direction)
        return [...spots(scene, 'chain'), ...spots(scene, 'hook')].some((part) => {
          const reach =
            part.kind === 'chain' ? part.to[0] * u + part.to[1] * v : hookSpan(part, direction)[1]
          return reach > face - 1e-6
        })
      }

      times.lands.forEach((land, i) => {
        for (let now = land; now < times.end; now += 1 / 240) expect(isIn(now, i)).toBe(false)
        expect(isIn(land - 0.03, i)).toBe(true)
      })
    },
  )

  it.each(DIRECTIONS)(
    '%s 230 갈고리는 붙어 선 물건 사이에 끼지 않고 맨 끝 물건 뒷면에 걸린 채 끌고 온다',
    (direction) => {
      const boxes = [3, 4].map((n) => onLine(direction, n))
      const pits = carved(direction, { 1: -1, 2: -1 })
      const { at, times } = shot(direction, { boxes }, { ...pits, rules: { pierce: true } })

      for (let i = 0; i <= 30; i++) {
        const scene = at(lerp(times.drag, times.free, i / 30))
        const { x, y } = scene.drags[1]
        const [hook, ...rest] = spots(scene, 'hook').map((part) => hookSpan(part, direction))
        expect(rest).toEqual([])
        expect(hook[0]).toBeCloseTo(Math.abs(x - 6) + Math.abs(y - 6) + CUBE / 2, 5)
        expect(hook[1] - hook[0]).toBeGreaterThan(0.3)
      }
    },
  )

  it.each(
    DIRECTIONS.flatMap((d) => (['boxes', 'skulls'] as const).map((first) => [d, first] as const)),
  )('%s 230 갈고리는 첫 물건(%s) 속에서만 돌아누워 바뀌는 순간이 안 보인다', (direction, first) => {
    const { at, times } = shot(
      direction,
      { [first]: [onLine(direction, 2)], kegs: [{ ...onLine(direction, 4), fuse: false, lit: 0 }] },
      { rules: { pierce: true } },
    )
    const steps = Array.from({ length: 480 }, (_, i) => at((times.home * i) / 480))
    const seen = steps.flatMap((scene) => {
      const { pull, x, y } = scene.drags[0]
      const s = Math.abs(x - 6) + Math.abs(y - 6)
      const half = halfOf(pull, direction)
      return spots(scene, 'hook').map((part) => {
        const [rear, tip] = hookSpan(part, direction)
        const lying = part.kind === 'hook' && part.pose.tilt === 90
        return { lying, ahead: tip <= s - half + 1e-6, past: rear >= s + half - 1e-6 }
      })
    })

    expect(seen.filter(({ lying, ahead, past }) => (lying ? !past : !ahead))).toEqual([])
    expect(seen.some(({ lying }) => lying)).toBe(true)
  })

  it.each(DIRECTIONS)('%s 230은 물건마다 화면에 보이는 한 면에 구멍이 난다', (direction) => {
    const cells = [2, 4, 6]
    const boxes = cells.map((n) => onLine(direction, n))
    const holes = (state: Partial<GameState>, pierce: boolean) => {
      const { at, times } = shot(direction, state, { rules: { pierce } })
      return table(at(times.drag), direction, ['hole']).sort()
    }

    expect(holes({ boxes }, true)).toEqual(cells.map((n) => `hole ${n} over`))
    expect(holes({ boxes }, false)).toEqual([])
  })

  it.each(DIRECTIONS)('%s 230 갈고리는 물건 사이를 오가는 동안 튀지 않는다', (direction) => {
    const { at, times } = mixed(direction, { 1: -1 })
    const list = Array.from({ length: Math.round(times.home * 240) }, (_, i) => {
      const [hook] = spots(at(i / 240), 'hook')
      return hook?.kind === 'hook' ? hook.at : null
    })

    // 물건 속에 다 들어간 순간은 제외
    list.slice(1).forEach((b, i) => {
      const a = list[i]
      if (!a || !b) return
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.16)
      expect(Math.abs(a[2] - b[2])).toBeLessThan(2)
    })
  })

  it.each(
    DIRECTIONS.flatMap((d) => ['box', 'wall', 'miss', 'still'].map((end) => [d, end] as const)),
  )(
    '%s %s 갈고리와 사슬 끝은 받침에서 나가 받침으로 돌아올 때까지 튀지 않는다',
    (direction, end) => {
      const { at, times } = shot(
        direction,
        {
          boxes: end === 'box' ? [onLine(direction, 5)] : [],
          skulls: end === 'still' ? [onLine(direction, 3)] : [],
        },
        end === 'wall'
          ? carved(direction, { 4: 1 })
          : end === 'still'
            ? carved(direction, { 1: -1, 2: -1 })
            : {},
      )
      const steps = Math.round((times.end - times.start) * 240)
      const list = Array.from({ length: steps }, (_, i) => {
        const scene = at(times.start + i / 240)
        const [hook] = spots(scene, 'hook')
        const chain = spots(scene, 'chain').find(
          (part) => part.kind === 'chain' && part.left < 0.02,
        )
        if (hook?.kind !== 'hook') throw new Error('빈 순간')
        return { ...hook, chain: chain?.kind === 'chain' ? chain.to : [0.345, -0.345, 4.5] }
      })

      expect(list[0].at).toEqual([0.345, -0.345, 5.5])
      list.slice(1).forEach((b, i) => {
        const a = list[i]
        const dash = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1])
        expect(dash(a.at, b.at)).toBeLessThan(0.16)
        expect(Math.abs(a.at[2] - b.at[2])).toBeLessThan(1.5)
        expect(dash(a.chain, b.chain)).toBeLessThan(0.16)
        expect(Math.abs(a.chain[2] - b.chain[2])).toBeLessThan(1.5)
        expect(Math.abs(a.pose.angle - b.pose.angle)).toBeLessThan(9)
        expect(Math.abs(a.pose.tilt - b.pose.tilt)).toBeLessThan(5)
        expect(Math.abs(a.pose.fly - b.pose.fly)).toBeLessThan(0.1)
      })
    },
  )

  const hookAt = (scene: ReturnType<typeof hookScene>) => {
    const [hook] = spots(scene, 'hook')
    if (hook?.kind !== 'hook') throw new Error('빈 순간')
    return hook
  }

  const CELLS = DIRECTIONS.flatMap((d) => [2, 3, 5].map((n) => [d, n] as const))

  it.each(CELLS)('%s %i칸 앞까지 오가는 동안 돌고 닿기 전에 다 돈다', (direction, n) => {
    const { at, times } = shot(direction, { boxes: [onLine(direction, n)] })
    const angle = { right: 0, up: -90, down: 90, left: -180 }[direction]
    // 선 각도에서 돈 몫과 받침에서 난 칸
    const way = (from: number, to: number) =>
      Array.from({ length: 101 }, (_, i) => {
        const { at: spot, pose } = hookAt(at(lerp(from, to, i / 100)))
        return {
          turned: (pose.angle + 45) / (angle + 45),
          gone: Math.hypot(spot[0] - 0.345, spot[1] + 0.345),
        }
      })
    const [out, back] = [
      way(times.start, times.hit),
      way(times.end - 1e-9, times.free + HOOK_SECONDS.free),
    ]

    for (const list of [out, back]) {
      expect(list[0].turned).toBeCloseTo(0, 5)
      list.slice(1).forEach((p, i) => {
        expect(p.turned).toBeGreaterThanOrEqual(list[i].turned)
        if (p.turned > list[i].turned) expect(p.gone).toBeGreaterThan(list[i].gone)
      })
    }
    expect(out.find((p) => p.turned === 1)!.gone).toBeLessThan(out[100].gone)
    expect(hookAt(at(times.free)).pose.angle).toBe(angle)
    // 나가자마자 도는 첫 0.03초
    expect(hookAt(at(times.start + 0.03)).pose.angle).not.toBeCloseTo(-45, 0)
  })

  it.each(CELLS)('%s %i칸 앞까지 받침과 곧은 길로만 오간다', (direction, n) => {
    const { at, times } = shot(direction, { boxes: [onLine(direction, n)] })
    const way = (from: number, to: number) =>
      Array.from({ length: 101 }, (_, i) => hookAt(at(lerp(from, to, i / 100))).at)
    const [gone, back] = [
      way(times.start, times.hit),
      way(times.end - 1e-9, times.free + HOOK_SECONDS.free),
    ]

    for (const list of [gone, back]) {
      const [a, b] = [list[0], list[100]]
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      const along = list.map(
        (p) => ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / long,
      )
      const off = list.map((p) =>
        Math.abs(((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / long),
      )

      expect(a.slice(0, 2).map((d) => Math.round(d * 1e6) / 1e6)).toEqual([0.345, -0.345])
      expect(Math.max(...off)).toBeLessThan(1e-6)
      expect(along.slice(1).every((d, i) => d >= along[i] - 1e-9)).toBe(true)
    }
  })

  it.each(DIRECTIONS)('%s 230은 첫 물건 앞면까지 곧게 가고 거기부터 줄을 따른다', (direction) => {
    const boxes = [2, 4, 6].map((n) => onLine(direction, n))
    const { at, times } = shot(direction, { boxes }, { rules: { pierce: true } })
    const { u, v } = AIM[direction]
    // 물건 속에 다 들어간 순간은 제외
    const list = Array.from({ length: 101 }, (_, i) => at(lerp(times.start, times.hit, i / 100)))
      .filter((scene) => spots(scene, 'hook').length > 0)
      .map((scene) => {
        const [x, y] = hookAt(scene).at
        return { ahead: x * u + y * v, side: Math.abs(x * v + y * u) }
      })
    const face = 2 - CUBE / 2
    const [first] = list
    const share = (ahead: number) => clamp01((face - ahead) / (face - first.ahead))

    list.forEach(({ ahead, side }) => expect(side).toBeCloseTo(0.345 * share(ahead), 5))
    expect(list.filter(({ side }) => side < 1e-6).length).toBeGreaterThan(20)
  })

  it('사슬은 갈고리가 나가며 받침에서 길어지고 꽂히며 다시 들어간다', () => {
    const { at, times } = shot('right', { boxes: [onLine('right', 4)] })
    const long = (now: number) =>
      spots(at(now), 'chain').reduce(
        (sum, p) => (p.kind === 'chain' ? sum + chainLength(p.from, p.to) : sum),
        0,
      )
    const grown = [0, 0.02, 0.04, 0.06].map((s) => long(times.start + s))
    const taken = [1e-9, 0.02, 0.04, 0.06].map((s) => long(times.end - s))

    for (const list of [grown, taken]) {
      expect(list[0]).toBeCloseTo(0, 5)
      list.slice(1).forEach((n, i) => expect(n).toBeGreaterThan(list[i]))
    }
  })

  it('떠서 오는 상자는 같은 높이 칸 바닥에만 그림자를 드리운다', () => {
    const { at, times } = shot('right', { boxes: [onLine('right', 4)] }, carved('right', { 3: -1 }))
    const cells = new Set<string>()
    for (let now = times.drag; now < times.down; now += 0.01)
      table(at(now), 'right', ['shadow']).forEach((line) => cells.add(line))

    expect([...cells].sort()).toEqual(['shadow 1 under', 'shadow 2 under', 'shadow 4 under'])
  })

  it.each(DIRECTIONS)('%s 기울어 오는 막대의 그림자도 같이 기운다', (direction) => {
    const flat = AIM[direction].u === 0
    const dir = flat ? ('right' as const) : ('down' as const)
    const { at, times } = shot(direction, {
      bars: [{ ...onLine(direction, 4), dir, length: 2, level: 0, heat: null }],
    })
    const scene = at((times.drag + times.down) / 2)
    const [{ x, y, turn }] = scene.drags
    const corners = spots(scene, 'shadow').flatMap((p) => (p.kind === 'shadow' ? p.spots : []))
    const [cx, cy] = [0, 1].map((axis) => {
      const list = corners.map((p) => p[axis])
      return 6 + (Math.min(...list) + Math.max(...list)) / 2
    })
    // 꽂힌 칸에서 막대 가운데까지
    const middle = spin(flat ? { x: 0.5, y: 0 } : { x: 0, y: 0.5 }, turn)

    expect(Math.abs(turn)).toBeGreaterThan(0.15)
    expect(cx).toBeCloseTo(x + middle.x, 5)
    expect(cy).toBeCloseTo(y + middle.y, 5)
  })

  it.each(DIRECTIONS)(
    '%s 사다리는 수 처음부터 갈고리가 꽂힐 때까지 한 조각이고 자국이 없다',
    (direction) => {
      const { at, times } = shot(direction, { ladders: [onLine(direction, 3)] })

      for (let i = 0; i < 100; i++) {
        const scene = at((times.end * i) / 100)
        expect(spots(scene, 'ladder')).toHaveLength(1)
        expect(spots(scene, 'mark')).toEqual([])
      }
      expect(spots(at(times.end), 'ladder')).toEqual([])
    },
  )

  it('떠서 오는 사다리는 옆대와 가로대만 겹치지 않는 그림자를 드리운다', () => {
    const { at, times } = shot('right', { ladders: [onLine('right', 4)] })
    const shadows = (now: number) =>
      spots(at(now), 'shadow').flatMap((p) => (p.kind === 'shadow' ? [p] : []))
    const strips = shadows(times.down)

    expect(shadows(times.drag)).toEqual([])
    expect(strips).toHaveLength(6)
    expect(strips.every(({ opacity }) => Math.abs(opacity - 0.25) < 1e-9)).toBe(true)
    const boxes = strips.map(({ spots: list }) =>
      [0, 1].map((axis) => [
        Math.min(...list.map((p) => p[axis])),
        Math.max(...list.map((p) => p[axis])),
      ]),
    )
    boxes.forEach((a, i) =>
      boxes.slice(0, i).forEach((b) => {
        const shared = [0, 1].map(
          (axis) => Math.min(a[axis][1], b[axis][1]) - Math.max(a[axis][0], b[axis][0]),
        )
        expect(Math.min(...shared)).toBeLessThan(1e-9)
      }),
    )
  })

  it('갈고리가 나가기 전과 꽂힌 뒤에는 아무 조각도 없다', () => {
    const { at, times } = shot('right', { boxes: [onLine('right', 4)] })

    expect(at(times.start - 0.01).layers.size).toBe(0)
    expect(at(times.end).layers.size).toBe(0)
  })
})

describe('hookLookOf', () => {
  const HOOK_AT = { x: 6, y: 6 }

  it('빈 받침은 갈고리가 나가 있는 동안 그 갈고리 칸에만 둔다', () => {
    const { at, times } = shot('left', { boxes: [onLine('left', 4)] })
    const out = (now: number, p = HOOK_AT) => hookLookOf(at(now), p, []).out

    expect([times.start, times.end - 0.001].map((now) => out(now))).toEqual([true, true])
    expect([times.start - 0.001, times.end].map((now) => out(now))).toEqual([false, false])
    expect(out(times.drag, { x: 2, y: 2 })).toBe(false)
    expect(hookLookOf(null, HOOK_AT, []).out).toBe(false)
  })

  it('오른 칸에 걸친 것보다만 먼저 그린다', () => {
    const behind = (...movers: Point[]) => hookLookOf(null, HOOK_AT, movers).behind

    expect(behind({ x: 6.5, y: 6 })).toBe(true)
    expect(behind({ x: 5.5, y: 6 }, { x: 6, y: 5.5 }, { x: 6, y: 6.5 })).toBe(false)
    expect(behind(HOOK_AT)).toBe(false)
  })
})

describe('hookScene 칸', () => {
  it('줄 위 칸과 끌려가는 막대가 쓸고 가는 칸은 그 수 내내 같은 목록이다', () => {
    const bar = { ...onLine('right', 4, -1), dir: 'down' as const, length: 3, level: 0, heat: null }
    const { at, times } = shot('right', { bars: [bar] })
    const keys = at(0).bare.split(' ')

    expect(keys).toEqual(expect.arrayContaining(['7-6', '8-6', '9-6', '10-6']))
    expect(keys).toEqual(expect.arrayContaining(['7-5', '8-7', '10-5', '10-7']))
    expect(keys).not.toContain('11-6')
    expect(at(times.down).bare).toBe(at(0).bare)
  })

  it('메우는 칸은 상자가 앉기 전까지만 구덩이로 둔다', () => {
    const { at, times } = shot('right', { boxes: [onLine('right', 3)] }, carved('right', { 1: -1 }))

    expect(at(0).filling).toBe('7-6')
    expect(at(times.seated - 0.001).filling).toBe('7-6')
    expect(at(times.seated).filling).toBe('')
  })

  it('내려앉은 칸에 선 상자에는 그만큼 낮은 데에 박힌다', () => {
    const { at, times } = shot('right', { boxes: [onLine('right', 4)] })
    const target = onLine('right', 4)
    const heightOf = (sink: number) => {
      const scene = at(times.drag, (x, y) => (x === target.x && y === target.y ? sink : 0))
      const part = [...scene.layers.values()]
        .flatMap((l) => [...l.under, ...l.over])
        .find((p) => p.kind === 'hook')
      return part?.kind === 'hook' ? part.at[2] : NaN
    }

    expect([0, 6, 15].map((sink) => Math.round(heightOf(sink) * 10) / 10)).toEqual([9, 3, 2.3])
  })
})

// 한 칸에서 그리는 차례, BoardCell의 쇠판부터 BoardSlot의 큐브와 앞쪽에 기댄 사다리를 지나 선 갈고리까지 JSX 차례 그대로
const SLOT_ORDER = [
  'floor',
  'plate',
  'behind',
  'still',
  'post',
  'under',
  'bar',
  'box',
  'keg',
  'skull',
  'cube',
  'over',
  'leaned',
  'standing',
] as const

type Range = [number, number]

// 칸 좌표 u, v와 px 높이 z의 범위 상자
interface Solid {
  name: string
  u: Range
  v: Range
  z: Range
  shape?: () => number[][][] // 범위 상자보다 가는 그림의 화면 다각형
  at?: Point // 같은 이름끼리 가르는 칸
}

const CELL = Math.hypot(TILE.width, TILE.height) / 2

const block = (name: string, p: Point, half: number, z: Range): Solid => ({
  name,
  u: [p.x - half, p.x + half],
  v: [p.y - half, p.y + half],
  z,
})

const SIZE = {
  box: { half: CUBE / 2, tall: TILE.layer },
  skull: { half: SKULL_SIZE.head / 2, tall: SKULL_SIZE.height },
  keg: { half: KEG_SHAPE.body / 2, tall: KEG_HEIGHT },
}

// at은 멈춰 설 칸
const itemSolid = (kind: keyof typeof SIZE, p: Point, z: number, at = p): Solid => ({
  ...block(kind, p, SIZE[kind].half, [z, z + SIZE[kind].tall]),
  at,
})

// 기댔거나 누운 사다리, 옆대는 다섯 토막이고 at은 멈춰 설 칸
const ladderSolids = (
  p: Point,
  z: number,
  { direction, fallen }: { direction: Direction; fallen: number },
  at: Point,
): Solid[] => {
  const { rails, rungs, thick } = ladderPose(direction, fallen)
  const cut = ([a, b]: [Spot3, Spot3], i: number): [Spot3, Spot3] => {
    const [from, to] = [i / 5, (i + 1) / 5].map((t): Spot3 => [
      lerp(a[0], b[0], t),
      lerp(a[1], b[1], t),
      lerp(a[2], b[2], t),
    ])
    return [from, to]
  }
  const solid = ([a, b]: [Spot3, Spot3], px: number): Solid => {
    const range = (axis: number, base: number, pad: number): Range => [
      base + Math.min(a[axis], b[axis]) - pad,
      base + Math.max(a[axis], b[axis]) + pad,
    ]
    const [low, high] = range(2, z, px / 2)
    const [[x0, y0], [x1, y1]] = [a, b].map((s) => project(p.x + s[0], p.y + s[1], z + s[2]))
    const by = px / 2 / Math.max(0.01, Math.hypot(x1 - x0, y1 - y0))
    const [dx, dy] = [(y0 - y1) * by, (x1 - x0) * by]
    return {
      name: 'ladder',
      u: range(0, p.x, px / 2 / CELL),
      v: range(1, p.y, px / 2 / CELL),
      z: [Math.max(z, low), high],
      shape: () => [
        [
          [x0 - dx, y0 - dy],
          [x1 - dx, y1 - dy],
          [x1 + dx, y1 + dy],
          [x0 + dx, y0 + dy],
        ],
      ],
      at,
    }
  }
  return [
    ...rails.flatMap((rail) => [0, 1, 2, 3, 4].map((i) => solid(cut(rail, i), thick.rail))),
    ...rungs.map((rung) => solid(rung, thick.rung)),
  ]
}

// 막대 조각, 길이 쪽은 그리는 칸 안쪽 범위
const barSolid = ({ pull, x, y, lift, turn }: Drag, piece: BarPiece, z: number): Solid => {
  if (pull.kind !== 'bar') throw new Error('막대가 아님')
  const { cell } = pull
  const flat = AIM[pull.from.dir].u !== 0
  const ends = barCells(pull.from).map((c) => (flat ? c.x - cell.x : c.y - cell.y))
  const [lo, hi] = [Math.min(...ends) - BAR.reach, Math.max(...ends) + BAR.reach]
  const half = BAR.base.width / 2
  const spot = (long: number, wide: number) => {
    const p = spin(flat ? { x: long, y: wide } : { x: wide, y: long }, turn)
    return [x + p.x, y + p.y]
  }
  const row = [piece.cell.x, piece.cell.y].map((n, axis) =>
    (axis === 0) === flat ? [n - 0.5, n + 0.5] : [-99, 99],
  )
  const [[u0, u1], [v0, v1]] = row
  const list = clipTo(
    [spot(lo, -half), spot(hi, -half), spot(hi, half), spot(lo, half)],
    [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ],
  )
  const range = (axis: number): Range => [
    Math.min(...list.map((p) => p[axis])),
    Math.max(...list.map((p) => p[axis])),
  ]
  return {
    name: 'bar',
    u: range(0),
    v: range(1),
    z: [z + lift, z + lift + BAR_HEIGHT],
    shape: () => piece.faces.map((f) => f.points.split(' ').map((p) => p.split(',').map(Number))),
  }
}

const project = (u: number, v: number, z: number) => [
  ((u - v) * TILE.width) / 2,
  ((u + v) * TILE.height) / 2 - z,
]

const shapeOf = (paints: HookPaint[], at: Point, level: number) => {
  const [x0, y0] = project(at.x, at.y, level)
  return paints.flatMap(({ d }) =>
    d
      .split('M')
      .slice(1)
      .map((path) =>
        [...path.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [
          Number(x) + x0,
          Number(y) + y0,
        ]),
      ),
  )
}

const partSolid = (
  part: Exclude<HookPart, { kind: 'ladder' }>,
  at: Point,
  level: number,
): Solid => {
  const shape = () => {
    const paints = hookPaint(part)
    return shapeOf(part.kind === 'chain' ? paints.slice(0, 1) : paints, at, level)
  }
  const place = (
    name: string,
    u: number[],
    v: number[],
    z: number[],
    thick = 0,
    dz = thick,
  ): Solid => ({
    name,
    u: [at.x + Math.min(...u) - thick / CELL, at.x + Math.max(...u) + thick / CELL],
    v: [at.y + Math.min(...v) - thick / CELL, at.y + Math.max(...v) + thick / CELL],
    z: [level + Math.min(...z) - dz, level + Math.max(...z) + dz],
    shape,
  })
  if (part.kind === 'shadow') {
    const [u, v] = [0, 1].map((axis) => part.spots.map((p) => p[axis]))
    return place('shadow', u, v, [-part.sink])
  }
  if (part.kind === 'chain') {
    const [a, b] = [part.from, part.to]
    return place('chain', [a[0], b[0]], [a[1], b[1]], [a[2], b[2]], HOOK.chain)
  }
  if (part.kind === 'hole') {
    const [u, v, z] = part.at
    return place('hole', [u], [v], [z], 1, HOOK.pierced)
  }
  const { angle, tilt, fly, span = [-Infinity, Infinity] } = part.pose
  const { ahead, height } = hookBounds(tilt, fly)
  const [cos, sin] = [Math.cos, Math.sin].map((f) => f((angle * Math.PI) / 180))
  const [rear, tip] = [Math.max(ahead[0], span[0]), Math.min(ahead[1], span[1])].map(
    (px) => px / CELL,
  )
  const list = part.kind === 'mark' ? [tip, tip] : [rear, tip]
  return place(
    part.kind,
    list.map((s) => part.at[0] + s * cos),
    list.map((s) => part.at[1] + s * sin),
    height.map((h) => part.at[2] + h),
    2.5,
    0,
  )
}

type Move = Pick<ReturnType<typeof hookShot>, 'prev' | 'game' | 'events'>

// Board와 같은 차례로 그 순간 그리는 것들, t는 수의 진행도
const drawnAt = ({ prev, game, events }: Move, t: number): Solid[] => {
  const swampSeconds = swampTime(prev, game)
  const vines = vineLooks(game)
  const scene = sceneFrame({
    game,
    prevGame: prev,
    events,
    prevEvents: [],
    t,
    chain: NO_CHAIN,
    restarting: false,
    swampSeconds,
    trams: [],
    filled: [],
    lanes: pullLanes(game.stage),
  })
  const { hook, hooks, cube } = scene
  const [at] = hooks
  const fillingKeys = hook?.filling ?? ''
  const railDirs = new Map()
  const bareKeys = [barKeys(scene.bar), hook?.bare].join(' ')
  const cells = boardCells(game.heights, prev.heights, railDirs, vines, fillingKeys, bareKeys)
  const lookOf = cellLook({
    stage: game.stage,
    game,
    events,
    t,
    swampSeconds,
    fillingKeys,
    railDirs,
    scene,
    ambient: null,
  })
  const base = game.heights[at.y][at.x] * TILE.layer
  const drag = (kind: string, to?: Point) =>
    hook!.drags.find(
      ({ pull }) => pull.kind === kind && (!to || (pull.kind !== 'bar' && same(pull.to, to))),
    )!
  const moved = (kind: keyof typeof SIZE, to: Point) => {
    const { x, y, lift } = drag(kind, to)
    return itemSolid(kind, { x, y }, base + lift, to)
  }
  const stand = (): Solid =>
    partSolid(
      {
        kind: 'hook',
        lit: at,
        at: [HOOK.post.u, HOOK.post.v, HOOK.post.top],
        pose: { angle: HOOK.stand, tilt: 0, fly: 0 },
      },
      at,
      base,
    )
  const post: Point = { x: at.x + HOOK.post.u, y: at.y + HOOK.post.v }
  const { u } = AIM[cube.direction]
  const near = ({ x, y }: Point) => Math.abs(u === 0 ? x - at.x : y - at.y) <= 3

  return drawOrderOf(cells, scene, game.heights).flatMap((cell) => {
    const { p } = cell
    if (!near(p)) return []
    const { look, over } = lookOf(cell)
    const z = look.h * TILE.layer
    const seat = hook?.drags.find(({ pull }) => pull.kind === 'ladder')?.pull.to as Point
    const parts = (list: HookPart[] = []) =>
      list.flatMap((part) =>
        part.kind === 'ladder'
          ? ladderSolids(part.lit, project(part.lit.x, part.lit.y, 0)[1] - part.y, part, seat)
          : partSolid(part, at, base),
      )
    const leaning = leaningOf(look.ladder.leaning)
    const leaned = (list: typeof leaning) =>
      list.flatMap(({ direction }) => ladderSolids(p, z, { direction, fallen: 0 }, p))
    const { on, out, behind } = look.hook
    const turn = Math.abs(Math.cos(cube.angle)) + Math.abs(Math.sin(cube.angle))
    const wide = (axis: 'u' | 'v') => (CUBE / 2) * (AIM[cube.direction][axis] === 0 ? 1 : turn)
    const slots: Record<(typeof SLOT_ORDER)[number], Solid[]> = {
      floor:
        cell.pit || cell.bare || look.hidden
          ? []
          : [{ ...block('floor', p, 0.5, [-TILE.lip, z]), at: p }],
      plate: on ? [block('plate', p, HOOK.plate, [z, z + HOOK.plateTop])] : [],
      behind: on && !out && behind ? [stand()] : [],
      still: [
        ...(look.box ? [itemSolid('box', p, z)] : []),
        ...(look.keg.on ? [itemSolid('keg', p, z)] : []),
        ...(look.skull.on ? [itemSolid('skull', p, z)] : []),
        ...(look.ladder.flat > 0 ? ladderSolids(p, z, { direction: 'right', fallen: 1 }, p) : []),
        ...(look.ladder.across > 0 ? ladderSolids(p, z, { direction: 'down', fallen: 1 }, p) : []),
        ...leaned(leaning),
      ],
      under: parts(over.hook?.under),
      bar: over.bars.map(({ piece }) => barSolid(drag('bar'), piece, base)),
      box: over.drawBoxes.map((frame) => moved('box', frame.to)),
      keg: over.kegs.map((frame) => moved('keg', frame.to)),
      skull: over.skulls.map((frame) => moved('skull', frame.to)),
      cube: over.drawCube
        ? [
            {
              name: 'cube',
              u: [cube.x - wide('u'), cube.x + wide('u')],
              v: [cube.y - wide('v'), cube.y + wide('v')],
              z: [cube.level * TILE.layer, (cube.level + turn) * TILE.layer],
            },
          ]
        : [],
      post: out ? [block('post', post, HOOK.post.half, [base, base + HOOK.post.top])] : [],
      over: parts(over.hook?.over),
      leaned: over.drawCube || over.hook ? leaned(leaning.filter((l) => isFront(l.direction))) : [],
      standing: on && !out && !behind ? [stand()] : [],
    }
    return SLOT_ORDER.flatMap((slot) => slots[slot])
  })
}

const outlineOf = ({ u, v, z, shape }: Solid) =>
  shape?.() ?? [
    [
      project(u[0], v[0], z[1]),
      project(u[1], v[0], z[1]),
      project(u[1], v[0], z[0]),
      project(u[1], v[1], z[0]),
      project(u[0], v[1], z[0]),
      project(u[0], v[1], z[1]),
    ],
  ]

const areaOf = (list: number[][]) =>
  list.reduce((sum, [x0, y0], i) => {
    const [x1, y1] = list[(i + 1) % list.length]
    return sum + (x0 * y1 - x1 * y0) / 2
  }, 0)

// 볼록한 convex 안에 든 모양
const clipTo = (list: number[][], convex: number[][]) => {
  const turn = Math.sign(areaOf(convex))
  return convex.reduce((left, [x0, y0], i) => {
    const [x1, y1] = convex[(i + 1) % convex.length]
    const side = ([x, y]: number[]) => turn * ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0))
    return left.flatMap((p, k) => {
      const q = left[(k + 1) % left.length]
      const [a, b] = [side(p), side(q)]
      const cross = a >= 0 !== b >= 0 ? [p.map((n, axis) => n + ((q[axis] - n) * a) / (a - b))] : []
      return a >= 0 ? [p, ...cross] : cross
    })
  }, list)
}

const areaIn = (list: number[][], convex: number[][]) => Math.abs(areaOf(clipTo(list, convex)))

const coveredArea = (a: Solid, b: Solid) => {
  const [thin, wide] = a.name === 'hook' ? [a, b] : [b, a]
  return Math.max(...outlineOf(thin).flatMap((p) => outlineOf(wide).map((q) => areaIn(p, q))))
}

// 화면에서 0.5px 넘게 겹치는지, 가로와 두 빗변 방향 폭
const isOver = (a: Solid, b: Solid) => {
  const w = TILE.width / 2
  const shares = (a0: number, a1: number, b0: number, b1: number) =>
    Math.min(a1, b1) - Math.max(a0, b0) > 0.5
  const slant = (p: Range, q: Range) =>
    shares(p[0] * w - a.z[1], p[1] * w - a.z[0], q[0] * w - b.z[1], q[1] * w - b.z[0])
  return (
    shares(
      (a.u[0] - a.v[1]) * w,
      (a.u[1] - a.v[0]) * w,
      (b.u[0] - b.v[1]) * w,
      (b.u[1] - b.v[0]) * w,
    ) &&
    slant(a.u, b.u) &&
    slant(a.v, b.v)
  )
}

// 한 축이라도 a가 화면 안쪽으로 갈리는지, 박힌 끝과 쇠판 두께만큼은 닿은 것으로 보는 여유
const isBehind = (a: Solid, b: Solid) =>
  a.u[1] <= b.u[0] + 0.03 || a.v[1] <= b.v[0] + 0.03 || a.z[1] <= b.z[0] + HOOK.plateTop

// 서로의 차례를 그림이 정한 것끼리, 칸 윗면들과 사다리 한 벌
const isOneBody = (a: Solid, b: Solid) =>
  a.name === b.name && (a.name === 'floor' || a.name === 'ladder')

// 화면 뒤쪽인데 나중에 그린 쌍
const wrongPairs = (drawn: Solid[]) =>
  drawn.flatMap((b, j) =>
    drawn.slice(0, j).flatMap((a) => {
      if (isOneBody(a, b)) return []
      if (!isOver(a, b) || !isBehind(b, a) || isBehind(a, b)) return []
      const area = coveredArea(a, b)
      const spot = (s: Solid) => `${s.name}(${[...s.u, ...s.v, ...s.z].map((n) => n.toFixed(2))})`
      return area > 0.5 ? [`${spot(a)} < ${spot(b)} area ${area.toFixed(1)}`] : []
    }),
  )

// 앞 장면과 차례가 뒤집혔는데 두 장면 모두에서 겹쳐 보이는 쌍
const flippedPairs = (before: Solid[], after: Solid[]) => {
  const keyed = (list: Solid[]) => {
    const seen = new Map<string, number>()
    return list.map((solid) => {
      const name = `${solid.name} ${solid.at ? `${solid.at.x}-${solid.at.y}` : ''}`
      const n = seen.get(name) ?? 0
      seen.set(name, n + 1)
      return { solid, key: `${name}#${n}` }
    })
  }
  const later = new Map(keyed(after).map(({ solid, key }, i) => [key, { solid, i }]))
  const list = keyed(before).flatMap(({ solid, key }) => {
    const next = later.get(key)
    return next ? [{ solid, key, next }] : []
  })
  return list.flatMap((b, j) =>
    list.slice(0, j).flatMap((a) => {
      if (a.next.i < b.next.i || isOneBody(a.solid, b.solid)) return []
      const covered = (p: Solid, q: Solid) => (isOver(p, q) ? coveredArea(p, q) : 0)
      const area = Math.min(covered(a.solid, b.solid), covered(a.next.solid, b.next.solid))
      return area > 0.5 ? [`${a.key} <> ${b.key} area ${area.toFixed(1)}`] : []
    }),
  )
}

describe('앞뒤 차례', () => {
  const bar = (
    direction: Direction,
    across: boolean,
    n = 4,
    sides = [-1, 1],
  ): GameState['bars'][number] => {
    const { u, v } = AIM[direction]
    const [first, last] = across
      ? sides.map((side) => onLine(direction, n, side))
      : [onLine(direction, n), onLine(direction, n + 2)]
    const from = { x: Math.min(first.x, last.x), y: Math.min(first.y, last.y) }
    const flat = across ? u === 0 : v === 0
    const length = across ? sides[1] - sides[0] + 1 : 3
    return { ...from, dir: flat ? 'right' : 'down', length, level: 0, heat: null }
  }
  const keg = (p: Point) => ({ ...p, fuse: false, lit: 0 })
  // 줄 앞 n칸에서 앞벽(0)이나 옆벽(1, -1)에 기댄 사다리
  const leant = (d: Direction, n: number, side: 0 | 1 | -1) => {
    const { u, v } = AIM[d]
    const wall = DIRECTIONS.find((w) => AIM[w].u === v * side && AIM[w].v === u * side)
    return { leaningLadders: [{ ...onLine(d, n), direction: wall ?? d }] }
  }
  interface Case {
    state: Partial<GameState>
    line?: Record<number, number> // 줄에서 바닥과 높이가 다른 칸
    base?: number
    pierce?: boolean
  }
  const CASES: Record<string, (d: Direction, side: 1 | -1) => Case> = {
    상자: (d) => ({ state: { boxes: [onLine(d, 4)] } }),
    해골: (d) => ({ state: { skulls: [onLine(d, 4)] } }),
    화약통: (d) => ({ state: { kegs: [keg(onLine(d, 4))] } }),
    '길게 누운 막대': (d) => ({ state: { bars: [bar(d, false)] } }),
    '가로 누운 막대': (d) => ({ state: { bars: [bar(d, true)] } }),
    '한쪽 끝이 꽂힌 막대': (d) => ({ state: { bars: [bar(d, true, 4, [0, 1])] } }),
    '반대쪽 끝이 꽂힌 막대': (d) => ({ state: { bars: [bar(d, true, 4, [-1, 0])] } }),
    '한쪽 끝이 꽂힌 긴 막대': (d) => ({ state: { bars: [bar(d, true, 5, [0, 2])] } }),
    '반대쪽 끝이 꽂힌 긴 막대': (d) => ({ state: { bars: [bar(d, true, 5, [-2, 0])] } }),
    사다리: (d) => ({ state: { ladders: [onLine(d, 4)] } }),
    '바로 앞 사다리': (d) => ({ state: { ladders: [onLine(d, 1)] } }),
    '구덩이 너머 사다리': (d) => ({
      state: { ladders: [onLine(d, 4)] },
      line: { 2: -1, 3: -1 },
    }),
    '낮은 칸에 떨어지는 사다리': (d) => ({
      state: { ladders: [onLine(d, 3)] },
      line: { 1: 0 },
      base: 1,
    }),
    '옆벽에 기댄 사다리': (d, side) => ({ state: leant(d, 4, side) }),
    '두 칸 앞 옆벽에 기댄 사다리': (d, side) => ({ state: leant(d, 2, side) }),
    '못 끌려오는 옆벽 사다리': (d, side) => ({
      state: leant(d, 4, side),
      line: { 1: -1, 2: -1, 3: -1 },
    }),
    '옆벽에서 낮은 칸에 떨어지는 사다리': (d, side) => ({
      state: leant(d, 4, side),
      line: { 1: 0 },
      base: 1,
    }),
    '앞벽에 기댄 사다리': (d) => ({ state: leant(d, 4, 0), line: { 5: 1 } }),
    '두 칸 앞 앞벽에 기댄 사다리': (d) => ({ state: leant(d, 2, 0), line: { 3: 1 } }),
    '못 끌려오는 앞벽 사다리': (d) => ({
      state: leant(d, 4, 0),
      line: { 1: -1, 2: -1, 3: -1, 5: 1 },
    }),
    '바로 앞 앞벽에 기댄 사다리': (d) => ({ state: leant(d, 1, 0), line: { 2: 1 } }),
    '낮은 칸 앞벽 사다리를 지나는 사슬': (d) => ({
      state: { boxes: [onLine(d, 4)], ...leant(d, 2, 0) },
      line: { 2: 0 },
      base: 1,
    }),
    '낮은 칸 옆벽 사다리를 지나는 사슬': (d, side) => ({
      state: { boxes: [onLine(d, 4)], ...leant(d, 2, side === 1 ? -1 : 1) },
      line: { 2: 0 },
      base: 1,
    }),
    '바로 앞 상자': (d) => ({ state: { boxes: [onLine(d, 1)] } }),
    '바로 앞 화약통': (d) => ({ state: { kegs: [keg(onLine(d, 1))] } }),
    '바로 앞 막대': (d) => ({ state: { bars: [bar(d, true, 1)] } }),
    '구덩이를 메우는 상자': (d) => ({ state: { boxes: [onLine(d, 3)] }, line: { 1: -1 } }),
    '구덩이를 넘는 상자': (d) => ({ state: { boxes: [onLine(d, 4)] }, line: { 2: -1, 3: -1 } }),
    '낮은 칸에 떨어지는 해골': (d) => ({
      state: { skulls: [onLine(d, 3)] },
      line: { 1: 0 },
      base: 1,
    }),
    벽: () => ({ state: {}, line: { 4: 2 } }),
    '바로 앞 벽': () => ({ state: {}, line: { 1: 1 } }),
    빈손: () => ({ state: {} }),
    '빈손 한 칸': () => ({ state: {}, line: { 2: -1, 3: -1, 4: -1, 5: -1, 6: -1 } }),
    '꿰인 셋': (d) => ({
      state: { boxes: [onLine(d, 2)], skulls: [onLine(d, 4)], kegs: [keg(onLine(d, 6))] },
      pierce: true,
    }),
    '막대를 끼워 꿰인 셋': (d) => ({
      state: { boxes: [onLine(d, 2)], bars: [bar(d, true)], skulls: [onLine(d, 6)] },
      pierce: true,
    }),
    '구덩이 둘을 메우는 셋': (d) => ({
      state: { boxes: [2, 4, 6].map((n) => onLine(d, n)) },
      line: { 1: -1, 3: -1 },
      pierce: true,
    }),
    '붙어 선 채 꿰인 둘': (d) => ({
      state: { boxes: [3, 4].map((n) => onLine(d, n)) },
      line: { 1: -1, 2: -1 },
      pierce: true,
    }),
    '벽 앞에서 꿰인 둘': (d) => ({
      state: { boxes: [2, 4].map((n) => onLine(d, n)) },
      line: { 5: 1 },
      pierce: true,
    }),
    '꿰여 낮은 칸에 떨어지는 셋': (d) => ({
      state: { skulls: [onLine(d, 3)], kegs: [keg(onLine(d, 4))], boxes: [onLine(d, 6)] },
      line: { 1: 0, 2: 0 },
      base: 1,
      pierce: true,
    }),
  }

  // 줄 한쪽에 높은 칸, 다른 쪽에 상자가 늘어선 판, 가로 누운 막대는 그만큼 비킨 줄
  const walled = (direction: Direction, name: string, side: 1 | -1) => {
    const { state, line = {}, base = 0, pierce } = CASES[name](direction, side)
    const { u, v } = AIM[direction]
    const beside = (state.bars ?? []).flatMap(barCells).map((p) => (p.x - 6) * v + (p.y - 6) * u)
    const away = 1 + Math.max(0, ...beside.map(Math.abs))
    const row = Array.from({ length: 8 }, (_, i) => i - 1)
    const floors = new Map(
      [
        ...row.flatMap((n) =>
          [-3, -2, -1, 0, 1, 2, 3].map((s) => [onLine(direction, n, s), base] as const),
        ),
        ...row.map(
          (n) => [onLine(direction, n, side * away), base + 1 + (Math.abs(n) % 2)] as const,
        ),
        ...Object.entries(line).map(([n, h]) => [onLine(direction, Number(n)), h] as const),
      ].map(([p, h]) => [`${p.x}-${p.y}`, h]),
    )
    return hookShot(
      direction,
      {
        ...state,
        boxes: [...(state.boxes ?? []), ...row.map((n) => onLine(direction, n, -side * away))],
      },
      {
        heights: HOOK_STAGE.heights.map((cells, y) =>
          cells.map((_, x) => floors.get(`${x}-${y}`) ?? -1),
        ),
        ...(pierce && { rules: { pierce } }),
      },
    )
  }

  const framesOf = (moved: Move, count: number) =>
    Array.from({ length: count }, (_, i) => drawnAt(moved, i / count))

  it.each(
    DIRECTIONS.flatMap((d) =>
      Object.keys(CASES).flatMap((name) =>
        ([1, -1] as const).map((side) => [d, name, side] as const),
      ),
    ),
  )('%s %s 높은 칸이 %s쪽인 줄에서 내내 화면 뒤쪽 것이 먼저다', (direction, name, side) => {
    const frames = framesOf(walled(direction, name, side), 40)

    // 낮은 칸에서 올라온 사다리 꼭대기를 갈고리 끝이 스치는 1px은 제외
    expect(
      frames.flatMap(wrongPairs).filter((pair) => !/^ladder.* < hook.* area 0\./.test(pair)),
    ).toEqual([])
  })

  it.each(
    DIRECTIONS.flatMap((d) =>
      ['길게 누운 막대', '가로 누운 막대', '바로 앞 막대'].map((name) => [d, name] as const),
    ),
  )('%s %s 낮은 갈고리가 나가고 돌아오는 동안도 같다', (direction, name) => {
    const moved = walled(direction, name, 1)
    const { start, hit, free, end } = hookShotOf(moved.events)!.times
    const frames = [
      [start, hit],
      [free, end],
    ].flatMap(([from, to]) =>
      Array.from({ length: 30 }, (_, i) =>
        drawnAt(moved, lerp(from, to, i / 30) / durationOf(moved.events)),
      ),
    )

    expect(frames.flatMap(wrongPairs)).toEqual([])
  })

  it.each(
    DIRECTIONS.flatMap((d) =>
      [
        '상자',
        '한쪽 끝이 꽂힌 막대',
        '반대쪽 끝이 꽂힌 막대',
        '사다리',
        '바로 앞 사다리',
        '구덩이 너머 사다리',
        '옆벽에 기댄 사다리',
        '못 끌려오는 옆벽 사다리',
        '앞벽에 기댄 사다리',
        '두 칸 앞 앞벽에 기댄 사다리',
        '못 끌려오는 앞벽 사다리',
        '바로 앞 앞벽에 기댄 사다리',
        '바로 앞 상자',
        '벽',
        '바로 앞 벽',
        '빈손',
        '빈손 한 칸',
      ].map((name) => [d, name] as const),
    ),
  )('%s %s 그리는 칸과 차례가 바뀌는 순간에는 겹쳐 보이지 않는다', (direction, name) => {
    const shotOf = walled(direction, name, direction === 'left' || direction === 'down' ? 1 : -1)
    const frames = framesOf(shotOf, Math.ceil(durationOf(shotOf.events) * 60))
    const flips = frames.slice(1).flatMap((after, i) => flippedPairs(frames[i], after))

    // 선 갈고리 끝이 오른쪽 뒤 벽 모서리에 걸친 1px 띠는 제외
    expect(flips.filter((pair) => !/^hook #0 <> floor 7-5#0 area [0-4]\./.test(pair))).toEqual([])
  })

  it.each(DIRECTIONS.flatMap((d) => ([0, 1] as const).map((wall) => [d, wall] as const)))(
    '%s 갈고리 칸에서 앞 칸 높이가 %s일 때 나가거나 막히는 큐브와 선 갈고리도 같다',
    (direction, wall) => {
      const stage = { ...HOOK_STAGE, ...carved(direction, { 1: wall }) }
      const prev = { ...createState(stage), player: { x: 6, y: 6 } }
      const { state: game, events } = move(prev, direction)
      const frames = framesOf({ prev, game, events }, 40)

      expect(frames.flatMap(wrongPairs)).toEqual([])
      expect(frames.slice(1).flatMap((after, i) => flippedPairs(frames[i], after))).toEqual([])
    },
  )
})
