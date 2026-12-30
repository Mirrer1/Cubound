import { describe, expect, it } from 'vitest'

import { LADDER_TIP } from './cellView'
import { tiltOnTop } from './cubeView'
import { ladderGrip, ladderHead, ladderLines, ladderPose, ladderTone } from './ladderView'
import { darken, shade } from './shadeView'
import { AIM } from './skullView'
import { TILE, isoDelta } from '@/game/iso'
import type { Direction } from '@/game/types'

const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']
const FRAMES = Array.from({ length: 21 }, (_, i) => i / 20)

const close = (list: number[]) => list.map((n) => expect.closeTo(n, 9))

// 기대는 쪽으로 간 칸, 옆으로 비킨 칸, 높이 px
const spotsOf = (direction: Direction, fallen: number) => {
  const { u, v } = AIM[direction]
  const { rails, rungs } = ladderPose(direction, fallen)
  const seen = ([x, y, z]: number[]) => [x * u + y * v, y * u - x * v, z]
  return { rails: rails.map((l) => l.map(seen)), rungs: rungs.map((l) => l.map(seen)) }
}

describe('ladderPose', () => {
  it.each(DIRECTIONS)('%s 벽에 기댄 사다리는 벽 위로 살짝 솟는다', (direction) => {
    const { rails, rungs } = spotsOf(direction, 0)
    const tall = TILE.layer + LADDER_TIP

    expect(rails).toEqual(
      [-0.17, 0.17].map((side) => [close([0.3, side, 0]), close([0.5, side, tall])]),
    )
    expect(rungs).toEqual(
      [0.2, 0.45, 0.7, 0.92].map((t) =>
        [-0.17, 0.17].map((side) => close([0.3 + 0.2 * t, side, tall * t])),
      ),
    )
  })

  it.each(DIRECTIONS)('%s 다 누우면 칸 가운데에 그 방향으로 길게 눕는다', (direction) => {
    const { rails, rungs } = spotsOf(direction, 1)

    expect(rails).toEqual(
      [-0.26, 0.26].map((side) => [close([-0.42, side, 2]), close([0.42, side, 2])]),
    )
    expect(rungs).toEqual(
      [-0.3, -0.1, 0.1, 0.3].map((d) => [-0.26, 0.26].map((side) => close([d, side, 2]))),
    )
  })

  it('눕는 동안 꼭대기는 벽을 넘지 않고 내려오기만 하고 길이는 거의 그대로다', () => {
    const list = FRAMES.map((fallen) => spotsOf('left', fallen).rails[0])
    const longs = list.map(([a, b]) => Math.hypot(b[0] - a[0], (b[2] - a[2]) / TILE.height))
    const drops = list.slice(1).map(([, top], i) => top[2] - list[i][1][2])

    expect(Math.max(...list.map(([, top]) => top[0]))).toBeCloseTo(0.5)
    expect(Math.max(...drops)).toBeLessThan(0)
    expect([Math.min(...longs), Math.max(...longs)]).toEqual([
      expect.closeTo(0.795, 3),
      expect.closeTo(0.84, 3),
    ])
  })
})

describe('ladderLines', () => {
  const CENTER = { x: 100, y: 50 }

  it('칸 가운데에서 잰 자리를 화면에 옮기고 크기는 칸 쪽으로만 줄인다', () => {
    const [[foot, top]] = ladderLines(CENTER, ladderPose('right', 1), 0.5).rails
    const spot = (u: number, v: number) => {
      const { x, y } = isoDelta(u, v)
      return { x: expect.closeTo(100 + x, 9), y: expect.closeTo(50 + y - 2, 9) }
    }

    expect([foot, top]).toEqual([spot(-0.21, -0.13), spot(0.21, -0.13)])
  })

  it('큐브가 기울면 줄인 자리에서 잰 만큼 같이 기운다', () => {
    const tilt = tiltOnTop('right', 0.3)
    const [[flat], [bent]] = [undefined, tilt].map(
      (t) => ladderLines(CENTER, ladderPose('right', 1), 0.8, t).rails[0],
    )
    const bump = tilt(-0.42 * 0.8, -0.26 * 0.8, 2)

    expect(bent).toEqual({
      x: expect.closeTo(flat.x + bump.x, 9),
      y: expect.closeTo(flat.y + bump.y, 9),
    })
  })
})

describe('ladderTone', () => {
  it('기댄 색에서 누운 색으로 이어지고 양 끝은 섞지 않은 색이다', () => {
    expect(ladderTone(0)).toEqual({ rail: shade('tool', 'left'), rung: shade('tool', 'top') })
    expect(ladderTone(1)).toEqual({ rail: shade('tool', 'top'), rung: darken('tool', 16) })
    expect(ladderTone(0.5).rail).toContain('50%')
  })
})

describe('ladderHead', () => {
  it('기댄 사다리는 기댄 쪽, 누운 사다리는 길게 누운 쪽이다', () => {
    const p = { x: 1, y: 2 }

    expect(ladderHead({ ...p, direction: 'left' })).toBe('left')
    expect(ladderHead({ ...p, dir: 'down' })).toBe('down')
    expect(ladderHead(p)).toBe('right')
  })
})

describe('ladderGrip', () => {
  const BACK: Record<Direction, Direction> = {
    right: 'left',
    left: 'right',
    up: 'down',
    down: 'up',
  }
  const SIDES: Record<Direction, Direction[]> = {
    right: ['up', 'down'],
    left: ['up', 'down'],
    up: ['left', 'right'],
    down: ['left', 'right'],
  }

  it.each(DIRECTIONS)('%s 쪽 벽에 기댄 사다리는 맨 아래 가로대에 걸린다', (shot) => {
    expect(ladderGrip(shot, shot, 0)).toEqual({
      near: expect.closeTo(-0.34, 9),
      aside: { x: 0, y: 0 },
    })
    expect(ladderGrip(BACK[shot], shot, 0).near).toBeCloseTo(0.34)
  })

  it.each(DIRECTIONS)(
    '%s 쪽으로 쏘면 옆벽 사다리는 벽 쪽으로 비켜 가까운 옆대에 걸린다',
    (shot) => {
      for (const lean of SIDES[shot]) {
        const { u, v } = AIM[lean]
        expect(ladderGrip(lean, shot, 0)).toEqual({
          near: expect.closeTo(0.17, 9),
          aside: { x: expect.closeTo(0.34 * u, 9), y: expect.closeTo(0.34 * v, 9) },
        })
      }
    },
  )

  it.each(DIRECTIONS)('%s 쪽으로 쏜 누운 사다리는 가운데 줄의 가로대나 옆대에 걸린다', (shot) => {
    for (const [lean, near] of [
      [shot, 0.3],
      [BACK[shot], 0.3],
      ...SIDES[shot].map((side) => [side, 0.26] as const),
    ] as const) {
      expect(ladderGrip(lean, shot, 1)).toEqual({
        near: expect.closeTo(near, 9),
        aside: { x: expect.closeTo(0, 9), y: expect.closeTo(0, 9) },
      })
    }
  })

  it('눕는 동안 걸린 자리는 사다리에 붙어 있고 뒤로 튀지 않는다', () => {
    const front = FRAMES.map((fallen) => {
      const [rung] = spotsOf('up', fallen).rungs
      const { near } = ladderGrip('up', 'up', fallen)
      expect(near).toBeCloseTo(-rung[0][0])
      return near
    })
    const side = FRAMES.map((fallen) => {
      const { near, aside } = ladderGrip('left', 'up', fallen)
      expect(near).toBeCloseTo(spotsOf('left', fallen).rails[1][0][1])
      return -aside.x
    })

    expect(front).toEqual([...front].sort((a, b) => a - b))
    expect(Math.min(...side)).toBeGreaterThan(-0.02)
  })
})
