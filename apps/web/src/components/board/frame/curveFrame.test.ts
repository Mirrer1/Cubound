import { describe, expect, it } from 'vitest'

import { glide, moveEase, smooth } from './curveFrame'

describe('glide', () => {
  const slopeAt = (t: number, into: number, out: number) =>
    (glide(t + 1e-6, into, out) - glide(t - 1e-6, into, out)) / 2e-6

  it('양 끝이 멈춤이면 smooth이고 둘 다 1이면 고른 빠르기다', () => {
    for (const t of [0, 0.2, 0.5, 0.9, 1]) {
      expect(glide(t, 0, 0)).toBeCloseTo(smooth(t))
      expect(glide(t, 1, 1)).toBeCloseTo(t)
    }
  })

  it('정한 빠르기로 들어서고 나가며 되돌아가지 않는다', () => {
    for (const [into, out] of [
      [1, 0],
      [0, 1],
      [1.4, 0.3],
      [0.2, 2],
    ]) {
      const gone = Array.from({ length: 51 }, (_, i) => glide(i / 50, into, out))

      expect([gone[0], gone[50]]).toEqual([0, expect.closeTo(1)])
      expect(slopeAt(0, into, out)).toBeCloseTo(into)
      expect(slopeAt(1, into, out)).toBeCloseTo(out)
      for (let i = 1; i < gone.length; i += 1) expect(gone[i]).toBeGreaterThan(gone[i - 1])
    }
  })
})

describe('moveEase', () => {
  it('어떤 이어짐이든 0에서 시작해 1에서 끝난다', () => {
    for (const chain of [
      { in: false, out: false },
      { in: true, out: false },
      { in: false, out: true },
      { in: true, out: true },
    ]) {
      expect(moveEase(0, chain)).toBeCloseTo(0)
      expect(moveEase(1, chain)).toBeCloseTo(1)
    }
  })

  it('앞뒤가 모두 이어지면 일정한 속도로 굴러간다', () => {
    expect(moveEase(0.3, { in: true, out: true })).toBe(0.3)
  })

  it('다음 입력이 기다리면 끝에서 멈추지 않고 빠르게 나간다', () => {
    const slope = (chain: { in: boolean; out: boolean }) => (1 - moveEase(0.95, chain)) / 0.05

    expect(slope({ in: false, out: true })).toBeGreaterThan(slope({ in: false, out: false }))
  })
})

describe('moveEase 이어짐 경계', () => {
  it('가운데에서 위치와 속도가 끊기지 않는다', () => {
    const combos = [
      { in: false, out: false },
      { in: true, out: false },
      { in: false, out: true },
      { in: true, out: true },
    ]
    for (const chain of combos) {
      const left = (moveEase(0.5, chain) - moveEase(0.49, chain)) / 0.01
      const right = (moveEase(0.51, chain) - moveEase(0.5, chain)) / 0.01

      expect(moveEase(0.5, chain)).toBeCloseTo(0.5)
      expect(Math.abs(left - right)).toBeLessThan(0.1)
    }
  })
})
