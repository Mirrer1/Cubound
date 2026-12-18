import { describe, expect, it } from 'vitest'

import {
  BONE_TILT,
  JAW_OPEN,
  SKULL_REST,
  type SkullPose,
  chatterLoops,
  grabTint,
  skullEyeOpacity,
  skullFill,
  skullShape,
} from './skullView'

const pose = (change: Partial<SkullPose>): SkullPose => ({ ...SKULL_REST, ...change })

const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)])

const centre = (d: string) => {
  const list = points(d)
  return list
    .reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0])
    .map((sum) => Math.round((sum / list.length) * 100) / 100)
}

describe('skullShape', () => {
  it('평소 머리는 턱과 이, 머리, 눈구멍, 관, 뼈다귀를 칠하고 입속은 닫혀 있다', () => {
    const shape = skullShape(SKULL_REST)

    expect(shape.gap).toBeNull()
    expect(shape.jaw.map((p) => p.tone)).toEqual([
      'var(--color-skull-jaw-left)',
      'var(--color-skull-jaw-right)',
      'color-mix(in srgb, var(--color-skull-jaw-left), black 24%)',
    ])
    expect(shape.head[0].tone).toBe('var(--color-skull-left)')
    expect(shape.head.some((p) => p.tone === 'var(--color-skull-socket)' && p.weight === 0)).toBe(
      true,
    )
    expect(shape.eyes).not.toBeNull()
    expect(shape.shadow.opacity).toBe(0.16)
  })

  it('조각 수가 판 요소 무게를 넘기지 않는다', () => {
    const shape = skullShape(SKULL_REST, true)

    expect(1 + shape.jaw.length + shape.head.length + 2).toBeLessThanOrEqual(25)
  })

  it('턱 딱딱 연출 중이면 가장 크게 벌린 높이의 입속을 턱 뒤에 둔다', () => {
    const shut = skullShape(SKULL_REST, true).gap
    const open = skullShape(pose({ jaw: 2 })).gap

    expect(shut?.tone).toBe('var(--color-skull-socket)')
    const height = (d: string) => {
      const ys = points(d).map(([, y]) => y)
      return Math.round((Math.max(...ys) - Math.min(...ys)) * 100) / 100
    }
    expect(height(shut!.d) - height(open!.d)).toBeCloseTo(JAW_OPEN - 2, 5)
  })

  it('오른쪽을 보면 거울로 뒤집혀 왼쪽 면과 오른쪽 면 색이 바뀐다', () => {
    const down = skullShape(SKULL_REST)
    const right = skullShape(pose({ face: 'right', heading: -90 }))

    expect(right.head[0].tone).toBe('var(--color-skull-right)')
    expect(centre(right.jaw[0].d)).toEqual([-centre(down.jaw[0].d)[0], centre(down.jaw[0].d)[1]])
  })

  it('뒤를 보면 얼굴 무늬와 눈 점이 없고 어둠에서 앞을 볼 때와 같은 밝기로 남는다', () => {
    const shape = skullShape(pose({ face: 'up', heading: -180 }), true)

    expect(shape.eyes).toBeNull()
    expect(shape.gap).toBeNull()
    expect(shape.jaw).toHaveLength(2)
    const weights = (s: typeof shape) => new Set(s.head.map((p) => p.weight).filter((w) => w > 0))
    expect(weights(shape)).toEqual(weights(skullShape(SKULL_REST)))
  })

  it('어둠에서 옆면보다 윗면, 윗면보다 관, 관보다 뼈다귀가 밝게 남는다', () => {
    const { head } = skullShape(SKULL_REST)
    const weight = (tone: string) => head.find((p) => p.tone === tone)?.weight
    const white = (name: string, k: number) =>
      `color-mix(in srgb, var(--color-${name}), white ${k}%)`

    expect(weight('var(--color-skull-left)')).toBe(0.8)
    expect(weight('var(--color-skull)')).toBe(0.64)
    expect(weight(white('skull', 15))).toBe(0.51)
    expect(weight(white('skull-left', 12))).toBe(0.51)
    expect(weight(white('skull-jaw', 20))).toBe(0.28)
  })

  it('고개를 돌리는 동안 눈이 앞면을 따라 옮겨 가고 옆면 색이 이어진다', () => {
    const eyes = (turn: number) =>
      centre(skullShape(pose({ face: 'right', heading: -90 * turn })).eyes!)[0]
    const half = skullShape(pose({ face: 'right', heading: -45 }))

    expect(skullShape(pose({ face: 'right' }))).toEqual(skullShape(SKULL_REST))
    expect(eyes(0)).toBeLessThan(eyes(0.5))
    expect(eyes(0.5)).toBeLessThan(eyes(1))
    expect(half.head[0].tone).toBe(
      'color-mix(in srgb, var(--color-skull-right), var(--color-skull-left) 50%)',
    )
  })

  it('다가앉으면 그림자째 얼굴 쪽 칸으로 옮겨 간다', () => {
    const [x, y] = centre(skullShape(SKULL_REST).shadow.d)
    const near = centre(skullShape(pose({ near: 0.15 })).shadow.d)
    const back = centre(skullShape(pose({ face: 'up', heading: -180, near: 0.15 })).shadow.d)

    expect(near).toEqual([x - 7.8, y + 3.9])
    expect(back).toEqual([x + 7.8, y - 3.9])
  })

  it('기울면 높은 곳일수록 얼굴 쪽으로 옮겨 간다', () => {
    const top = (shape: ReturnType<typeof skullShape>) => centre(shape.head[2].d)
    const [x, y] = top(skullShape(SKULL_REST))
    const [lx, ly] = top(skullShape(pose({ lean: 0.08 })))

    expect(lx).toBeCloseTo(x - (0.08 * 24 * 52) / 30, 1)
    expect(ly).toBeCloseTo(y + (0.08 * 24 * 26) / 30, 1)
  })

  it('갈라지면 잘린 면이 틈에 보이고 눈 점과 턱 묶음이 없다', () => {
    const shape = skullShape(pose({ split: 0.05 }))

    expect(shape.eyes).toBeNull()
    expect(shape.jaw).toEqual([])
    expect(
      shape.head.some((p) => p.tone.includes('var(--color-skull), var(--color-skull-left) 35%')),
    ).toBe(true)
    expect(shape.shadow.opacity).toBeCloseTo(0.14, 5)
  })

  it('어느 쪽을 보든 금은 얼굴을 지나 앞을 볼 때와 같은 폭으로 난다', () => {
    const cut = (face: SkullPose['face'], heading: number) => {
      const cuts = skullShape(pose({ face, heading, split: 0.05 }))
        .head.filter((p) => p.tone.includes('var(--color-skull), var(--color-skull-left) 35%'))
        .map((p) => points(p.d))
      const list = cuts.find((l) => l.length === 4 && Math.min(...l.map(([, y]) => y)) < -15) ?? []
      const xs = list.map(([x]) => x)
      return [Math.max(...xs) - Math.min(...xs), Math.min(...list.map(([, y]) => y))]
    }
    const front = cut('down', 0)

    for (const [face, heading] of [
      ['left', 90],
      ['right', -90],
      ['up', -180],
    ] as const) {
      cut(face, heading).forEach((n, i) => expect(n).toBeCloseTo(front[i], 1))
    }
  })

  it('눈 점은 배율만큼 커진다', () => {
    const width = (d: string) => {
      const xs = points(d).map(([x]) => x)
      return Math.max(...xs) - Math.min(...xs)
    }
    const small = width(skullShape(SKULL_REST).eyes!)
    const big = width(skullShape(pose({ eye: 1.45 })).eyes!)

    expect(big).toBeGreaterThan(small)
  })
})

describe('머리 위 뼈다귀', () => {
  it('머리가 갈라지면 관 위에 뜬 채 한쪽 끝이 들린다', () => {
    const ends = (split: number) => {
      const caps = skullShape(pose({ split })).head.filter((p) => p.tone.includes('white 40%'))
      const spots = caps.flatMap((p) => points(p.d)).sort(([a], [b]) => a - b)
      return [spots[0][1], spots[spots.length - 1][1]]
    }
    const [rest, tilted] = [ends(0), ends(0.05)]
    const [left, right] = rest.map((y, i) => y - tilted[i])

    expect(left).toBeGreaterThan(0)
    expect(right - left).toBeGreaterThan(BONE_TILT.lift)
  })
})

describe('skullFill', () => {
  it('밝을 때와 눈구멍은 제 색, 어둠에서는 몫만큼 칠을 어둡게 한다', () => {
    const head = { d: '', tone: 'var(--color-skull)', weight: 0.8 }

    expect(skullFill(head, null)).toBe('var(--color-skull)')
    expect(skullFill({ ...head, weight: 0 }, 1)).toBe('var(--color-skull)')
    expect(skullFill(head, 0.5)).toBe(
      'color-mix(in srgb, var(--color-night) calc(var(--veil) * 40%), var(--color-skull))',
    )
  })
})

describe('skullEyeOpacity', () => {
  it('어둠 세기에 곱한 눈 점 세기', () => {
    expect(skullEyeOpacity(0.85)).toBe('calc(var(--veil) * 0.85)')
  })
})

describe('grabTint', () => {
  it('붙잡힌 큐브 면 색에 해골 보라를 물든 몫만큼 섞고 안 물들면 그대로', () => {
    expect(grabTint('#fff', 0.3)).toBe('color-mix(in srgb, #fff, var(--color-skull-grab) 30%)')
    expect(grabTint('#fff', 0)).toBe('#fff')
  })
})

describe('chatterLoops', () => {
  it('바퀴 안에서 두 번 벌렸다 닫고 닫을 때마다 몸이 튄다', () => {
    const { jaw, body } = chatterLoops(3000)

    expect(jaw.map((k) => k.transform)).toEqual([
      'translateY(0px)',
      'translateY(3.5px)',
      'translateY(0px)',
      'translateY(3.5px)',
      'translateY(0px)',
      'translateY(0px)',
    ])
    expect(jaw.map((k) => k.offset).slice(4)).toEqual([0.1, 1])
    expect(body.filter((k) => k.transform === 'translateY(-1px)')).toHaveLength(2)
  })
})
