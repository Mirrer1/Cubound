import { describe, expect, it } from 'vitest'

import { EYE, SIGHT, SIGHT_RAMPS, eyeBall, eyePlate, irisPaints } from './eyeView'
import type { HookPaint } from './hookView'

const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])

const box = (paints: HookPaint[]) => {
  const all = paints.flatMap((paint) => points(paint.d))
  const [xs, ys] = [all.map(([x]) => x), all.map(([, y]) => y)]
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  }
}

const RIM = 'var(--color-eye-rim)'
const PUPIL = 'var(--color-eye-pupil)'

// 오른쪽 앞면과 왼쪽 앞면과 뒤쪽 두 면을 보는 각도
const [RIGHT, DOWN, LEFT, UP] = [-90, 0, 90, -180]

describe('eyeBall', () => {
  it('좌우가 같은 폭이고 바닥에서 떠 있다', () => {
    const { left, right, top, bottom } = box(eyeBall(DOWN))

    expect(right).toBeCloseTo(-left, 1)
    expect(right).toBeGreaterThan(20)
    expect(right).toBeLessThan(26)
    expect(top).toBeGreaterThan(-(EYE.low + EYE.height) - 13)
    expect(bottom).toBeLessThan(-EYE.low + 13)
  })

  it('면마다 해골 뼈색의 세 밝기를 쓴다', () => {
    const tones = eyeBall(DOWN).map((paint) => paint.tone)

    expect(tones).toContain('var(--color-skull-left)')
    expect(tones).toContain('var(--color-skull-right)')
    expect(tones.at(-1)).toBe('var(--color-skull)')
  })

  it('네 방향을 볼 때는 같은 그림이고 도는 동안 네모가 끊기지 않고 돌아간다', () => {
    const widths = Array.from({ length: 31 }, (_, i) => {
      const { left, right } = box(eyeBall(i * 3))
      expect(right).toBeCloseTo(-left, 1)
      return right
    })

    for (const angle of [RIGHT, LEFT, UP, 270]) expect(eyeBall(angle)).toBe(eyeBall(DOWN))
    // 모서리를 앞으로 둔 네모보다 좁은 면을 앞으로 둔 네모
    expect(widths[15]).toBeLessThan(widths[0] - 2)
    for (let i = 1; i <= 30; i += 1) expect(Math.abs(widths[i] - widths[i - 1])).toBeLessThan(1)
  })
})

describe('eyePlate', () => {
  it('선 바닥보다 두 단 짙은 판이고 가장 짙은 단을 넘지 않는다', () => {
    expect(eyePlate(1, DOWN)[2].tone).toBe('var(--color-floor-3-top)')
    expect(eyePlate(8, DOWN)[2].tone).toBe('var(--color-floor-8-top)')
  })
})

describe('irisPaints', () => {
  const middle = (paints: HookPaint[]) => {
    const { left, right } = box(paints.slice(1, 2))
    return (left + right) / 2
  }

  it.each([
    ['오른쪽 앞면', RIGHT, 0, 26],
    ['왼쪽 앞면', DOWN, -26, 0],
  ] as const)('%s을 볼 때 그 면 가운데에 놓인다', (_, angle, from, to) => {
    const { left, right, top, bottom } = box(irisPaints(angle, 0).slice(1, 2))

    expect(left).toBeGreaterThan(from)
    expect(right).toBeLessThan(to)
    expect(top).toBeGreaterThan(-(EYE.low + EYE.height) + 6)
    expect(bottom).toBeLessThan(-EYE.low + 13)
  })

  it('뒤쪽 두 면을 볼 때는 뜨나 감으나 보이지 않는다', () => {
    for (const angle of [LEFT, UP, 180, 45]) {
      for (const shut of [0, EYE.drowsy, 1]) expect(irisPaints(angle, shut)).toEqual([])
    }
  })

  it('도는 동안 한 눈이 앞면을 끊기지 않고 지나 뒤로 넘어간다', () => {
    const spots = Array.from({ length: 35 }, (_, i) => irisPaints(-130 + i * 5, 0)).map(middle)

    expect(spots[0]).toBeGreaterThan(17)
    expect(spots[34]).toBeLessThan(-17)
    for (let i = 1; i < 35; i += 1) {
      expect(spots[i]).toBeLessThan(spots[i - 1] + 1)
      expect(Math.abs(spots[i] - spots[i - 1])).toBeLessThan(3)
    }
  })

  it('감으면 금 하나만 남는다', () => {
    expect(irisPaints(RIGHT, 1).map((paint) => paint.tone)).toEqual([RIM])
  })

  it('어둠 1수 전 눈꺼풀은 동공을 조금 덮고 반 넘게 남긴다', () => {
    const pupil = (shut: number) => {
      const spots = points(irisPaints(RIGHT, shut).find((paint) => paint.tone === PUPIL)!.d)
      const cross = spots.map(([x, y], i) => {
        const [u, v] = spots[(i + 1) % spots.length]
        return x * v - u * y
      })
      return Math.abs(cross.reduce((sum, c) => sum + c, 0))
    }
    const left = pupil(EYE.drowsy) / pupil(0)

    expect(left).toBeGreaterThan(0.5)
    expect(left).toBeLessThan(0.95)
  })

  it('거의 다 감아도 빈 도형이 없다', () => {
    for (const shut of [0.9, 0.95, 0.99, 0.999]) {
      for (const { d } of irisPaints(DOWN, shut)) expect(points(d).length).toBeGreaterThan(0)
    }
  })

  it('감길수록 보이는 홍채가 끊김 없이 줄어든다', () => {
    const heights = [0, 0.2, 0.4, 0.6, 0.8, 0.99].map((shut) => {
      const { top, bottom } = box(irisPaints(DOWN, shut).slice(1, 2))
      return bottom - top
    })

    heights.slice(1).forEach((height, i) => {
      expect(height).toBeLessThan(heights[i])
      expect(heights[i] - height).toBeLessThan(6)
    })
  })
})

describe('SIGHT', () => {
  it('지나가는 칸은 변에서 변까지 한 조각이고 가운데로 갈수록 네 단 짙다', () => {
    const { stops } = SIGHT_RAMPS[0]
    const half = stops.slice(0, stops.length / 2)

    expect(SIGHT.x).toHaveLength(1)
    expect(SIGHT.x[0].tone).toBe('url(#sight-x)')
    expect(new Set(half.map(({ opacity }) => opacity)).size).toBe(5)
    expect(half.at(-1)?.opacity).toBeCloseTo(0.14, 2)
    for (const [i, { offset, opacity }] of half.entries()) {
      const mirror = stops[stops.length - 1 - i]
      expect(offset).toBeCloseTo(1 - mirror.offset, 5)
      expect(opacity).toBe(mirror.opacity)
    }
  })

  it('끝나는 칸은 그쪽 변에 닿기 전에 세 번에 걸쳐 옅어진다', () => {
    const full = box(SIGHT.x)

    expect(SIGHT['x-high'].map(({ opacity }) => opacity)).toEqual([1, 0.62, 0.3])
    expect(box(SIGHT['x-high']).right).toBeLessThan(full.right)
    expect(box(SIGHT['x-high']).left).toBeCloseTo(full.left, 5)
  })

  it.each([
    ['hint-right', 'x-high'],
    ['hint-left', 'x-low'],
    ['hint-down', 'y-high'],
    ['hint-up', 'y-low'],
  ] as const)('%s 자국은 눈 쪽 변에서 0.6칸이고 시선의 절반 진하기다', (hint, end) => {
    const [mark, full] = [box(SIGHT[hint]), box(SIGHT[end])]

    expect(mark.right - mark.left).toBeCloseTo((0.6 + 0.45) * 52, 1)
    expect(Math.min(mark.left - full.left, full.right - mark.right)).toBeCloseTo(0, 5)
    expect(SIGHT[hint][0].opacity).toBe(SIGHT[end][0].opacity! / 2)
  })

  it('반대쪽에서 끝나면 반대쪽 변이 빈다', () => {
    const full = box(SIGHT.y)
    const low = box(SIGHT['y-low'])

    expect(low.right).toBeLessThan(full.right)
    expect(low.left).toBeCloseTo(full.left, 5)
  })
})
