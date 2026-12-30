import { describe, expect, it } from 'vitest'

import {
  HOOK,
  HOOK_PLATE,
  HOOK_POST,
  HOOK_STAND,
  type HookPaint,
  type HookPose,
  type Spot3,
  chainLength,
  chainShape,
  hookBounds,
  hookMark,
  hookPaint,
  hookShape,
} from './hookView'

const STAND: HookPose = { angle: -45, tilt: 0, fly: 0 }
const FLY: HookPose = { angle: 0, tilt: 25, fly: 1 }

const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])

const all = (pieces: HookPaint[]) => pieces.flatMap((piece) => points(piece.d))

const range = (list: number[]) => [Math.min(...list), Math.max(...list)]

const rounded = (list: number[]) => list.map((n) => Math.round(n * 100) / 100)

const IRON = 'var(--color-hook)'
const LEFT = `color-mix(in srgb, ${IRON}, black 24%)`
const RIGHT = `color-mix(in srgb, ${IRON}, black 9%)`

describe('hookBounds', () => {
  it.each([
    ['서 있을 때', 0, 0, [-2, 16.19], [0, 21.54]],
    ['날 때', 25, 1, [-8.15, 10.32], [-1.11, 25.61]],
    ['박혔을 때', 62, 1, [-18.28, 2.8], [-2.32, 22.72]],
    ['뒤로 누웠을 때', 90, 1, [-23.17, 0], [-2.62, 17.43]],
  ])('%s 시안 크기 그대로다', (_, tilt, fly, ahead, height) => {
    const bounds = hookBounds(tilt, fly)

    expect(rounded(bounds.ahead)).toEqual(ahead)
    expect(rounded(bounds.height)).toEqual(height)
  })
})

describe('hookShape', () => {
  it('서 있을 때는 받침에서 오른쪽으로 넓고 앞면이 왼쪽 면과 오른쪽 면의 가운데 밝기다', () => {
    const pieces = hookShape(STAND)
    const [left, right] = range(all(pieces).map(([x]) => x))

    expect(left).toBeGreaterThan(-3.2)
    expect(right).toBeLessThan(17.4)
    expect(pieces.map((p) => p.tone)).toContain(`color-mix(in srgb, ${RIGHT}, ${LEFT} 50%)`)
  })

  it.each([
    ['right', 0, LEFT],
    ['up', -90, RIGHT],
    ['left', -180, LEFT],
    ['down', 90, RIGHT],
  ])('%s로 날 때 앞면은 그 면이 보는 쪽 색이고 붉은 끝만 다른 색이다', (_, angle, tone) => {
    const tones = hookShape({ ...FLY, angle }).map((p) => p.tone)
    const rust = tone === LEFT ? '-left' : '-right'

    expect(tones.at(-2)).toBe(tone)
    expect(tones.at(-1)).toBe(`var(--color-hook-rust${rust})`)
  })

  it.each([-45, -90, 0, -180, 90, 30, -120])('앞면 1px은 %s도로 돌아도 화면 1px이다', (angle) => {
    // 앞면 첫 점과 끝 점은 자루 밑 왼쪽과 오른쪽 모서리
    const cap = points(hookShape({ angle, tilt: 0, fly: 0 }).at(-2)?.d ?? '')
    const ends = [cap[0], cap[cap.length - 1]]
    const [a, b] = ends.sort(([ax], [bx]) => ax - bx)

    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(4, 1)
  })

  it('밑동 자리만큼 그대로 옮겨 그린다', () => {
    const [near, far] = [hookShape(FLY), hookShape(FLY, [1, 0.5, 9])].map(all)

    far.forEach(([x, y], i) => {
      expect(x - near[i][0]).toBeCloseTo(26, 1)
      expect(y - near[i][1]).toBeCloseTo(30, 1)
    })
  })

  it('범위 밖은 그리지 않는다', () => {
    // 뒤로 깊이가 없는 앞면만 견줌, 화면 x는 앞쪽 1px마다 0.89px
    const face = (span?: [number, number]) =>
      points(hookShape({ angle: 0, tilt: 0, fly: 1, span }).at(0)?.d ?? '')
    const reach = Math.max(...face([-Infinity, 5]).map(([x]) => x))

    expect(reach).toBeLessThan(5 * 0.9 + 2.3)
    expect(hookShape({ ...FLY, span: [40, 60] })).toEqual([])
  })

  it.each([
    ['right', 0],
    ['up', -90],
    ['left', -180],
    ['down', 90],
  ])('%s로 옮겨 가는 동안 면이 툭 바뀌지 않고 이어진다', (_, angle) => {
    const at = (t: number) => hookShape({ angle: -45 + (angle + 45) * t, tilt: 25 * t, fly: t })
    const box = (t: number) => {
      const list = all(at(t))
      return [...range(list.map(([x]) => x)), ...range(list.map(([, y]) => y))]
    }

    for (let i = 0; i < 40; i++) {
      const [a, b] = [box(i / 40), box((i + 1) / 40)]
      a.forEach((v, k) => expect(Math.abs(v - b[k])).toBeLessThan(1.6))
    }
  })
})

describe('hookMark', () => {
  it('면이 끝을 자르는 자리만 둘레 1px 넓게 두른다', () => {
    const at = hookBounds(62, 1).ahead[1] - HOOK.bite
    const list = points(hookMark(-180, 62, at))
    const [left, right] = range(list.map(([x]) => x))

    expect(list).toHaveLength(4)
    expect(right - left).toBeGreaterThan(2)
    expect(right - left).toBeLessThan(6)
  })
})

describe('chainShape', () => {
  it.each([
    ['가로', [0.5, -0.5, 8], 1],
    ['세로', [0, 0, 60], 0],
  ] as const)('%s로 놓여도 두께는 3.2px이고 아랫단은 짙은 줄이다', (_, to, axis) => {
    const { band, low } = chainShape({ from: [0, 0, 8], to: [...to], left: 0 })
    const width = (d: string) => {
      const [lo, hi] = range(points(d).map((p) => p[axis]))
      return Math.round((hi - lo) * 100) / 100
    }

    expect([band, low].map(width)).toEqual([3.2, 0.8])
  })

  it('마디는 갈고리 쪽 끝에서 세어 사슬이 길어져도 갈고리를 따라간다', () => {
    const links = (to: number) =>
      chainShape({ from: [0, 0, 8], to: [to, 0, 8], left: 0 }).links.map((d) =>
        points(d)
          .map(([x]) => x - to * 52)
          .filter((x) => x > -50),
      )

    links(2.03).forEach((list, i) =>
      list.forEach((x, k) => expect(x).toBeCloseTo(links(1.5)[i][k], 1)),
    )
  })

  it('칸 변에서 나눈 두 조각의 마디가 한 줄로 이어진다', () => {
    const [a, b, c]: Spot3[] = [0.5, 1.5, 2].map((s) => [s, -s, 8])
    const whole = chainShape({ from: a, to: c, left: 0 }).links
    const cut = [
      chainShape({ from: a, to: b, left: chainLength(b, c) }),
      chainShape({ from: b, to: c, left: 0 }),
    ]
    const xs = (d: string) => [...new Set(points(d).map(([x]) => x))].sort((p, q) => p - q)

    whole.forEach((d, i) => {
      const joined = [...new Set(cut.flatMap((part) => xs(part.links[i])))].sort((p, q) => p - q)
      expect(joined.filter((x) => x !== 156)).toEqual(xs(d))
    })
  })
})

describe('멈춘 갈고리', () => {
  const tones = (paints: HookPaint[]) => paints.map((p) => p.tone)

  it('쇠판은 0.8칸 폭에 1.5px 두께이고 가운데에 구멍이 있다', () => {
    const plate = all(HOOK_PLATE.slice(0, 3))

    expect(range(plate.map(([x]) => x))).toEqual([-41.6, 41.6])
    expect(range(plate.map(([, y]) => y))).toEqual([-22.3, 20.8])
    expect(tones(HOOK_PLATE).at(-1)).toBe('var(--color-hook-hole)')
  })

  it('서 있는 동안에는 사슬을 그리지 않는다', () => {
    expect(tones([...HOOK_PLATE, ...HOOK_STAND]).filter((tone) => tone.includes('chain'))).toEqual(
      [],
    )
  })

  it('갈고리가 빠진 받침은 윗면에 구멍이 보인다', () => {
    expect(tones(HOOK_POST).at(-1)).toBe('var(--color-hook-hole)')
    expect(range(points(HOOK_POST[3].d).map(([, y]) => y))[1]).toBeLessThan(-5.5 + 2)
  })
})

describe('hookPaint', () => {
  it('자국은 밑동에서 그 면까지 자리에 짙은 색으로 그린다', () => {
    const face = hookBounds(62, 1).ahead[1] - HOOK.bite
    const pose: HookPose = { angle: -180, tilt: 62, fly: 1, span: [-Infinity, face] }
    const [mark] = hookPaint({ kind: 'mark', at: [-1, 0, 9], pose })

    expect(mark).toEqual({
      d: hookMark(-180, 62, face, [-1, 0, 9]),
      tone: 'var(--color-hook-mark)',
    })
  })

  it.each([0, -90, 90, -180])('구멍은 %s도 쪽 면에 누워 사슬 굵기를 두른다', (angle) => {
    const [hole] = hookPaint({ kind: 'hole', at: [1, 0, 15], angle })
    const [chain] = hookPaint({ kind: 'chain', from: [0, 0, 15], to: [1, 0, 15], left: 0 })
    const list = points(hole.d)
    const [xs, ys] = [0, 1].map((axis) => range(list.map((p) => p[axis])))
    const thick = range(points(chain.d).map(([, y]) => y))

    expect(rounded([(xs[0] + xs[1]) / 2, (ys[0] + ys[1]) / 2])).toEqual([52, 11])
    expect(ys[1] - ys[0]).toBeLessThan(thick[1] - thick[0])
    expect(xs[1] - xs[0]).toBeGreaterThan(HOOK.chain * 2)
  })

  it('그림자는 내려앉은 바닥에 붙는다', () => {
    const spots: [number, number][] = [
      [1, 0],
      [2, 0],
      [2, 1],
      [1, 1],
    ]
    const [shadow] = hookPaint({ kind: 'shadow', spots, sink: 4, opacity: 0.2 })

    expect(range(points(shadow.d).map(([, y]) => y))).toEqual([30, 82])
  })
})
