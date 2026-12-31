import { describe, expect, it } from 'vitest'

import { SLIDE_DEG, directionBetween, playerFrame, squashTransform } from './cubeFrame'
import { KEG, kegStart } from './kegFrame'
import { CAP_TOP_IDLE, MUSHROOM_STAND } from './mushroomFrame'
import { WIND } from './pathFrame'
import { riseProgress } from './progressFrame'
import { swampFrame } from './swampFrame'
import { switchCells, switchProgress } from './switchFrame'
import {
  BACKS,
  CHAIN_STAGE,
  EYE_STAGE,
  HOP_STAGE,
  ICE_STAGE,
  KEG_STAGE,
  LIFT_STAGE,
  PLANT,
  RIDE,
  SEED_AT,
  SEED_STAGE,
  SLIDE_SWITCH_STAGE,
  STAGE,
  STAND_STAGE,
  SWAMP_STAGE,
  TRAM_STAGE,
  WARP_STAGE,
  blast,
  board,
  enterSight,
  gust,
  hop,
  lastMove,
  leaveSight,
  leaveSwamp,
  ride,
  throwBack,
  throwBeside,
  throwInto,
} from './testStages'
import { NO_SWAMP, durationOf, moveSeconds, throwOf } from './timeFrame'
import { tramProgress } from './tramFrame'
import { TILE } from '@/game/iso'
import { createState, move } from '@/game/rules'
import type { Direction, GameEvent, GameState, Point, Stage } from '@/game/types'

describe('playerFrame', () => {
  it('여러 칸을 미끄러지는 큐브는 지금 걸친 두 칸 중 앞 칸의 순서로 그린다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [1, 1, 1],
        [2, 1, 1],
        [2, 1, 1],
        [2, 1, 1],
        [2, 1, 1],
      ],
      ice: ['...', '.#.', '.#.', '.#.', '...'],
      start: { x: 1, y: 4 },
      goal: { x: 2, y: 0 },
      entities: [],
    }
    const { prev, game, events } = lastMove(stage, ['up'])
    const mid = playerFrame(prev, game, events, 0.6)

    expect(game.player).toEqual({ x: 1, y: 0 })
    expect(mid.y).toBeLessThan(3)
    expect(mid.cell.y).toBeLessThanOrEqual(Math.ceil(mid.y))
  })

  it('중간 시점에는 두 칸 사이에서 굴러가는 중이다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'right')
    const frame = playerFrame(prev, state, events, 0.5)

    expect(frame.x).toBeCloseTo(0.5)
    expect(frame.angle).toBeCloseTo(Math.PI / 4)
    expect(frame.cell).toEqual({ x: 1, y: 0 })
  })

  it('끝나면 도착 칸에 똑바로 서 있다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'right')

    expect(playerFrame(prev, state, events, 1)).toMatchObject({ x: 1, y: 0, level: 1, angle: 0 })
  })

  it('내려갈 때는 앞부분에서 높이를 유지하다가 뒤에서 떨어진다', () => {
    const prev = { ...createState(STAGE), player: { x: 1, y: 0 } }
    const { state, events } = move(prev, 'right')

    expect(playerFrame(prev, state, events, 0.3).level).toBe(1)
    expect(playerFrame(prev, state, events, 0.95).level).toBeLessThan(1)
  })

  it('막히면 제자리에서 기울었다 돌아온다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'left')

    expect(playerFrame(prev, state, events, 0.5).angle).toBeGreaterThan(0)
    expect(playerFrame(prev, state, events, 0.5).x).toBe(0)
  })

  it('불 붙은 채 숯 벽 쪽으로 밀면 제자리에서 벽 쪽으로 기울었다 돌아온다', () => {
    const prev = { ...createState({ ...STAGE, fire: ['.#.'] }), flame: 3 }
    const { state, events } = move(prev, 'right')

    expect(events.map((e) => e.type)).toEqual(['torched'])
    expect(playerFrame(prev, state, events, 0.5)).toMatchObject({ x: 0, direction: 'right' })
    expect(playerFrame(prev, state, events, 0.5).angle).toBeGreaterThan(0)
    expect(playerFrame(prev, state, events, 1).angle).toBe(0)
  })

  // 재시작에 앞 상태를 넘기지 않는 이유, 넘기면 떠나기 전 칸에 서는 프레임
  it('앞 상태가 없으면 이동 이벤트가 없어도 새 상태의 자리에 선다', () => {
    const start = createState(STAGE)
    const moved = move(start, 'right').state

    expect(playerFrame(null, start, [], 0.3)).toMatchObject({ x: 0, y: 0, level: 1 })
    expect(playerFrame(moved, start, [], 0.3)).toMatchObject({ x: 1, y: 0 })
  })
})

describe('playerFrame 발판', () => {
  it('발판을 타고 내려앉는 이동은 끝에서 최종 높이에 닿는다', () => {
    const prev = move(createState(LIFT_STAGE), 'down').state
    const { state, events } = move(prev, 'right')

    expect(playerFrame(prev, state, events, 0)).toMatchObject({ level: 1 })
    expect(playerFrame(prev, state, events, 0.99).level).toBeCloseTo(0, 1)
    expect(playerFrame(prev, state, events, 1)).toMatchObject({ x: 2, y: 1, level: 0 })
  })

  it('내려앉는 동안 높이가 되올라가지 않는다', () => {
    const prev = move(createState(LIFT_STAGE), 'down').state
    const { state, events } = move(prev, 'right')
    let last = playerFrame(prev, state, events, 0).level

    for (let t = 0.05; t <= 1; t += 0.05) {
      const { level } = playerFrame(prev, state, events, t)
      expect(level).toBeLessThanOrEqual(last)
      last = level
    }
  })

  it('큐브가 움직이지 않아도 발판이 내려간 만큼 높이가 이어진다', () => {
    const onLift = { ...createState(LIFT_STAGE), player: { x: 2, y: 1 } }
    const pressed = { ...onLift, boxes: [{ x: 1, y: 1 }] }

    expect(playerFrame(pressed, onLift, [], 0.5).level).toBeCloseTo(0.5)
  })
})

describe('playerFrame 발판 타이밍', () => {
  it('큐브는 발판이 오르는 때에 맞춰 같이 오른다', () => {
    const prev = createState(SLIDE_SWITCH_STAGE)
    const { state, events } = move(prev, 'right')
    const cells = switchCells(SLIDE_SWITCH_STAGE, 'a')

    expect(state.player).toEqual({ x: 1, y: 0 })
    for (let t = 0.5; t <= 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t).level).toBeCloseTo(
        switchProgress(events, cells, true, t),
      )
    }
  })
})

describe('playerFrame 미끄러짐', () => {
  it('첫 칸은 굴러 들어가고 미끄러지는 동안에는 구르지 않는다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')
    const rolling = playerFrame(prev, state, events, 0.15)
    const sliding = playerFrame(prev, state, events, 0.6)

    expect(rolling.angle).toBeGreaterThan(0)
    expect(rolling.x).toBeLessThan(1)
    expect(sliding.angle).toBe(0)
    expect(sliding.x).toBeGreaterThan(1)
  })

  it('미끄러지는 동안 앞으로만 가고 마지막 칸에서 멈춘다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')
    let last = -1
    for (let t = 0; t < 1; t += 0.02) {
      const frame = playerFrame(prev, state, events, t)
      expect(frame.x).toBeGreaterThanOrEqual(last)
      last = frame.x
    }

    expect(playerFrame(prev, state, events, 1)).toMatchObject({ x: 4, y: 0 })
  })

  it('끝에서 감속한다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')
    const speed = (t: number) =>
      (playerFrame(prev, state, events, t + 0.01).x - playerFrame(prev, state, events, t).x) / 0.01

    expect(speed(0.98)).toBeLessThan(speed(0.7))
  })

  it('미끄러지다 낮은 칸으로 떨어지면 마지막에 높이가 낮아진다', () => {
    const stage: Stage = {
      ...ICE_STAGE,
      heights: [[1, 1, 1, 1, 0, 0]],
      ice: ['.###..'],
      goal: { x: 5, y: 0 },
    }
    const prev = createState(stage)
    const { state, events } = move(prev, 'right')

    expect(playerFrame(prev, state, events, 0.5).level).toBe(1)
    expect(playerFrame(prev, state, events, 1)).toMatchObject({ x: 4, y: 0, level: 0 })
  })

  it('미끄러지는 큐브는 지금 걸친 두 칸 중 앞 칸에 그려 지나는 바닥에 덮이지 않는다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')

    const frame = playerFrame(prev, state, events, 0.6)

    expect(frame.cell).toEqual({ x: Math.ceil(frame.x), y: 0 })
    expect(frame.x).toBeLessThan(4)
  })

  it('앞쪽 상자에 오르는 큐브는 올라서기 전까지 상자 뒤, 같은 깊이 칸들 맨 뒤에 그린다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [[0, 0, 0, 0]],
      goal: { x: 3, y: 0 },
      entities: [
        { type: 'box', x: 1, y: 0 },
        { type: 'box', x: 2, y: 0 },
      ],
    }
    const prev = createState(stage)
    const { state, events } = move(prev, 'right')

    expect(events[0].type).toBe('climbed')
    expect(playerFrame(prev, state, events, 0.1)).toMatchObject({
      cell: { x: 0, y: 0 },
      last: true,
    })
    expect(playerFrame(prev, state, events, 0.9)).toMatchObject({
      cell: { x: 1, y: 0 },
      last: false,
    })

    const back = move(state, 'left')
    expect(back.events[0].type).toBe('fell')
    const leave = playerFrame(state, back.state, back.events, 0.1)
    const land = playerFrame(state, back.state, back.events, 0.9)
    expect(leave).toMatchObject({ cell: { x: 1, y: 0 }, last: false })
    expect(land).toMatchObject({ cell: { x: 0, y: 0 }, last: true })
  })
})

describe('playerFrame 눌림', () => {
  it('미끄러지지 않는 이동에서는 눌리지 않는다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'right')

    for (let t = 0; t <= 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t).squash).toBe(0)
    }
  })

  it('미끄러지는 동안 눌리고 시작과 끝에서는 평소 모양이다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')
    let deepest = 0
    for (let t = 0; t <= 1; t += 0.02) {
      deepest = Math.max(deepest, playerFrame(prev, state, events, t).squash)
    }

    expect(deepest).toBeGreaterThan(0)
    expect(deepest).toBeLessThanOrEqual(1)
    expect(playerFrame(prev, state, events, 0).squash).toBe(0)
    expect(playerFrame(prev, state, events, 1).squash).toBe(0)
  })

  it('여러 칸을 미끄러지는 동안 중간에 풀렸다 다시 눌리지 않는다', () => {
    const prev = createState(ICE_STAGE)
    const { state, events } = move(prev, 'right')
    let last = 0
    let released = false
    for (let t = 0; t <= 1; t += 0.02) {
      const { squash } = playerFrame(prev, state, events, t)
      if (squash < last) released = true
      if (released) expect(squash).toBeLessThanOrEqual(last)
      last = squash
    }

    expect(released).toBe(true)
  })
})

describe('playerFrame 순간이동', () => {
  const entry = { x: 1, y: 0 }
  const exit = { x: 3, y: 0 }
  const warp = () => {
    const prev = createState(WARP_STAGE)
    return { prev, ...move(prev, 'right') }
  }

  it('들어간 칸에 있다가 나온 칸으로 옮겨간다', () => {
    const { prev, state, events } = warp()
    let warped = false
    for (let t = 0; t <= 1; t += 0.01) {
      const { cell } = playerFrame(prev, state, events, t)
      if (cell.x === exit.x) warped = true
      expect(cell).toEqual(warped ? exit : entry)
    }

    expect(warped).toBe(true)
  })

  it('도중에 안 보이게 흐려졌다가 다시 또렷해진다', () => {
    const { prev, state, events } = warp()
    let faintest = 1
    for (let t = 0; t <= 1; t += 0.005) {
      faintest = Math.min(faintest, playerFrame(prev, state, events, t).fade)
    }

    expect(faintest).toBeLessThan(0.05)
    expect(playerFrame(prev, state, events, 1).fade).toBe(1)
  })

  it('들어간 칸에서 가라앉는다', () => {
    const { prev, state, events } = warp()
    let last = Infinity
    let sinking = 0
    for (let t = 0; t <= 1; t += 0.01) {
      const { cell, level, fade } = playerFrame(prev, state, events, t)
      if (cell.x !== entry.x || fade === 1) continue
      expect(level).toBeLessThan(last)
      last = level
      sinking += 1
    }

    expect(sinking).toBeGreaterThan(1)
  })

  it('나온 칸에서 솟아오른다', () => {
    const { prev, state, events } = warp()
    let last = -Infinity
    let rising = 0
    for (let t = 0; t <= 1; t += 0.01) {
      const { cell, level } = playerFrame(prev, state, events, t)
      if (cell.x !== exit.x) continue
      expect(level).toBeGreaterThan(last)
      last = level
      rising += 1
    }

    expect(rising).toBeGreaterThan(1)
  })

  it('끝나면 나온 칸에 또렷하게 서 있다', () => {
    const { prev, state, events } = warp()

    expect(playerFrame(prev, state, events, 1)).toMatchObject({
      x: 3,
      y: 0,
      level: 0,
      cell: exit,
      fade: 1,
    })
  })

  it('높이가 다른 짝 칸은 들어간 칸 높이에서 걷고 가라앉는다', () => {
    for (const heights of [[[1, 1, 1, 0, 0]], [[0, 0, 0, 1, 1]]]) {
      const prev = createState({ ...WARP_STAGE, heights })
      const { state, events } = move(prev, 'right')
      for (let t = 0; t <= 1; t += 0.01) {
        const { cell, level, fade } = playerFrame(prev, state, events, t)
        if (cell.x !== entry.x) continue
        if (fade === 1) expect(level).toBeCloseTo(heights[0][1])
        else expect(level).toBeLessThan(heights[0][1])
      }
    }
  })

  it('순간이동이 없는 이동에서는 내내 또렷하다', () => {
    const prev = createState(STAGE)
    const { state, events } = move(prev, 'right')

    for (let t = 0; t <= 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t).fade).toBe(1)
    }
  })
})

describe('playerFrame 발판에 실려 가기', () => {
  it('발판 위에서 막힌 이동은 발판과 같은 자리를 따라간다', () => {
    const { prev, state, events } = ride()

    expect(prev.player).toEqual({ x: 2, y: 1 })
    expect(state.player).toEqual({ x: 3, y: 1 })
    for (let t = 0; t <= 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t).x).toBeCloseTo(2 + tramProgress(events, t))
    }
  })

  it('발판 위에서 숯 벽에 불을 붙이는 수도 발판과 같은 자리를 따라간다', () => {
    const stage = { ...TRAM_STAGE, fire: ['..#...', '......', '......'] }
    const prev = { ...move(createState(stage), 'right').state, flame: 4 }
    const { state, events } = move(prev, 'up')

    expect(events.map((e) => e.type)).toContain('torched')
    for (let t = 0; t < 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t).x).toBeCloseTo(2 + tramProgress(events, t))
    }
  })

  it('실려 가는 동안 구르지 않고 높이도 그대로다', () => {
    const { prev, state, events } = ride()

    for (let t = 0; t <= 1; t += 0.05) {
      expect(playerFrame(prev, state, events, t)).toMatchObject({ angle: 0, level: 0, y: 1 })
    }
  })

  it('올라타는 이동은 걸어 든 칸에서 실려 간 칸까지 이어서 간다', () => {
    const { prev, state, events } = board()
    let last = playerFrame(prev, state, events, 0).x

    expect(last).toBeCloseTo(0)
    for (let t = 0.05; t <= 1; t += 0.05) {
      const { x } = playerFrame(prev, state, events, t)
      expect(x).toBeGreaterThanOrEqual(last)
      last = x
    }

    expect(state.player).toEqual({ x: 2, y: 1 })
    expect(playerFrame(prev, state, events, 1)).toMatchObject({ x: 2, y: 1 })
  })

  it('발판에서 내리는 이동은 발판을 따라가지 않는다', () => {
    const prev = move(createState(TRAM_STAGE), 'right').state
    const { state, events } = move(prev, 'up')

    expect(state.player).toEqual({ x: 2, y: 0 })
    expect(playerFrame(prev, state, events, 0.5)).toMatchObject({ x: 2, y: 0.5 })
  })

  it('앞 턱에서 발판으로 떨어져 실려 가는 동안은 맨 뒤 순서를 쓰지 않는다', () => {
    const stage: Stage = {
      ...TRAM_STAGE,
      heights: [
        [0, 0, 0, 0, 0, 0],
        [0, -1, -1, -1, 0, 0],
        [0, 1, 0, 0, 0, 0],
      ],
      start: { x: 1, y: 2 },
    }
    const prev = createState(stage)
    const { state, events } = move(prev, 'up')

    expect(events.map((e) => e.type)).toEqual(['fell', 'tram'])
    expect(playerFrame(prev, state, events, 0.8)).toMatchObject({
      cell: { x: 2, y: 1 },
      last: false,
    })
  })
})

describe('playerFrame 늪', () => {
  it('가라앉는 동안에는 들어간 칸에 그린다', () => {
    const prev = move(createState({ ...SWAMP_STAGE, start: { x: 4, y: 0 } }), 'left').state
    const { state, events } = move(prev, 'left')

    expect(state.player).toEqual({ x: 2, y: 0 })
    for (let t = 0; t <= 1; t += 0.02) {
      const frame = swampFrame(prev, state, events, t)
      if (frame && frame.deep > 0) {
        expect(playerFrame(prev, state, events, t).cell).toEqual({ x: 2, y: 0 })
      }
    }
  })

  it('뽑혀 나오는 동안에는 떠나기 전 칸에 그린다', () => {
    const { prev, state, events } = leaveSwamp()

    expect(playerFrame(prev, state, events, 0).cell).toEqual({ x: 2, y: 0 })
  })
})

// 한 층 위에서 떨어지며 버섯을 밟는 판
const FALL_HOP_STAGE: Stage = {
  ...HOP_STAGE,
  heights: [[1, 0, 0, 0, 0, 0, 0]],
}

// 한 층 위에서 떨어지며 버섯에 올라서는 판, 착지 칸이 없어 못 뛰는 자리
const FALL_STAND_STAGE: Stage = {
  ...HOP_STAGE,
  heights: [[1, 0, 0, -1, 0, 0, 0]],
}

describe('playerFrame 버섯', () => {
  it('포물선으로 떠올랐다 내려앉는다', () => {
    const { prev, state, events } = hop(HOP_STAGE)
    const lifts = []

    for (let t = 0; t <= 1; t += 0.05) lifts.push(playerFrame(prev, state, events, t).lift)

    expect(playerFrame(prev, state, events, 0).lift).toBe(0)
    expect(playerFrame(prev, state, events, 1).lift).toBe(0)
    // 벽을 넘는 것이 보이는 높이, 한 층(30) 이상
    expect(Math.max(...lifts)).toBeGreaterThan(TILE.layer)
  })

  it('한 층 벽은 여유를 더해 넘고 두 층 벽은 그보다 한 층 높이, 구덩이는 평지와 같다', () => {
    const peak = (stage: Stage) => {
      const { prev, state, events } = hop(stage)
      return Math.max(
        ...Array.from({ length: 201 }, (_, i) => playerFrame(prev, state, events, i / 200).lift),
      )
    }
    const low = peak(HOP_STAGE)
    const flat = peak({ ...HOP_STAGE, heights: [[0, 0, 0, 0, 0, 0, 0]] })

    expect(low - flat).toBeCloseTo(9, 0)
    expect(peak({ ...HOP_STAGE, heights: [[0, 0, 2, 0, 0, 0, 0]] }) - low).toBeCloseTo(
      TILE.layer,
      -1,
    )
    expect(peak({ ...HOP_STAGE, heights: [[0, 0, -1, 0, 0, 0, 0]] })).toBeCloseTo(flat)
  })

  it('벽 윗면보다 낮게 나는 동안은 벽 뒤 칸의 맨 뒤 순서로 벽에 가린다', () => {
    const cases: { stage: Stage; dir: Direction; wall: number }[] = [
      { stage: { ...HOP_STAGE, heights: [[0, 0, 2, 0, 0, 0, 0]] }, dir: 'right', wall: 2 },
      {
        stage: {
          ...HOP_STAGE,
          heights: [[0, 0, 0, 0, 2, 0, 0]],
          start: { x: 6, y: 0 },
          goal: { x: 0, y: 0 },
          mushroom: ['.....#.'],
        },
        dir: 'left',
        wall: 4,
      },
    ]

    for (const { stage, dir, wall } of cases) {
      const prev = createState(stage)
      const { state, events } = move(prev, dir)
      const seen = new Set<boolean>()

      for (let t = 0; t <= 1; t += 0.01) {
        const f = playerFrame(prev, state, events, t)
        if (f.x <= wall - 1 || f.x >= wall) continue
        const tucked = f.level + f.lift / TILE.layer < 2
        seen.add(tucked)
        expect(f.cell).toEqual({ x: tucked ? wall - 1 : wall, y: 0 })
        expect(f.last).toBe(tucked)
      }

      expect(seen).toEqual(new Set([true, false]))
    }
  })

  it('갓으로 걸어 들어가는 한 칸은 구르고 날아가는 동안은 안 구른다', () => {
    const { prev, state, events } = hop(HOP_STAGE)
    const angleAt = (t: number) => playerFrame(prev, state, events, t).angle
    const angles = Array.from({ length: 101 }, (_, i) => angleAt(i / 100))
    const last = angles.length - 1 - [...angles].reverse().findIndex((a) => a > 0)

    expect(angleAt(0)).toBe(0)
    // 구르기는 처음 한 번, 갓에 올라선 뒤로는 정지
    for (let i = 1; i <= last; i += 1) expect(angles[i]).toBeGreaterThan(angles[i - 1])
    expect(angles.slice(last + 1).every((a) => a === 0)).toBe(true)
    // 갓에 닿기 직전의 거의 다 돈 각도, 그 지점은 이동의 앞부분
    expect(angles[last]).toBeGreaterThan((Math.PI / 2) * 0.8)
    expect(last).toBeLessThan(40)
  })

  it('갓 위에서 출발하면 걸어 들어가는 칸이 없어 구르지 않는다', () => {
    // 이미 갓에 올라선 채 시작하는 두 칸 뜀
    const { prev, state, events } = hop({ ...HOP_STAGE, mushroom: ['#......'] })

    expect(state.player).toEqual({ x: 2, y: 0 })
    for (let t = 0; t <= 1; t += 0.05) expect(playerFrame(prev, state, events, t).angle).toBe(0)
  })

  it('한 층 위에서 떨어져 밟아도 갓에 닿을 때는 평지와 같은 자리다', () => {
    const flat = hop({ ...HOP_STAGE, heights: [[0, 0, 0, 0, 0, 0, 0]] })
    const fell = hop(FALL_HOP_STAGE)
    // 갓을 딛기 전의 내려앉기, 안 하면 큐브가 한 층 떠서 갓과 벌어지는 탓
    const above = (r: ReturnType<typeof hop>, t: number) =>
      playerFrame(r.prev, r.state, r.events, t).level * TILE.layer +
      playerFrame(r.prev, r.state, r.events, t).lift

    expect(above(fell, 0)).toBeCloseTo(TILE.layer)
    for (let t = 0.3; t <= 1; t += 0.05) expect(above(fell, t)).toBeCloseTo(above(flat, t))
  })

  it('착지 칸이 출발과 같은 높이여도 갓에 닿을 때는 붙는다', () => {
    // 상자 위에서 낮은 갓을 딛고 같은 높이 칸에 내리는 판, 낙하가 아닌 건너가는 수
    const same: Stage = {
      ...HOP_STAGE,
      heights: [[1, 0, 0, 0, 1, 0, 0]],
      mushroom: ['..#....'],
      entities: [{ type: 'box', x: 1, y: 0 }],
    }
    const prev = move(createState(same), 'right').state
    const r = move(prev, 'right')

    expect(prev.player).toEqual({ x: 1, y: 0 })
    expect(r.events.some((e) => e.type === 'fell')).toBe(false)
    // 갓을 딛는 동안 큐브의 높이, 갓이 있는 칸의 높이
    for (let t = 0.3; t <= 0.5; t += 0.05) {
      const f = playerFrame(prev, r.state, r.events, t)
      expect(f.level).toBeCloseTo(0)
    }
  })

  it('갓으로 내려앉는 동안 도로 떠오르지 않는다', () => {
    const above = (r: ReturnType<typeof hop>, t: number) =>
      playerFrame(r.prev, r.state, r.events, t).level * TILE.layer +
      playerFrame(r.prev, r.state, r.events, t).lift

    // 가속하며 내리면 갓에 닿기 직전까지 떠 있다가 뚝 떨어지는 문제
    for (const stage of [FALL_HOP_STAGE, FALL_STAND_STAGE]) {
      const r = hop(stage)
      const path = Array.from({ length: 31 }, (_, i) => above(r, i / 100))

      for (let i = 1; i < path.length; i += 1) expect(path[i]).toBeLessThanOrEqual(path[i - 1])
    }
  })

  it('상자 위에서 버섯으로 가도 갓에 닿을 때는 평지와 같은 자리다', () => {
    const onBox: Stage = {
      ...HOP_STAGE,
      heights: [[1, 0, 0, 0, 0, 0, 0]],
      mushroom: ['..#....'],
      entities: [{ type: 'box', x: 1, y: 0 }],
    }
    const flat = hop({
      ...onBox,
      heights: [[0, 0, 0, 0, 0, 0, 0]],
      entities: [],
      start: { x: 1, y: 0 },
    })
    const start = move(createState(onBox), 'right').state
    const stepped = move(start, 'right')
    const above = (prev: GameState, r: typeof stepped, t: number) =>
      playerFrame(prev, r.state, r.events, t).level * TILE.layer +
      playerFrame(prev, r.state, r.events, t).lift

    expect(start.player).toEqual({ x: 1, y: 0 })
    for (let t = 0.3; t <= 1; t += 0.05)
      expect(above(start, stepped, t)).toBeCloseTo(
        playerFrame(flat.prev, flat.state, flat.events, t).level * TILE.layer +
          playerFrame(flat.prev, flat.state, flat.events, t).lift,
      )
  })

  it('한 층 위에서 떨어져 올라서도 갓에 닿을 때는 평지와 같은 자리다', () => {
    const flat = hop({ ...FALL_STAND_STAGE, heights: [[0, 0, 0, -1, 0, 0, 0]] })
    const fell = hop(FALL_STAND_STAGE)
    const above = (r: ReturnType<typeof hop>, t: number) =>
      playerFrame(r.prev, r.state, r.events, t).level * TILE.layer +
      playerFrame(r.prev, r.state, r.events, t).lift

    expect(flat.state.player).toEqual({ x: 1, y: 0 })
    expect(fell.state.player).toEqual({ x: 1, y: 0 })
    for (let t = 0.6; t <= 1; t += 0.05) expect(above(fell, t)).toBeCloseTo(above(flat, t))
  })

  it('연쇄는 갓을 딛는 자리에서만 멈추고 뒤로 가지 않는다', () => {
    const { prev, state, events } = hop(CHAIN_STAGE)
    const xs = Array.from({ length: 201 }, (_, i) => playerFrame(prev, state, events, i / 200).x)

    for (let i = 1; i < xs.length; i += 1) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1])
    // 멈춰 있는 프레임은 두 갓 자리 한정
    const held = [...new Set(xs.filter((x, i) => i > 0 && x === xs[i - 1]))]
    // 두 갓 자리(1, 3) 한정, 사이 칸은 멈춤 없는 칸
    expect(held.sort((m, n) => m - n)).toEqual([1, 3])
    expect(playerFrame(prev, state, events, 1).x).toBe(5)
  })

  it('연쇄 중간 버섯에서는 눌린 갓을 딛고 지나간다', () => {
    const { prev, state, events } = hop(CHAIN_STAGE)
    const middle = Array.from({ length: 201 }, (_, i) => i / 200)
      .map((t) => playerFrame(prev, state, events, t))
      .reduce((best, frame) => (Math.abs(frame.x - 3) < Math.abs(best.x - 3) ? frame : best))

    // 바닥에 닿지 않고 갓 높이를 스쳐 지나가는 높이
    expect(middle.lift).toBeGreaterThan(10)
    expect(middle.lift).toBeLessThan(TILE.layer)
  })

  it('못 뛰면 평소 높이 갓에 올라선 뒤 눌려 내려앉는다', () => {
    const { prev, state, events } = hop(STAND_STAGE)
    const lift = (t: number) => playerFrame(prev, state, events, t).lift

    expect(state.player).toEqual({ x: 1, y: 0 })
    expect(lift(0)).toBe(0)
    expect(lift(1)).toBe(MUSHROOM_STAND)
    // 다 올라서기 전에는 평소 높이 갓
    expect(lift(0.5)).toBeGreaterThan(MUSHROOM_STAND)
    // 튕겨 나갈 때와 달리 갓보다 높이 뜨지 않는 높이
    for (let t = 0; t <= 1; t += 0.05) {
      expect(lift(t)).toBeLessThanOrEqual(CAP_TOP_IDLE)
    }
  })

  it('올라선 버섯에서 튕겨 나가면 눌린 갓 위에서 출발한다', () => {
    const stood = hop(STAND_STAGE).state
    const { state, events } = move(stood, 'down')

    expect(state.player).toEqual({ x: 1, y: 2 })
    expect(playerFrame(stood, state, events, 0).lift).toBe(MUSHROOM_STAND)
    expect(playerFrame(stood, state, events, 1).lift).toBe(0)
  })
})

describe('playerFrame 씨앗', () => {
  it('솟는 칸에 들어선 큐브는 이동이 끝난 뒤 칸과 같이 오른다', () => {
    const { prev, game, events } = lastMove(SEED_STAGE, RIDE)

    expect(playerFrame(prev, game, events, 0.4)).toMatchObject({ ...SEED_AT, level: 0 })
    expect(playerFrame(prev, game, events, 0.7).level).toBeCloseTo(riseProgress(events, 0.7))
    expect(playerFrame(prev, game, events, 0.7).cell).toEqual(SEED_AT)
    expect(playerFrame(prev, game, events, 1).level).toBe(1)
  })

  it('버섯에 튕겨 솟는 칸에 내려선 큐브도 내려선 뒤에 오른다', () => {
    const stage: Stage = {
      version: 1,
      id: 'test-seed-hop',
      heights: [[0, 0, 0, 0, 0, 0]],
      mushroom: ['.#....'],
      start: { x: 0, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [],
    }
    const from: GameState = { ...createState(stage), planted: [{ x: 3, y: 0, left: 1, rises: 0 }] }
    const { prev, game, events } = lastMove(stage, ['right'], from)
    const landed = 1 - 0.36 / durationOf(events)

    expect(game.player).toEqual({ x: 3, y: 0 })
    expect(playerFrame(prev, game, events, landed).level).toBeCloseTo(0)
    expect(playerFrame(prev, game, events, 1).level).toBe(1)
  })
})

describe('playerFrame 심기', () => {
  it('심는 수에 큐브가 턱 쪽으로 기울었다가 돌아온다', () => {
    const { prev, game, events } = lastMove(SEED_STAGE, PLANT)

    expect(playerFrame(prev, game, events, 0).angle).toBe(0)
    expect(playerFrame(prev, game, events, 0.25)).toMatchObject({ direction: 'right', ...SEED_AT })
    expect(playerFrame(prev, game, events, 0.25).angle).toBeGreaterThan(0.2)
    expect(playerFrame(prev, game, events, 0.5).angle).toBeCloseTo(0)
    expect(playerFrame(prev, game, events, 1).angle).toBeCloseTo(0)
  })
})

describe('playerFrame 숨기', () => {
  it('바람 오는 쪽에 막힌 것이 있어 숨으면 기울지 않고 기대면 기운다', () => {
    const mid = (0.24 / 0.54 + 1) / 2
    const hidden = gust({ entities: [{ type: 'box', x: 4, y: 0 }] })
    const leaning = gust({
      heights: [
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    })

    // 반듯하게 선 모습과 같은 구르기를 마친 90도
    const tilt = (angle: number) => Math.abs(Math.sin(angle * 2))
    expect(tilt(playerFrame(hidden.prev, hidden.game, hidden.events, mid).angle)).toBeCloseTo(0)
    expect(
      tilt(playerFrame(leaning.prev, leaning.game, leaning.events, mid).angle),
    ).toBeGreaterThan(0.4)
  })
})

describe('playerFrame 바람', () => {
  it('내 이동이 끝난 뒤에 구르지 않고 바람 쪽으로 기울며 미끄러진다', () => {
    const { prev, game, events } = gust()
    const own = 0.24 / 0.54
    const mid = (own + 1) / 2

    expect(playerFrame(prev, game, events, own)).toMatchObject({ x: 3, y: 0 })
    expect(playerFrame(prev, game, events, own).angle).toBeCloseTo(0)
    expect(playerFrame(prev, game, events, mid).x).toBeGreaterThan(2)
    expect(playerFrame(prev, game, events, mid).x).toBeLessThan(3)
    expect(playerFrame(prev, game, events, mid)).toMatchObject({ direction: 'left' })
    expect(playerFrame(prev, game, events, mid).angle).toBeCloseTo(0.24)
    expect(playerFrame(prev, game, events, 0.999).angle).toBeLessThan(0.05)
  })

  it('버틸 때는 제자리에서 바람 쪽으로 기울었다 돌아온다', () => {
    const { prev, game, events } = gust({
      heights: [
        [0, 0, 1, 0, 0],
        [0, 0, 0, 0, 0],
      ],
    })
    const mid = (0.24 / 0.54 + 1) / 2

    expect(playerFrame(prev, game, events, mid)).toMatchObject({ x: 3, y: 0, direction: 'left' })
    expect(playerFrame(prev, game, events, mid).angle).toBeCloseTo(0.24)
    expect(playerFrame(prev, game, events, 0.999).angle).toBeLessThan(0.05)
  })

  it('밀려 떨어지는 칸은 미끄러진 뒤에 내려간다', () => {
    const { prev, game, events } = gust({
      heights: [
        [0, 0, 0, 1, 0],
        [0, 0, 0, 1, 0],
      ],
    })
    const at = (t: number) => playerFrame(prev, game, events, t)
    const total = durationOf(events)
    const own = 0.24 / total

    expect(at(own).level).toBeCloseTo(1)
    expect(at(own + 0.1 / total).level).toBeCloseTo(1)
    expect(at(1).level).toBe(0)
  })
})

describe('playerFrame 폭발', () => {
  const at = (events: GameEvent[], elapsed: number) => elapsed / durationOf(events)

  it('내 이동을 마치고 기다렸다가 터지는 순간부터 구르지 않고 밀려난다', () => {
    const { prev, game, events } = blast({}, 'down')
    const blastFrom = kegStart(events, moveSeconds(events, NO_SWAMP)) + KEG.flash

    expect(playerFrame(prev, game, events, at(events, blastFrom - 0.02))).toMatchObject({
      x: 1,
      y: 1,
      level: 1,
    })
    const sliding = playerFrame(prev, game, events, at(events, blastFrom + WIND.slide / 2))
    expect(sliding.x).toBeCloseTo(0.5, 1)
    expect(sliding.level).toBe(1)
    expect(sliding.angle).toBeCloseTo(0.24)
    expect(playerFrame(prev, game, events, 1)).toMatchObject({ x: 0, y: 1, level: 1 })
  })

  it('밀릴 자리가 막히면 터지는 순간 기울었다 돌아온다', () => {
    const stage: Partial<Stage> = {
      heights: [
        [1, 1, 2, 0, 0],
        [2, 1, 0, 1, 0],
        [0, 0, 0, 0, 0],
      ],
    }
    const { prev, game, events } = blast(stage, 'down')
    const blastFrom = kegStart(events, moveSeconds(events, NO_SWAMP)) + KEG.flash
    const lean = playerFrame(prev, game, events, at(events, blastFrom + WIND.brace / 2))

    expect(lean).toMatchObject({ x: 1, y: 1, direction: 'left' })
    expect(lean.angle).toBeCloseTo(0.24)
  })

  it('불 붙은 큐브가 화약통에 불을 옮기면 밀기 시간 안에 기울었다 돌아온다', () => {
    const prev = {
      ...createState({
        ...KEG_STAGE,
        heights: [[0, 0, 0, 0, 0]],
        fire: undefined,
        start: { x: 1, y: 0 },
        entities: [{ type: 'keg', x: 2, y: 0, fuse: true }],
      }),
      flame: 4,
    }
    const { state: game, events } = move(prev, 'right')

    expect(playerFrame(prev, game, events, at(events, 0.13)).angle).toBeCloseTo(0.24)
    expect(playerFrame(prev, game, events, at(events, 0.27)).angle).toBeCloseTo(0)
  })
})

describe('directionBetween', () => {
  it('두 칸 사이 방향을 돌려준다', () => {
    const at = { x: 1, y: 1 }

    expect(directionBetween(at, { x: 2, y: 1 })).toBe('right')
    expect(directionBetween(at, { x: 0, y: 1 })).toBe('left')
    expect(directionBetween(at, { x: 1, y: 2 })).toBe('down')
    expect(directionBetween(at, { x: 1, y: 0 })).toBe('up')
  })

  it('가로와 세로가 다 다르면 가로 방향을 먼저 본다', () => {
    expect(directionBetween({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe('right')
  })
})

describe('squashTransform', () => {
  it('눌리지 않으면 축만 돌렸다 되돌린다', () => {
    expect(squashTransform(10, 20, 30, 0)).toBe(
      'translate(10 20) rotate(30) scale(1 1) rotate(-30) translate(-10 -20)',
    )
  })

  it('다 눌리면 축 방향으로 늘고 직각 방향으로 줄어든다', () => {
    expect(squashTransform(0, 0, SLIDE_DEG, 1)).toBe(
      `translate(0 0) rotate(${SLIDE_DEG}) scale(1.24 0.84) rotate(${-SLIDE_DEG}) translate(0 0)`,
    )
  })

  it('늘어나는 축은 칸 윗면의 대각선이다', () => {
    expect(Math.tan((SLIDE_DEG * Math.PI) / 180)).toBeCloseTo(TILE.height / TILE.width)
  })
})

describe('playerFrame 눈에 들킨 수', () => {
  const p = (x: number, y: number) => ({ x, y })
  const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']
  const raised = (...cells: Point[]) =>
    EYE_STAGE.heights.map((row, y) =>
      row.map((h, x) => (cells.some((c) => c.x === x && c.y === y) ? 2 : h)),
    )
  const fire = ['.......', '.......', '.......', '.....#.', '.......']
  const kegs = [{ ...p(4, 3), fuse: false, lit: 0 }]

  type Played = ReturnType<typeof enterSight>

  // 시선 위 구덩이를 메워 온 칸까지 보이는 수
  const slipping = (): Played => {
    const heights = EYE_STAGE.heights.map((row, y) =>
      row.map((h, x) => (x === 3 && y === 2 ? -1 : h)),
    )
    const start = createState({ ...EYE_STAGE, heights })
    const prev = { ...start, player: p(5, 2), boxes: [p(4, 2)] }
    const { state: game, events } = move(prev, 'left')
    return { prev, game, events }
  }

  // 경우마다 그 수에 꼭 나는 이벤트
  const CASES: [string, object, Played][] = [
    ...DIRECTIONS.map((d): [string, object, Played] => [
      `${d} 평지`,
      { type: 'spotted', rise: 0 },
      enterSight(d),
    ]),
    ...DIRECTIONS.map((d): [string, object, Played] => [
      `${d} 높은 칸에서`,
      { type: 'spotted', rise: 1 },
      enterSight(d, { heights: raised(enterSight(d).prev.player) }),
    ]),
    ['물건을 밀며', { type: 'pushed' }, enterSight('up', {}, { boxes: [p(3, 2)] })],
    ...DIRECTIONS.map((d): [string, object, Played] => [
      `${d} 밝아지는`,
      { type: 'spotted', via: [], rise: 0 },
      throwBeside(d),
    ]),
    [
      '밝아지는 수에 들어왔던 칸으로 가며',
      { via: [p(3, 2)] },
      leaveSight({ heights: raised(p(4, 3), p(4, 1)) }),
    ],
    [
      '밝아지는 수에 해골을 밀며',
      { type: 'skullPushed', spotted: true },
      throwBeside('down', {}, { skulls: [p(3, 3)] }),
    ],
    [
      '밝아지는 수에 상자를 밀며',
      { type: 'boxShoved', result: 'slid' },
      throwBeside('down', {}, { boxes: [p(3, 3)] }),
    ],
    [
      '밝아지는 수에 뒤가 막힌 상자를 옆으로 튕기며',
      { type: 'boxShoved', to: p(2, 3) },
      throwInto('down', 'right', 'boxes'),
    ],
    [
      '밝아지는 수에 뒤가 막힌 해골을 옆으로 튕기며',
      { type: 'skullPushed', to: p(4, 3), spotted: true },
      throwInto('down', 'left', 'skulls'),
    ],
    ['구덩이를 메워 온 칸에서 또 튕기며', { type: 'spotted', via: [p(5, 2)] }, slipping()],
    ...BACKS.flatMap(([walk, heading]) =>
      [1, 3].flatMap((cells) =>
        [0, 1, 2].map((level): [string, object, Played] => [
          `${walk} 길을 ${cells}칸 되짚어 높이 ${level}의 ${heading} 옆으로`,
          { type: 'spotted', rise: level - 1 },
          throwBack(walk, heading, cells, level),
        ]),
      ),
    ),
    [
      '튕겨 나온 뒤 터지는',
      { type: 'blasted' },
      enterSight('up', { fire }, { burning: [p(5, 3)], kegs }),
    ],
  ]

  const framesOf = ({ prev, game, events }: Played) => {
    const count = Math.ceil(durationOf(events) / 0.004)
    return Array.from({ length: count + 1 }, (_, i) => playerFrame(prev, game, events, i / count))
  }

  it.each(CASES)('%s 수의 큐브는 온 칸에서 끝 칸까지 끊기지 않고 간다', (_, happened, played) => {
    const frames = framesOf(played)
    const spots = frames.map(({ x, y, level, lift }) => [
      (x - y) * 52,
      (x + y) * 26 - level * TILE.layer - lift,
    ])

    expect(played.events).toContainEqual(expect.objectContaining(happened))
    expect(frames[0]).toMatchObject(played.prev.player)
    expect(frames.at(-1)).toMatchObject(played.game.player)
    for (let i = 1; i < spots.length; i += 1) {
      const [a, b] = [spots[i - 1], spots[i]]
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThan(5)
    }
  })

  it.each(BACKS)(
    '%s 길을 되짚어 %s 옆으로 가는 큐브는 비스듬히 가지 않고 멈추지 않는다',
    (...way) => {
      for (const cells of [1, 3]) {
        const { prev, game, events } = throwBack(...way, cells)
        const { from, to } = throwOf(events)!
        const total = durationOf(events)
        const at = (s: number) => playerFrame(prev, game, events, s / total)

        for (let s = from + 0.05; s < to - 0.05; s += 0.01) {
          const [a, b] = [at(s), at(s + 0.01)]
          expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(0.015)
          expect(Math.min(Math.abs(b.x % 1), Math.abs(b.y % 1))).toBeCloseTo(0)
        }
      }
    },
  )

  it('다 들어선 뒤 잠깐 멈췄다 튕겨 나온다', () => {
    const { prev, game, events } = enterSight('up')
    const { from, to } = throwOf(events)!
    const at = (s: number) => playerFrame(prev, game, events, s / durationOf(events))

    expect(at(0.12).y).toBeCloseTo(2.5)
    for (const s of [0.24, from - 0.001]) expect(at(s).y).toBeCloseTo(2)
    expect(at((from + to) / 2).y).toBeCloseTo(2.5)
  })

  it('튕겨 나온 뒤 터지는 화약통에는 온 칸에서 밀려난다', () => {
    const { prev, game, events } = enterSight('up', { fire }, { burning: [p(5, 3)], kegs })
    const { to } = throwOf(events)!
    const at = (s: number) => playerFrame(prev, game, events, s / durationOf(events))

    expect(events.some((e) => e.type === 'blasted')).toBe(true)
    expect(at(to)).toMatchObject({ ...p(3, 3), level: 1 })
    expect(game.player).toEqual(p(2, 3))
  })
})
