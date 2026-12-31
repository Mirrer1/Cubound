import { describe, expect, it } from 'vitest'

import {
  BAR_HEIGHT,
  BRAZIER,
  CUBE,
  KEG_SHAPE,
  PIT_FLOOR,
  PLATE,
  POST,
  SKULL_SIZE,
  barPieces,
  pileReach,
} from '../view'
import { TAP } from '../view'
import { restPose } from './barFrame'
import {
  burnRect,
  cameraGuideStep,
  followGuide,
  guideNearCube,
  guideRect,
  hiddenGuide,
  lockFocus,
  lockRect,
  pairRect,
  seenBridge,
  stepRects,
} from './guideFrame'
import {
  EYE_STAGE,
  LOCK_STAGE,
  NIGHT_STAGE,
  SKULL_STAGE,
  SLUICE_STAGE,
  WHIRL_STAGE,
} from './testStages'
import { TILE, toScreen } from '@/game/iso'
import { createState } from '@/game/rules'
import type { GameState, Guide, Point, Stage } from '@/game/types'

const FLAT: Stage = {
  version: 1,
  id: 'test-guide',
  heights: [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 2 },
  entities: [],
}

const MID = { x: 1, y: 1 }

// 사각형 위, 아래와 윗면 중심 사이 거리
const spanOf = (game: GameState, p: Point, surface = 0) => {
  const rect = guideRect(game, p)
  const center = toScreen(p, 0).y - surface
  return { above: center - rect.y, below: rect.y + rect.height - center }
}

describe('guideRect', () => {
  it('그림자 다리 칸은 이어진 다리 전부를 다리 윗면 높이에서 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [2, -1, -1, -1, 2],
        [2, -1, -1, -1, 2],
      ],
      shadow: ['.222.', '.....'],
      start: { x: 0, y: 0 },
      goal: { x: 4, y: 1 },
    }
    const game = createState(stage)
    const rect = guideRect(game, { x: 2, y: 0 })
    expect(guideRect(game, { x: 1, y: 0 })).toEqual(rect)
    const ends = [toScreen({ x: 1, y: 0 }, 2), toScreen({ x: 3, y: 0 }, 2)]
    expect(rect.x).toBeCloseTo(ends[0].x - TILE.width / 2 - 12)
    expect(rect.x + rect.width).toBeCloseTo(ends[1].x + TILE.width / 2 + 12)
    expect(rect.y).toBeCloseTo(ends[0].y - TILE.height / 2 - 12)
    expect(rect.y + rect.height).toBeGreaterThan(ends[1].y + TILE.height / 2 + 12)
  })

  it('막대는 차지한 두 칸을 다 감싸고 좌우는 받침 끝까지, 위는 막대 높이까지 올린다', () => {
    const game = createState({ ...FLAT, entities: [{ type: 'bar', x: 0, y: 1, axis: 'x' }] })
    const rect = guideRect(game, MID)
    expect(guideRect(game, { x: 0, y: 1 })).toEqual(rect)
    expect(rect.x).toBeCloseTo(toScreen({ x: -0.32, y: 1.18 }, 0).x - 12)
    expect(rect.x + rect.width).toBeCloseTo(toScreen({ x: 1.32, y: 0.82 }, 0).x + 12)
    expect(toScreen(MID, 0).y - rect.y).toBeGreaterThan(BAR_HEIGHT + 12)
  })

  it('서 있는 숯 벽은 칸이 아닌 숯 더미 둘레만 감싼다', () => {
    const stage = {
      ...FLAT,
      heights: [
        [1, 1, 1],
        [1, 1, -1],
        [1, -1, -1],
      ],
      fire: ['.*.', '.#.', '...'],
    }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y - TILE.layer
    expect(rect.width).toBeCloseTo(TILE.width * 0.8 + 24)
    expect(rect.y).toBeCloseTo(center - pileReach() - 12)
    expect(rect.y + rect.height).toBeCloseTo(center + (TILE.width * 0.8) / 4 + 12)
  })

  it('불씨는 칸이 아닌 화덕 둘레만 감싼다', () => {
    const stage = { ...FLAT, fire: ['...', '.*.', '...'] }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y
    expect(rect.width).toBeCloseTo(TILE.width * 0.6 + 24)
    expect(rect.y).toBeCloseTo(center - (TILE.width * 0.6) / 4 - 12)
    expect(rect.y + rect.height).toBeCloseTo(center + (TILE.width * 0.6) / 4 + 12)
  })

  it('말뚝은 칸이 아닌 말뚝 둘레만 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [1, 1, 0],
        [1, 1, 0],
        [1, 1, 0],
      ],
      water: 1,
      entities: [
        { type: 'box', x: 2, y: 1 },
        { type: 'post', ...MID, length: 1, boat: { x: 2, y: 1 } },
      ],
    }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0)
    const top = center.y - TILE.layer
    const foot = (TILE.width * POST.width) / 4
    expect(rect.x + rect.width / 2).toBeCloseTo(center.x)
    expect(rect.width).toBeCloseTo(TILE.width * POST.width + 48)
    expect(rect.y).toBeCloseTo(top - POST.height - foot - 24)
    expect(rect.y + rect.height).toBeCloseTo(top + foot + 24)
  })

  it('화약통은 칸이 아닌 통 둘레만 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 0, -1],
        [0, -1, -1],
      ],
      entities: [{ type: 'keg', ...MID }],
    }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y
    const tip =
      center - KEG_SHAPE.bodyHeight - KEG_SHAPE.lidHeight - (TILE.width * KEG_SHAPE.lid) / 4
    expect(rect.width).toBeCloseTo(TILE.width * KEG_SHAPE.body + 48)
    expect(rect.y).toBeCloseTo(tip - 24)
    expect(rect.y + rect.height).toBeCloseTo(center + (TILE.width * KEG_SHAPE.body) / 4 + 24)
  })

  it('해골 칸은 머리통 둘레만 감싼다', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'skull', ...MID }] }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y
    const top = center - SKULL_SIZE.height - (TILE.width * SKULL_SIZE.crown) / 4
    expect(rect.width).toBeCloseTo(TILE.width * SKULL_SIZE.head + 24)
    expect(rect.y).toBeCloseTo(top - 12)
    expect(rect.y + rect.height).toBeCloseTo(center + (TILE.width * SKULL_SIZE.head) / 4 + 12)
  })

  it('재가 된 숯 벽 칸은 빈 칸과 같다', () => {
    const stage = { ...FLAT, fire: ['.*.', '.#.', '...'] }
    expect(guideRect({ ...createState(stage), ashes: [MID] }, MID)).toEqual(
      guideRect(createState(FLAT), MID),
    )
  })

  it('숯 다리 칸은 장작 판 두께만 옆면으로 넣는다', () => {
    const stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 1, -1],
        [0, -1, -1],
      ],
      fire: ['.*.', '.=.', '...'],
    }

    expect(spanOf(createState(stage), MID, TILE.layer).below).toBe(
      spanOf(createState(FLAT), MID).below + TILE.lip,
    )
  })

  it('빈 칸은 윗면 마름모에 사방 같은 여백을 둔다', () => {
    const rect = guideRect(createState(FLAT), MID)
    const center = toScreen(MID, 0)
    const margin = center.x - TILE.width / 2 - rect.x
    expect(rect.width).toBe(TILE.width + margin * 2)
    expect(rect.height).toBe(TILE.height + margin * 2)
    expect(rect.y + rect.height / 2).toBe(center.y)
  })

  it('높은 칸은 높이만큼 위에서 재고 앞 칸보다 높은 옆면만 아래에 넣는다', () => {
    const stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 2, 1],
        [0, 0, 0],
      ],
    }
    const span = spanOf(createState(stage), MID, 2 * TILE.layer)
    const flat = spanOf(createState(FLAT), MID)
    expect(span.above).toBe(flat.above)
    expect(span.below).toBe(flat.below + 2 * TILE.layer)
  })

  it('앞이 빈 칸은 그쪽 옆면을 넣지 않는다', () => {
    const stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 1, -1],
        [0, -1, -1],
      ],
    }
    const span = spanOf(createState(stage), MID, TILE.layer)
    expect(span.below).toBe(spanOf(createState(FLAT), MID).below)
  })

  it('대각선 앞 칸이 가린 옆면 아래쪽은 넣지 않는다', () => {
    const open = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 2, 0],
        [0, 0, 0],
      ],
    }
    const covered = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 2, 0],
        [0, 0, 1],
      ],
    }
    const full = spanOf(createState(open), MID, 2 * TILE.layer).below
    expect(spanOf(createState(covered), MID, 2 * TILE.layer).below).toBeLessThan(full)
  })

  it('바닥 없는 구덩이 칸은 앞이 비면 팬 바닥 깊이만큼 넣는다', () => {
    const open = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, -1, -1],
        [0, -1, -1],
      ],
    }
    const closed = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, -1, 0],
        [0, 0, 0],
      ],
    }
    const flat = spanOf(createState(FLAT), MID).below
    expect(spanOf(createState(open), MID).below).toBe(flat + PIT_FLOOR)
    expect(spanOf(createState(closed), MID).below).toBe(flat)
  })

  it('물 칸은 바닥이 아닌 수면 높이에서 잰다', () => {
    const game = createState(WHIRL_STAGE)
    const whirl = { x: 1, y: 1 }
    const rect = guideRect(game, whirl)
    const surface = toScreen(whirl, WHIRL_STAGE.water!).y + 6
    const flat = guideRect(createState(FLAT), MID)
    expect(rect.y - surface).toBe(flat.y - toScreen(MID, 0).y)
  })

  it('뜬 상자는 수면 위로 낮아 위쪽 여유를 늘리지 않는다', () => {
    const game = createState(WHIRL_STAGE)
    const water = spanOf(game, { x: 2, y: 1 }, 24)
    const boat = spanOf(game, { x: 3, y: 1 }, 24)
    expect(boat.above).toBe(water.above)
  })

  it('큐브는 제 높이만큼 위쪽을 늘린다', () => {
    const game = createState({ ...FLAT, start: MID })
    const flat = spanOf(createState(FLAT), MID)
    const reach = TILE.layer + (TILE.width * TILE.layer) / TILE.height / 4 - TILE.height / 2
    expect(spanOf(game, MID).above).toBe(flat.above + reach)
  })

  it('땅 위 상자는 칸 대신 상자 둘레만 감싼다', () => {
    const at = { x: 2, y: 1 }
    const game = createState({ ...FLAT, entities: [{ type: 'box' as const, ...at }] })
    const rect = guideRect(game, at)
    const center = toScreen(at, 0)
    const cube = TILE.width * CUBE
    expect(rect.x).toBe(center.x - cube / 2 - 12)
    expect(rect.width).toBe(cube + 24)
    expect(rect.y).toBe(center.y - TILE.layer - cube / 4 - 12)
    expect(rect.y + rect.height).toBe(center.y + cube / 4 + 12)
  })

  it('화로는 그릇 윗면까지, 그 위 큐브와 상자는 그릇 높이만큼 더 위를 감싼다', () => {
    const stage = { ...FLAT, fire: ['...', '.@@', '...'] }
    const empty = spanOf(createState(FLAT), MID).above
    const bowl = BRAZIER.height + (TILE.width * BRAZIER.bowl) / 4 - TILE.height / 2
    expect(spanOf(createState(stage), MID).above).toBe(empty + bowl)
    const cube = spanOf(createState({ ...FLAT, start: MID }), MID).above
    expect(spanOf(createState({ ...stage, start: MID }), MID).above).toBe(cube + BRAZIER.height)
    const boxed = { ...stage, entities: [{ type: 'box' as const, x: 2, y: 1 }] }
    const box = spanOf(createState({ ...FLAT, entities: boxed.entities }), { x: 2, y: 1 }).above
    expect(spanOf(createState(boxed), { x: 2, y: 1 }).above).toBe(box + BRAZIER.height)
  })

  it('얼음 돌은 돌 가운데를 사각형 가운데에 두고 윗면까지 감싼다', () => {
    const stage = { ...FLAT, entities: [{ type: 'iceStone' as const, ...MID }] }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y
    const tip = center - 26 - (TILE.width * 0.28) / 4
    const foot = center + (TILE.width * 0.64) / 4
    expect(rect.y + rect.height / 2).toBeCloseTo((tip + foot) / 2)
    expect(rect.y + rect.height).toBeCloseTo(center + TILE.height / 2 + 12)
  })

  it('바닥에 놓인 씨앗은 칸이 아닌 씨앗 둘레만 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 0, -1],
        [0, -1, 0],
      ],
      entities: [{ type: 'seed', ...MID }],
    }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0)
    expect(rect.x + rect.width / 2).toBeCloseTo(center.x)
    expect(rect.width).toBeCloseTo(TILE.width * 0.24 + 48)
    expect(rect.y).toBeCloseTo(center.y - 11 - (TILE.width * 0.13) / 4 - 24)
    expect(rect.y + rect.height).toBeCloseTo(center.y + (TILE.width * 0.24) / 4 + 24)
  })

  it('짝 칸도 앞 구덩이 쪽 옆면을 빼서 윗면 가운데가 사각형 가운데', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 0, -1],
        [0, -1, 0],
      ],
      entities: [
        { type: 'warp', id: 'pair', ...MID },
        { type: 'warp', id: 'pair', x: 2, y: 0 },
      ],
    }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0).y
    expect(rect.y + rect.height / 2).toBeCloseTo(center)
    expect(rect.y + rect.height).toBeCloseTo(center + TILE.height / 2 + 12)
  })

  it('짝 칸은 낮은 바닥 쪽으로 드러난 옆면을 넣는다', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 1, 0],
        [0, 0, 0],
      ],
      entities: [
        { type: 'warp', id: 'pair', ...MID },
        { type: 'warp', id: 'pair', x: 2, y: 0 },
      ],
    }
    const { above, below } = spanOf(createState(stage), MID, TILE.layer)
    expect(above).toBeCloseTo(TILE.height / 2 + 12)
    expect(below).toBeCloseTo(TILE.height / 2 + TILE.layer + 12)
  })

  it('닫힌 문은 솟은 높이를 넣고 열린 문은 넣지 않는다', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'door', id: 'a', x: 1, y: 1 },
        { type: 'switch', target: 'a', x: 0, y: 1 },
      ],
    }
    const closed = spanOf(createState(stage), MID)
    const open = spanOf(createState({ ...stage, start: { x: 0, y: 1 } }), MID)
    expect(closed.above - open.above).toBe(
      TILE.layer + PLATE.rise + (TILE.width * PLATE.scale) / 4 - TILE.height / 2,
    )
    expect(open.above).toBe(spanOf(createState(FLAT), MID).above)
  })

  it('갈고리 칸은 서 있는 갈고리 꼭대기 27px까지 위만 늘린다', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'hook', x: 1, y: 1 }] }
    const hook = spanOf(createState(stage), MID)
    const flat = spanOf(createState(FLAT), MID)
    expect(hook.above - flat.above).toBeCloseTo(27 - TILE.height / 2, 0)
    expect(hook.below).toBe(flat.below)
  })

  it('버섯은 칸이 아닌 갓 둘레만 감싸고 갓이 솟은 만큼 위로 늘린다', () => {
    const stage = { ...FLAT, mushroom: ['...', '.#.', '...'] }
    const rect = guideRect(createState(stage), MID)
    const flat = guideRect(createState(FLAT), MID)
    expect(rect.width).toBeLessThan(flat.width)
    expect(rect.y).toBeLessThan(flat.y)
  })

  it('바닥 사다리는 칸이 아닌 사다리 둘레만 감싼다', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'ladder', ...MID }] }
    const rect = guideRect(createState(stage), MID)
    const center = toScreen(MID, 0)
    expect(rect.x + rect.width / 2).toBeCloseTo(center.x)
    expect(rect.width).toBeCloseTo(TILE.width * 0.68 + 24)
    expect(rect.y + rect.height).toBeCloseTo(center.y + (TILE.width * 0.68) / 4 + 12)
  })

  it('올라간 승강 발판은 한 층 위에서 잰다', () => {
    const stage: Stage = {
      ...FLAT,
      start: { x: 0, y: 0 },
      entities: [
        { type: 'lift', id: 'a', x: 1, y: 1 },
        { type: 'switch', target: 'a', x: 0, y: 0 },
      ],
    }
    const raised = guideRect(createState(stage), MID)
    const flat = guideRect(createState(FLAT), MID)
    expect(raised.y).toBe(flat.y - TILE.layer)
  })

  it('뒤쪽 벽에 기댄 사다리는 앞쪽 벽에 기댄 사다리보다 높이 닿는다', () => {
    const game = createState(FLAT)
    const leaning = (direction: 'up' | 'down') =>
      spanOf({ ...game, leaningLadders: [{ ...MID, direction }] }, MID).above
    expect(leaning('up') - leaning('down')).toBe(TILE.height / 2)
  })
})

describe('guideRect 수위 장치', () => {
  it('빈 장치 칸은 꼭지 바퀴 윗면까지 감싼다', () => {
    const game = createState({ ...SLUICE_STAGE, start: { x: 2, y: 0 } })
    const rect = guideRect(game, { x: 0, y: 0 })
    const top =
      toScreen({ x: 0, y: 0 }, 2).y - TAP.height - TAP.wheelDepth - (TILE.width * TAP.wheel) / 4

    expect(rect.y).toBeLessThanOrEqual(top - 12)
  })
})

describe('guideRect 승강 발판', () => {
  it('승강 발판은 맞닿은 스위치까지 한 사각형으로 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'switch', x: 1, y: 0, target: 'a' },
        { type: 'switch', x: 0, y: 2, target: 'a' },
        { type: 'lift', id: 'a', ...MID },
      ],
    }
    const game = createState(stage)
    const lift = guideRect(createState(FLAT), MID)
    const lever = guideRect(game, { x: 1, y: 0 })
    const rect = guideRect(game, MID)
    expect(rect.y).toBe(lever.y)
    expect(rect.y + rect.height).toBe(lift.y + lift.height)
    expect(rect.x).toBe(Math.min(lift.x, lever.x))
  })
})

describe('pairRect', () => {
  it('짝 칸은 짝의 사각형, 짝도 문도 아니면 null', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'warp', id: 'pair', ...MID },
        { type: 'warp', id: 'pair', x: 2, y: 0 },
      ],
    }
    const game = createState(stage)
    expect(pairRect(game, MID)).toEqual(guideRect(game, { x: 2, y: 0 }))
    expect(pairRect(game, { x: 0, y: 0 })).toBeNull()
  })

  it('문은 그 문을 여는 스위치의 사각형', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'switch', x: 0, y: 0, target: 'gate' },
        { type: 'door', id: 'gate', ...MID },
      ],
    }
    const game = createState(stage)
    expect(pairRect(game, MID)).toEqual(guideRect(game, { x: 0, y: 0 }))
  })
})

describe('lockFocus', () => {
  it('갑문 판은 장치 칸, 아니면 null', () => {
    expect(lockFocus(LOCK_STAGE)).toEqual({ x: 3, y: 1 })
    expect(lockFocus(SLUICE_STAGE)).toBeNull()
  })
})

describe('lockRect', () => {
  // 넓게 퍼진 두 웅덩이, 장치 (3,1)에서 곧은 물길이 (2,1)과 (4,1)에 닿음
  const WIDE: Stage = {
    ...LOCK_STAGE,
    heights: [
      [2, 2, 2, 2, 2, 2, 2],
      [0, 0, 1, 2, 1, 0, 0],
      [0, 2, 2, 2, 2, 2, 0],
    ],
  }
  const union = (game: GameState, cells: Point[]) => {
    const rects = cells.map((p) => guideRect(game, p))
    const left = Math.min(...rects.map((r) => r.x))
    const top = Math.min(...rects.map((r) => r.y))
    return {
      x: left,
      y: top,
      width: Math.max(...rects.map((r) => r.x + r.width)) - left,
      height: Math.max(...rects.map((r) => r.y + r.height)) - top,
    }
  }

  it('물길이 있으면 장치와 물길, 물길이 닿는 두 웅덩이 칸만 감싼다', () => {
    const game = createState(WIDE)

    expect(lockRect(game)).toEqual(
      union(game, [
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
      ]),
    )
  })

  it('물길이 없으면 두 웅덩이 칸을 다 감싼다', () => {
    const game = createState({ ...WIDE, entities: [{ type: 'sluice', x: 3, y: 0 }] })
    const pools = WIDE.heights.flatMap((row, y) =>
      row.flatMap((h, x) => (h >= 0 && h <= 1 ? [{ x, y }] : [])),
    )

    expect(lockRect(game)).toEqual(union(game, pools))
  })
})

describe('burnRect', () => {
  const BURN_STAGE: Stage = {
    version: 1,
    id: 'test-burn',
    heights: [
      [2, 2, 2],
      [2, 2, 2],
    ],
    fire: ['...', '.@.'],
    start: { x: 0, y: 0 },
    goal: { x: 2, y: 0 },
    entities: [{ type: 'box', x: 1, y: 0 }],
    rules: { burnBox: true },
  }

  it('상자와 맞닿은 화로까지 감싸고 기둥 옆면은 넣지 않는다', () => {
    const game = createState(BURN_STAGE)
    const rect = burnRect(game, { x: 1, y: 0 })
    const box = guideRect(game, { x: 1, y: 0 })
    const brazier = guideRect(game, { x: 1, y: 1 })

    expect(rect.x).toBe(Math.min(box.x, brazier.x))
    expect(rect.x + rect.width).toBe(Math.max(box.x + box.width, brazier.x + brazier.width))
    expect(rect.y).toBe(box.y)
    expect(rect.y + rect.height).toBeLessThanOrEqual(brazier.y + brazier.height)
  })
})

describe('cameraGuideStep', () => {
  const guides = [
    { id: 'box', target: { x: 1, y: 0 } },
    { id: 'restart', target: 'restart' as const },
    { id: 'goal', target: { x: 2, y: 0 } },
  ]

  it('칸 단계는 그 단계를 비춘다', () => {
    expect(cameraGuideStep(guides, 0)).toBe(0)
    expect(cameraGuideStep(guides, 2)).toBe(2)
  })

  it('화면 요소 단계는 앞의 칸 단계 자리를 유지한다', () => {
    expect(cameraGuideStep(guides, 1)).toBe(0)
  })

  it('앞에 칸 단계가 없으면 그 단계를 돌려준다', () => {
    expect(cameraGuideStep([{ id: 'moves', target: 'moves' as const }], 0)).toBe(0)
  })
})

describe('guideNearCube', () => {
  const game = createState(FLAT)

  it('큐브 옆 칸은 가까운 칸이다', () => {
    expect(guideNearCube(game, { x: 2, y: 1 }, { ...MID, level: 0 })).toBe(true)
  })

  it('큐브에서 화면 가로로 두 칸 넘게 떨어진 칸은 먼 칸이다', () => {
    expect(guideNearCube(game, { x: 2, y: 0 }, { x: 0, y: 2, level: 0 })).toBe(false)
  })
})

describe('hiddenGuide', () => {
  const at = (stage: Stage, moves: number): GameState => ({ ...createState(stage), moves })
  const hidden = (game: GameState, target: Guide['target']) =>
    hiddenGuide(game, { id: 'test', target })
  const { start, goal } = SKULL_STAGE
  const skull = { x: 4, y: 1 }

  it('어두운 동안 안 보이는 대상은 그 칸', () => {
    const cells = [0, 3, 4, 7, 8, 12].map((moves) => hidden(at(SKULL_STAGE, moves), goal))

    expect(cells).toEqual([null, null, goal, goal, null, goal])
  })

  it('어둠에서 스스로 보이는 큐브와 해골은 옮겨 간 자리에서도 null', () => {
    const game = at(SKULL_STAGE, 5)
    const walked = { ...game, player: { x: 1, y: 1 }, skulls: [{ x: 3, y: 1 }] }

    expect([start, skull].map((target) => hidden(game, target))).toEqual([null, null])
    expect([start, skull].map((target) => hidden(walked, target))).toEqual([null, null])
  })

  it('그림자 다리 칸은 null', () => {
    const stage = { ...NIGHT_STAGE, heights: [[0, -1, 0]], shadow: ['.0.'] }

    expect(hidden(at(stage, 4), { x: 1, y: 0 })).toBeNull()
  })

  it('밀려 간 물건은 지금 있는 칸', () => {
    const [box, pushed] = [2, 3].map((x) => ({ x, y: 0 }))
    const game = at({ ...SKULL_STAGE, entities: [{ type: 'box', ...box }] }, 4)

    expect(hidden(game, box)).toEqual(box)
    expect(hidden({ ...game, boxes: [pushed] }, box)).toEqual(pushed)
  })

  it('덜 어둡게 남는 눈 칸은 null', () => {
    expect(hidden(at(EYE_STAGE, 4), { x: 0, y: 2 })).toBeNull()
  })

  it('화면 숫자를 비추는 단계와 단계가 없을 때는 null', () => {
    const game = at(SKULL_STAGE, 5)

    expect([hidden(game, 'night'), hiddenGuide(game, undefined)]).toEqual([null, null])
  })
})

describe('seenBridge', () => {
  const stage = { ...NIGHT_STAGE, heights: [[0, -1, -1, 0, -1]], shadow: ['.00.0'] }
  const seen = (moves: number, x: number) =>
    seenBridge({ ...createState(stage), moves }, { id: 'a', target: { x, y: 0 } })

  it('어두운 판의 가이드가 비추는 이어진 다리 칸 전부', () => {
    expect(seen(4, 2)).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
    ])
  })

  it('밝은 판과 다리가 아닌 칸과 가이드가 없을 때는 빈 목록', () => {
    const dark = { ...createState(stage), moves: 4 }

    expect([seen(0, 2), seen(4, 0), seenBridge(dark, undefined)]).toEqual([[], [], []])
  })
})

describe('guideRect 눈', () => {
  const EYE = { x: 0, y: 2 }
  const game = createState(EYE_STAGE)
  const near = toScreen(EYE, 1)

  it('밝을 때는 눈과 그 눈이 보는 바로 앞 칸 윗면을 같은 여백으로 감싼다', () => {
    const rect = guideRect(game, EYE)
    const front = toScreen({ x: 1, y: 2 }, 1)

    // 돌판 폭 0.7칸, 눈알 꼭대기 46px와 오르내리는 2px와 윗면 반 13px
    expect(rect.x).toBeCloseTo(near.x - TILE.width * 0.35 - 12)
    expect(near.y - rect.y).toBeCloseTo(46 + 2 + 13 + 12)
    expect(rect.x + rect.width).toBeCloseTo(front.x + TILE.width / 2 + 12)
    expect(rect.y + rect.height).toBeCloseTo(front.y + TILE.height / 2 + 12)
  })

  it('다 가려 보는 칸이 없거나 어두우면 눈 둘레만 감싼다', () => {
    const blocked = guideRect({ ...game, boxes: [{ x: 1, y: 2 }] }, EYE)
    const dark = guideRect({ ...game, moves: 4 }, EYE)

    expect(dark).toEqual(blocked)
    expect(dark.width).toBeCloseTo(TILE.width * 0.7 + 24)
    expect(dark.y + dark.height).toBeCloseTo(near.y + (TILE.width * 0.7) / 4 + 12)
  })
})

describe('followGuide', () => {
  const BOXED: Stage = { ...FLAT, entities: [{ type: 'box', x: 1, y: 1 }] }
  const follow = (game: GameState, target: Point = MID) => followGuide(game, { id: 'test', target })

  it('출발 칸을 비추는 단계는 문구와 상관없이 지금 큐브 자리', () => {
    const game: GameState = { ...createState(BOXED), player: { x: 1, y: 0 } }

    expect(follow(game, { x: 0, y: 0 })).toEqual({ x: 1, y: 0 })
  })

  it('밀려서 목록 차례가 바뀐 상자도 처음 그 상자 자리', () => {
    const stage: Stage = {
      ...BOXED,
      entities: [...BOXED.entities, { type: 'box', x: 0, y: 2 }],
    }
    const game: GameState = {
      ...createState(stage),
      boxes: [
        { x: 0, y: 2 },
        { x: 2, y: 1 },
      ],
    }

    expect(follow(game)).toEqual({ x: 2, y: 1 })
  })

  it('제자리에 그대로 있는 다른 상자가 더 가까워도 밀린 상자 자리', () => {
    const stage: Stage = {
      ...BOXED,
      entities: [...BOXED.entities, { type: 'box', x: 1, y: 0 }],
    }
    const game: GameState = {
      ...createState(stage),
      boxes: [
        { x: 1, y: 0 },
        { x: 2, y: 2 },
      ],
    }

    expect(follow(game)).toEqual({ x: 2, y: 2 })
  })

  it('물건이 줄면 남은 같은 종류 중 처음 칸에서 가장 가까운 것, 다 사라지면 처음 칸', () => {
    const stage: Stage = {
      ...BOXED,
      entities: [...BOXED.entities, { type: 'box', x: 0, y: 0 }, { type: 'box', x: 1, y: 2 }],
    }
    const game: GameState = {
      ...createState(stage),
      boxes: [
        { x: 0, y: 0 },
        { x: 1, y: 2 },
      ],
    }

    expect(follow(game)).toEqual({ x: 1, y: 2 })
    expect(follow({ ...game, boxes: [] })).toEqual(MID)
  })

  it('하나도 안 남은 상자는 메운 바닥이나 탄 자국 중 처음 칸에서 가까운 곳', () => {
    const filled: Stage = {
      ...BOXED,
      heights: [
        [0, 0, -1],
        [0, 0, 0],
        [0, 0, 0],
      ],
    }
    const heights = filled.heights.map((row) => row.map((h) => Math.max(h, 0)))
    const game: GameState = { ...createState(filled), heights, boxes: [] }

    expect(follow(game)).toEqual({ x: 2, y: 0 })
    expect(follow({ ...game, charred: [{ x: 1, y: 2 }] })).toEqual({ x: 1, y: 2 })
    expect(follow({ ...game, boxes: [{ x: 0, y: 2 }] })).toEqual({ x: 0, y: 2 })
  })

  it('하나도 안 남은 화약통은 터진 자국', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'keg', ...MID }] }
    const game: GameState = { ...createState(stage), kegs: [], scorched: [{ x: 2, y: 1 }] }

    expect(follow(game)).toEqual({ x: 2, y: 1 })
  })

  it('해골 가이드는 걸어간 해골 자리를 비춘다', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'skull', x: 1, y: 1 }] }
    const game: GameState = { ...createState(stage), skulls: [{ x: 2, y: 1 }] }

    expect(follow(game)).toEqual({ x: 2, y: 1 })
  })

  it('보스 해골은 더 가까운 보통 해골 대신 보스 해골 자리', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'skull', x: 1, y: 1, boss: true },
        { type: 'skull', x: 0, y: 2 },
        { type: 'skull', x: 2, y: 0 },
      ],
    }
    const game: GameState = {
      ...createState(stage),
      skulls: [
        { x: 2, y: 2, boss: true },
        { x: 1, y: 1 },
      ],
    }

    expect(follow(game)).toEqual({ x: 2, y: 2 })
  })

  it('심지 화약통이 터지면 보통 화약통 대신 남은 심지 화약통 자리', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'keg', x: 1, y: 1, fuse: true },
        { type: 'keg', x: 1, y: 0 },
        { type: 'keg', x: 0, y: 2, fuse: true },
      ],
    }
    const start = createState(stage)

    expect(follow({ ...start, kegs: start.kegs.slice(1) })).toEqual({ x: 0, y: 2 })
    expect(follow({ ...start, kegs: [start.kegs[1]], scorched: [{ x: 2, y: 2 }] })).toEqual({
      x: 2,
      y: 2,
    })
  })

  it('사다리는 들면 큐브, 기대 놓으면 놓은 칸', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'ladder', ...MID }] }
    const game: GameState = { ...createState(stage), player: { x: 2, y: 0 }, ladders: [] }

    expect(follow({ ...game, carrying: 'ladder' })).toEqual({ x: 2, y: 0 })
    expect(follow({ ...game, leaningLadders: [{ x: 2, y: 1, direction: 'up' }] })).toEqual({
      x: 2,
      y: 1,
    })
  })

  it('씨앗은 들면 큐브, 심으면 심은 칸, 다 솟으면 솟은 칸', () => {
    const stage: Stage = { ...FLAT, entities: [{ type: 'seed', ...MID }] }
    const game: GameState = { ...createState(stage), player: { x: 2, y: 0 }, seeds: [] }
    const risen = FLAT.heights.map((row) => [...row])
    risen[1][2] = 1

    expect(follow({ ...game, carrying: 'seed' })).toEqual({ x: 2, y: 0 })
    expect(follow({ ...game, planted: [{ x: 0, y: 1, left: 3, rises: 0 }] })).toEqual({
      x: 0,
      y: 1,
    })
    expect(follow({ ...game, heights: risen })).toEqual({ x: 2, y: 1 })
  })

  it('씨앗이 여럿이면 든 씨앗은 제자리 씨앗보다 먼저, 처음 칸에서 솟은 씨앗보다는 나중', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'seed', ...MID },
        { type: 'seed', x: 1, y: 0 },
      ],
    }
    const held: GameState = {
      ...createState(stage),
      player: { x: 2, y: 2 },
      carrying: 'seed',
      seeds: [{ x: 1, y: 0 }],
    }
    const risen = FLAT.heights.map((row) => [...row])
    risen[1][1] = 1

    expect(follow(held)).toEqual({ x: 2, y: 2 })
    expect(follow({ ...held, seeds: [], heights: risen })).toEqual(MID)
  })

  it('쇠막대는 막대가 차지한 칸, 움직이는 발판은 지금 선 칸', () => {
    const bar: Stage = { ...FLAT, entities: [{ type: 'bar', x: 0, y: 1, axis: 'x' }] }
    const start = createState(bar)
    const turned: GameState = { ...start, bars: [{ ...start.bars[0], x: 2, y: 1, dir: 'down' }] }
    const cells = [MID, { x: 2, y: 1 }]
    const tram: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, -1, -1],
        [0, 0, 0],
      ],
      entities: [{ type: 'tram', id: 'a', ...MID, level: 0, cells, dir: 1 }],
    }
    const moved: GameState = { ...createState(tram), trams: [{ id: 'a', at: 1, dir: 1 }] }

    expect(follow(turned)).toEqual({ x: 2, y: 2 })
    expect(follow(moved)).toEqual({ x: 2, y: 1 })
  })

  it('무너진 칸과 탄 숯과 켜진 불씨는 남은 같은 종류 중 가장 가까운 칸', () => {
    const cracked = createState({ ...FLAT, cracks: ['...', '.11', '...'] })
    const cracks = cracked.cracks.map((c, i) => (i === 0 ? { ...c, left: -1 } : c))
    const burnt = createState({ ...FLAT, fire: ['.*.', '.##', '...'] })

    expect(follow(cracked)).toEqual(MID)
    expect(follow({ ...cracked, cracks })).toEqual({ x: 2, y: 1 })
    expect(follow({ ...burnt, ashes: [MID] })).toEqual({ x: 2, y: 1 })
    expect(follow({ ...burnt, sparks: [] }, { x: 1, y: 0 })).toEqual({ x: 1, y: 0 })
  })

  it('문과 빈 칸 같은 제자리 칸은 무엇이 올라와도 그대로', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'door', id: 'a', ...MID },
        { type: 'switch', target: 'a', x: 2, y: 2 },
        { type: 'box', x: 0, y: 1 },
      ],
    }
    const game: GameState = { ...createState(stage), player: MID, boxes: [{ x: 2, y: 0 }] }

    expect(follow(game)).toEqual(MID)
    expect(follow(game, { x: 2, y: 0 })).toEqual({ x: 2, y: 0 })
  })
})

describe('stepRects', () => {
  const NOWHERE = { x: 0, y: 0 }
  const rectsAt = (game: GameState, guide: Guide, cube = NOWHERE) =>
    stepRects(game, guide, followGuide(game, guide)!, cube)

  it('큐브를 비추는 단계는 그려진 큐브 자리를 감싼 사각형 하나', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'door', id: 'a', ...MID },
        { type: 'switch', target: 'a', x: 2, y: 0 },
      ],
    }
    const game: GameState = { ...createState(stage), player: MID }
    const drawn = { x: 40, y: 75 }
    const rects = rectsAt(game, { id: 'move', target: { x: 0, y: 0 } }, drawn)
    const cube = TILE.width * CUBE

    expect(rects).toHaveLength(1)
    expect(rects[0].x + rects[0].width / 2).toBeCloseTo(drawn.x)
    expect(rects[0].y).toBeCloseTo(drawn.y - TILE.layer - cube / 4 - 12)
    expect(rects[0].y + rects[0].height).toBeCloseTo(drawn.y + cube / 4 + 12)
  })

  it('큐브가 선 칸을 비추는 단계는 옆면이 드러난 높은 칸에 서도 처음 크기 그대로', () => {
    const stage: Stage = {
      ...FLAT,
      heights: [
        [0, 0, 0],
        [0, 2, 0],
        [0, 0, 0],
      ],
    }
    const guide = { id: 'trail', target: { x: 0, y: 0 } }
    const [first] = rectsAt(createState(stage), guide)
    const [high] = rectsAt({ ...createState(stage), player: MID }, guide)

    expect(high.height).toBeCloseTo(first.height)
    expect(high.y).toBeCloseTo(first.y + toScreen(MID, 2).y - toScreen({ x: 0, y: 0 }, 0).y)
  })

  it('화면 요소 단계는 사각형이 없다', () => {
    expect(stepRects(createState(FLAT), { id: 'moves', target: 'moves' }, MID, NOWHERE)).toEqual([])
  })

  it('문은 여는 스위치까지 두 칸을 비추고 스위치에 상자가 올라와도 칸 전체를 감싼다', () => {
    const lever = { x: 2, y: 2 }
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'door', id: 'a', ...MID },
        { type: 'switch', target: 'a', ...lever },
        { type: 'box', x: 0, y: 1 },
      ],
    }
    const guide = { id: 'door', target: MID }
    const pressed: GameState = { ...createState(stage), boxes: [lever] }

    expect(rectsAt(createState(stage), guide)).toHaveLength(2)
    expect(rectsAt(pressed, guide)[1].width).toBe(rectsAt(createState(stage), guide)[1].width)
    expect(rectsAt(pressed, guide)[1].y).toBeLessThan(rectsAt(createState(stage), guide)[1].y)
  })

  it('올라간 발판에 선 해골은 발판과 스위치 대신 한 층 위 해골만 감싼다', () => {
    const stage: Stage = {
      ...FLAT,
      entities: [
        { type: 'skull', x: 0, y: 1 },
        { type: 'lift', id: 'a', ...MID },
        { type: 'switch', target: 'a', x: 1, y: 0 },
      ],
    }
    const guide = { id: 'skull', target: { x: 0, y: 1 } }
    const still = rectsAt(createState(stage), guide)
    const raised = rectsAt({ ...createState(stage), player: { x: 1, y: 0 }, skulls: [MID] }, guide)
    const away = toScreen(MID, 1).y - toScreen({ x: 0, y: 1 }, 0).y

    expect(raised).toHaveLength(1)
    expect(raised[0].width).toBe(still[0].width)
    expect(raised[0].y).toBeCloseTo(still[0].y + away)
  })

  it('상자가 올라선 불씨 칸은 화덕 대신 상자까지 칸 전체를 감싼다', () => {
    const stage: Stage = { ...FLAT, fire: ['...', '.*.', '...'] }
    const guide = { id: 'spark', target: MID }
    const covered = rectsAt({ ...createState(stage), boxes: [MID] }, guide)[0]

    expect(covered.width).toBe(TILE.width + 24)
    expect(covered.y).toBeLessThan(toScreen(MID, 0).y - TILE.layer - 12)
  })
})

describe('stepRects 막대와 다리', () => {
  // 가운데 두 칸이 구덩이인 높이 1 길
  const PIT_STAGE: Stage = {
    ...FLAT,
    heights: [
      [1, 1, 1, 1, 1],
      [1, 1, -1, -1, 1],
      [1, 1, 1, 1, 1],
    ],
    entities: [{ type: 'bar', x: 0, y: 1, axis: 'x' }],
  }
  const guide = { id: 'bar', target: { x: 0, y: 1 } }
  const NOWHERE = { x: 0, y: 0 }

  // 그려진 막대 꼭짓점과 사각형 사이 여백, 왼쪽, 오른쪽, 위, 아래
  const marginsOf = (x: number) => {
    const start = createState(PIT_STAGE)
    const bar = { ...start.bars[0], x }
    const game: GameState = { ...start, bars: [bar] }
    const [rect] = stepRects(game, guide, followGuide(game, guide)!, NOWHERE)
    const points = barPieces(restPose(game, bar))
      .flatMap((piece) => piece.faces.flatMap((face) => face.points.split(' ')))
      .map((point) => point.split(',').map(Number))
    const xs = points.map(([px]) => px)
    const ys = points.map(([, py]) => py)
    return [
      Math.min(...xs) - rect.x,
      rect.x + rect.width - Math.max(...xs),
      Math.min(...ys) - rect.y,
      rect.y + rect.height - Math.max(...ys),
    ]
  }

  it.each([
    ['땅 위', 0],
    ['한쪽이 구덩이로 기운', 1],
    ['구덩이 위 다리가 된', 2],
  ])('%s 막대는 사방 여백을 두고 감싼다', (_, x) => {
    for (const margin of marginsOf(x)) {
      expect(margin).toBeGreaterThan(10)
      expect(margin).toBeLessThan(30)
    }
  })

  it('다리가 된 막대 위의 해골은 다리 높이에서 해골만 감싼다', () => {
    const stage: Stage = {
      ...PIT_STAGE,
      entities: [...PIT_STAGE.entities, { type: 'skull', x: 4, y: 1 }],
    }
    const start = createState(stage)
    const skull = { id: 'skull', target: { x: 4, y: 1 } }
    const game: GameState = {
      ...start,
      bars: [{ ...start.bars[0], x: 2 }],
      skulls: [{ x: 3, y: 1 }],
    }
    const [still] = stepRects(start, skull, { x: 4, y: 1 }, NOWHERE)
    const [crossing] = stepRects(game, skull, { x: 3, y: 1 }, NOWHERE)

    expect(crossing.width).toBe(still.width)
    expect(crossing.y - still.y).toBeCloseTo(
      toScreen({ x: 3, y: 1 }, 1).y - toScreen({ x: 4, y: 1 }, 1).y,
    )
  })

  it('그림자 다리는 다리에 선 큐브 머리까지 감싼다', () => {
    const stage: Stage = {
      ...NIGHT_STAGE,
      heights: [[2, -1, -1, 2]],
      shadow: ['.22.'],
      start: { x: 0, y: 0 },
      goal: { x: 3, y: 0 },
      entities: [],
    }
    const shadow = { id: 'shadow', target: { x: 1, y: 0 } }
    const game: GameState = { ...createState(stage), moves: 4, player: { x: 1, y: 0 } }
    const [rect] = stepRects(game, shadow, { x: 1, y: 0 }, NOWHERE)

    expect(rect.y).toBeCloseTo(
      toScreen({ x: 1, y: 0 }, 2).y - TILE.layer - (TILE.width * CUBE) / 4 - 12,
    )
  })
})
