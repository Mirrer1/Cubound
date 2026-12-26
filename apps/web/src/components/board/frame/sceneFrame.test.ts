import { describe, expect, it } from 'vitest'

import { pullLanes } from '../view'
import { movingBox } from './boxFrame'
import { playerFrame } from './cubeFrame'
import { type Chain, NO_CHAIN } from './curveFrame'
import { guideRect, stepRects } from './guideFrame'
import { SECONDS, same } from './pathFrame'
import { restartDrop } from './restartFrame'
import { sceneFrame } from './sceneFrame'
import { SKULL, skullTouch } from './skullFrame'
import { swampTime } from './swampFrame'
import {
  HOOK_STAGE,
  LOCK_STAGE,
  PLUG_STAGE,
  SLUICE_STAGE,
  WHIRL_STAGE,
  hookShot,
  lastMove,
  onLine,
} from './testStages'
import { tetherFrames } from './tetherFrame'
import { SLUICE, durationOf, hookShotOf, sluiceStart } from './timeFrame'
import { createState, move } from '@/game/rules'
import type { Direction, GameEvent, GameState, Guide, Point, Stage } from '@/game/types'

// (1,0) 상자를 오른쪽으로 미는 판
const BOX_STAGE: Stage = {
  version: 1,
  id: 'test-scene-frame',
  heights: [[0, 0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [{ type: 'box', x: 1, y: 0 }],
}

const sceneOf = (
  game: GameState,
  prevGame: GameState | null,
  events: GameEvent[],
  t: number,
  more: {
    restarting?: boolean
    guideCell?: Point
    guide?: Guide
    guideNight?: GameState
    prevEvents?: GameEvent[]
    chain?: Chain
  } = {},
) =>
  sceneFrame({
    game,
    prevGame,
    events,
    prevEvents: more.prevEvents ?? [],
    t,
    chain: more.chain ?? NO_CHAIN,
    restarting: more.restarting ?? false,
    swampSeconds: swampTime(prevGame, game),
    trams: [],
    filled: [],
    lanes: pullLanes(game.stage),
    guideCell: more.guideCell,
    guide: more.guide,
    guideNight: more.guideNight ?? null,
  })

describe('sceneFrame', () => {
  it('멈춘 판은 진행이 끝난 값과 지금 상태를 모은다', () => {
    const game = createState(BOX_STAGE)
    const scene = sceneOf(game, null, [], 1)
    expect(scene.moving).toBe(false)
    expect(scene.before).toBe(game)
    expect(scene.progress).toBe(1)
    expect(scene.stepT).toBe(1)
    expect(scene.box).toBeNull()
    expect(scene.cube).toEqual(playerFrame(null, game, [], 1, NO_CHAIN))
    expect(scene.cubeCell).toEqual({ x: 0, y: 0 })
  })

  it('움직이는 중에는 앞 상태와 요소 frame 결과를 그 순간 값으로 모은다', () => {
    const { prev, game, events } = lastMove(BOX_STAGE, ['right'])
    const scene = sceneOf(game, prev, events, 0.5)
    expect(scene.moving).toBe(true)
    expect(scene.before).toBe(prev)
    expect(scene.progress).toBe(0.5)
    expect(scene.cube).toEqual(playerFrame(prev, game, events, 0.5, NO_CHAIN))
    expect(scene.box).toEqual(movingBox(prev, game, events, 0.5, NO_CHAIN))
    expect(scene.tethers).toEqual(
      tetherFrames({ prev, game, box: scene.box, t: 0.5, dropping: false }),
    )
  })

  it('재시작으로 내려앉는 동안은 앞 상태 없이 큐브를 들어 올린 높이로 둔다', () => {
    const { game: moved } = lastMove(BOX_STAGE, ['right'])
    const game = createState(BOX_STAGE)
    const scene = sceneOf(game, moved, [], 0.5, { restarting: true })
    const drop = restartDrop(0.5, 0, game.boxes.length)
    expect(scene.dropping).toBe(true)
    expect(scene.cubeDrop).toEqual(drop)
    expect(scene.cube).toEqual(playerFrame(null, game, [], 0.5, NO_CHAIN))
    expect(scene.cubeLevel).toBe(scene.cube.level + drop.lift)
  })

  it('재시작 연출이 끝나면 내려앉는 값이 없다', () => {
    const game = createState(BOX_STAGE)
    const scene = sceneOf(game, game, [], 1, { restarting: true })
    expect(scene.dropping).toBe(false)
    expect(scene.cubeDrop).toBeNull()
  })

  it('가이드 단계가 있으면 그 단계가 비추는 사각형, 없으면 빈 목록을 낸다', () => {
    const game = createState(BOX_STAGE)
    const cell = { x: 1, y: 0 }
    const guide = { id: 'box', target: cell }
    const scene = sceneOf(game, null, [], 1, { guideCell: cell, guide })

    expect(scene.guides).toEqual(stepRects(game, guide, cell, { x: 0, y: 0 }))
    expect(scene.guides).toHaveLength(1)
    expect(sceneOf(game, null, [], 1).guides).toEqual([])
  })

  it('큐브를 비추는 가이드는 굴러가는 큐브를 따라간다', () => {
    const { prev, game, events } = lastMove({ ...BOX_STAGE, entities: [] }, ['right'])
    const guide = { id: 'move', target: { x: 0, y: 0 } }
    const leftAt = (t: number) =>
      sceneOf(game, prev, events, t, { guideCell: game.player, guide }).guides[0].x

    expect(leftAt(0)).toBeLessThan(leftAt(0.5))
    expect(leftAt(0.5)).toBeLessThan(leftAt(1))
  })
})

describe('sceneFrame 버섯', () => {
  it('벽 너머로 날아가는 동안은 벽을 흐리지 않고 다 내려앉은 뒤 흐린다', () => {
    const prev = createState({
      version: 1,
      id: 'test-scene-hop',
      heights: [[0, 0, 0, 0, 2, 0, 0]],
      start: { x: 6, y: 0 },
      goal: { x: 0, y: 0 },
      entities: [],
      mushroom: ['.....#.'],
    })
    const { state, events } = move(prev, 'left')
    const flying = Array.from({ length: 100 }, (_, i) => i / 100).filter(
      (t) => playerFrame(prev, state, events, t, NO_CHAIN).x < 4,
    )

    expect(state.player).toEqual({ x: 3, y: 0 })
    expect(flying.length).toBeGreaterThan(0)
    for (const t of flying) {
      expect(sceneOf(state, prev, events, t).faded).not.toContainEqual({ x: 4, y: 0 })
    }
    expect(sceneOf(state, prev, events, 1).faded).toContainEqual({ x: 4, y: 0 })
  })

  it('벽 너머로 날아가는 상자도 다 내려앉은 뒤 벽을 흐린다', () => {
    const prev = createState({
      version: 1,
      id: 'test-scene-box-hop',
      heights: [
        [0, 0, 0, 2, 0, 0, 0],
        [0, 0, 2, 0, 0, 0, 0],
      ],
      start: { x: 6, y: 0 },
      goal: { x: 0, y: 0 },
      entities: [{ type: 'box', x: 5, y: 0 }],
      mushroom: ['....#..'],
    })
    const { state, events } = move(prev, 'left')
    const flying = Array.from({ length: 100 }, (_, i) => i / 100).filter(
      (t) => movingBox(prev, state, events, t, NO_CHAIN) !== null,
    )

    expect(state.boxes).toEqual([{ x: 2, y: 0 }])
    expect(flying.length).toBeGreaterThan(0)
    for (const t of flying) {
      expect(sceneOf(state, prev, events, t).faded).not.toContainEqual({ x: 3, y: 0 })
    }
    expect(sceneOf(state, prev, events, 1).faded).toContainEqual({ x: 3, y: 0 })
  })
})

describe('sceneFrame 마개', () => {
  it('마개 수의 상자는 떠오르는 상자 연출과 고리 대신 빨려 드는 상자로 그린다', () => {
    const { prev, game, events } = lastMove(PLUG_STAGE, ['down'])
    const scene = sceneOf(game, prev, events, 0.5)

    expect(scene.box).toBeNull()
    expect(scene.ripple).toBeNull()
    expect(scene.whirl.boxes.map((frame) => frame.to)).toEqual([{ x: 1, y: 2 }])
  })
})

describe('sceneFrame 끌린 배', () => {
  it('밀어 띄운 상자는 끌려가기 시작하면 끌린 배 그림이 이어받는다', () => {
    const stage: Stage = { ...WHIRL_STAGE, start: { x: 5, y: 3 } }
    const { prev, game, events } = lastMove(stage, ['up'])
    const at = (t: number) => sceneOf(game, prev, events, t)

    expect(at(0.2).box).not.toBeNull()
    expect(at(0.7).box).toBeNull()
  })

  // 물 높이 1, x 1 세로줄이 물이고 (1,3) 소용돌이, (1,1) 배에 탄 큐브가 오른쪽 땅으로 내리는 판
  const DISMOUNT_STAGE: Stage = {
    version: 1,
    id: 'test-scene-dismount',
    heights: [
      [1, 0, 1],
      [1, 0, 1],
      [1, 0, 1],
      [1, 0, 1],
    ],
    water: 1,
    start: { x: 0, y: 1 },
    goal: { x: 2, y: 3 },
    entities: [
      { type: 'whirlpool', x: 1, y: 3 },
      { type: 'box', x: 1, y: 1 },
    ],
  }

  // 물 높이 1, (1,0) 소용돌이 앞 (1,1)에 멈춘 배, 큐브는 (0,1) 땅에서 오르고 아래 (1,2)로 저어 감
  const LEAN_STAGE: Stage = {
    ...DISMOUNT_STAGE,
    id: 'test-scene-lean',
    heights: [
      [1, 0, 1],
      [1, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
    ],
    entities: [
      { type: 'whirlpool', x: 1, y: 0 },
      { type: 'box', x: 1, y: 1 },
    ],
  }

  it('소용돌이 앞 흔들리는 배에 오르는 동안 큐브 쏠림이 차오르고 탄 채로는 그대로 쏠린다', () => {
    const { prev, game, events } = lastMove(LEAN_STAGE, ['right'])

    expect(sceneOf(game, prev, events, 0.5).cubeLean).toEqual({ toward: 'up', amp: 0.5 })
    expect(sceneOf(game, null, [], 1).cubeLean).toEqual({ toward: 'up', amp: 1 })
    expect(sceneOf(createState(LEAN_STAGE), null, [], 1).cubeLean).toBeNull()
  })

  it('탄 채 저어 떠나는 동안 큐브와 배의 쏠림이 같이 풀린다', () => {
    const { prev, game, events } = lastMove(LEAN_STAGE, ['right', 'down'])
    const scene = sceneOf(game, prev, events, 0.5)

    expect(scene.cubeLean).toEqual({ toward: 'up', amp: 0.5 })
    expect(scene.rowLean).toEqual(scene.cubeLean)
    expect(sceneOf(game, null, [], 1).rowLean).toBeNull()
  })

  it('큐브가 내린 배가 같은 깊이 옆 칸으로 끌려가는 동안 큐브는 같은 깊이 맨 뒤에 그린다', () => {
    const { prev, game, events } = lastMove(DISMOUNT_STAGE, ['right', 'right'])

    expect(sceneOf(game, prev, events, 0.8).cube.last).toBe(true)
    expect(sceneOf(game, null, [], 1).cube.last).toBeFalsy()
  })
})

describe('sceneFrame 수위', () => {
  it('장치에서 배로 내려선 큐브는 배에 앉은 뒤 수면과 같이 내려간다', () => {
    const { prev, game, events } = lastMove(SLUICE_STAGE, ['left', 'down'])
    const at = (seconds: number) => sceneOf(game, prev, events, seconds / durationOf(events))
    const start = sluiceStart(events)!

    expect(at(start).cubeLevel).toBeCloseTo(2)
    expect(at(start + SLUICE.tap + SLUICE.level / 2).cubeLevel).toBeCloseTo(1.5)
    expect(at(start + SLUICE.tap + SLUICE.level / 2).sluice.waterAt(game.player)).toBeCloseTo(1.5)
    expect(at(durationOf(events)).cubeLevel).toBeCloseTo(1)
  })

  it('갑문 판의 가이드는 장치와 물길이 닿는 두 웅덩이 칸을 같이 감싼다', () => {
    const game = createState(LOCK_STAGE)
    const scene = sceneOf(game, null, [], 1, { guideCell: { x: 3, y: 1 } })
    const pools = [2, 3, 4].map((x) => guideRect(game, { x, y: 1 }))

    expect(scene.lockGuide).not.toBeNull()
    for (const rect of pools) {
      expect(scene.lockGuide!.x).toBeLessThanOrEqual(rect.x)
      expect(scene.lockGuide!.y).toBeLessThanOrEqual(rect.y)
      expect(scene.lockGuide!.x + scene.lockGuide!.width).toBeGreaterThanOrEqual(
        rect.x + rect.width,
      )
      expect(scene.lockGuide!.y + scene.lockGuide!.height).toBeGreaterThanOrEqual(
        rect.y + rect.height,
      )
    }
    expect(
      sceneOf(createState(SLUICE_STAGE), null, [], 1, { guideCell: { x: 0, y: 0 } }).lockGuide,
    ).toBeNull()
  })
})

describe('sceneFrame 집', () => {
  // 높이 2 길 끝 (4,0) 집, 아래 줄은 잠기는 줄이라 넷째 수에 밀물이 참
  const TIDE_HOME: Stage = {
    ...BOX_STAGE,
    heights: [
      [2, 2, 2, 2, 2],
      [1, 1, 1, 1, 1],
    ],
    water: 1,
    rules: { tide: true },
    start: { x: 0, y: 0 },
    goal: { x: 4, y: 0 },
    entities: [],
  }

  it('집에 닿는 수에 물이 바뀌어도 집이 안 잠기면 큐브는 닿자마자 집에 든다', () => {
    const { prev, game, events } = lastMove(TIDE_HOME, ['right', 'right', 'right', 'right'])
    const at = (seconds: number) => seconds / durationOf(events)

    expect(game.cleared).toBe(true)
    expect(events.some((e) => e.type === 'sluice')).toBe(true)
    expect(sceneOf(game, prev, events, at(SECONDS.moved / 2)).home).toBe(false)
    expect(sceneOf(game, prev, events, at(SECONDS.moved + 0.02)).home).toBe(true)
    expect(sceneOf(game, prev, events, at(SECONDS.moved + 0.02)).moving).toBe(true)
  })

  it('집에 닿는 수에 숯이 재가 되어도 큐브는 닿자마자 집에 든다', () => {
    const ash: Stage = {
      ...BOX_STAGE,
      heights: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      fire: ['.*.', '.#.'],
      start: { x: 0, y: 0 },
      goal: { x: 2, y: 0 },
      entities: [],
    }
    const { prev, game, events } = lastMove(ash, ['right', 'right'])
    const at = (seconds: number) => seconds / durationOf(events)

    expect(game.cleared).toBe(true)
    expect(events.some((e) => e.type === 'ashed')).toBe(true)
    expect(durationOf(events)).toBeGreaterThan(SECONDS.moved)
    expect(sceneOf(game, prev, events, at(SECONDS.moved / 2)).home).toBe(false)
    expect(sceneOf(game, prev, events, at(SECONDS.moved + 0.02)).home).toBe(true)
  })
})

describe('sceneFrame 해골', () => {
  it('높은 문 뒤에서 열리기를 기다리는 해골은 제 칸 차례, 걷기 시작하면 문 칸 차례로 그린다', () => {
    const stage: Stage = {
      ...BOX_STAGE,
      id: '22-96',
      heights: [
        [0, 0, 0, 0, 0, 0, 0, 0],
        [-1, -1, -1, -1, -1, -1, -1, 0],
      ],
      start: { x: 7, y: 0 },
      goal: { x: 7, y: 1 },
      entities: [
        { type: 'skull', x: 1, y: 0 },
        { type: 'skull', x: 2, y: 0 },
        { type: 'switch', x: 0, y: 0, target: 'a' },
        { type: 'door', x: 3, y: 0, id: 'a' },
      ],
    }
    const prev = { ...createState(stage), moves: 5 }
    const { state: game, events } = move(prev, 'left')
    const total = durationOf(events)
    const enter = skullTouch(events, { x: 2, y: 0 }, 0).leave!
    const cell = (s: number) =>
      sceneOf(game, prev, events, s / total).skullFrames.find((f) => same(f.to, { x: 3, y: 0 }))
        ?.cell

    expect(events.some((e) => e.type === 'skullWalked' && e.bySkull)).toBe(true)
    for (const s of [0.01, SKULL.walk, enter - 0.01]) expect(cell(s)).toEqual({ x: 2, y: 0 })
    expect(cell(enter + 0.01)).toEqual({ x: 3, y: 0 })
  })
})

describe('sceneFrame 화로', () => {
  // (1,0) 화로, 상자 (2,0)을 화로 너머로 밀고 (1,1) 화로로 미는 판
  const BRAZIER_STAGE: Stage = {
    ...BOX_STAGE,
    heights: [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
    ],
    fire: ['.@...', '.@...'],
    entities: [{ type: 'box', x: 2, y: 0 }],
  }

  it('화로 위 큐브는 그릇 높이만큼 위, 올라서는 동안 이어서', () => {
    const game = createState(BRAZIER_STAGE)
    const { prev, game: on, events } = lastMove(BRAZIER_STAGE, ['right'])
    const flat = sceneOf(game, null, [], 1).cubeSink
    expect(sceneOf(on, prev, events, 1).cubeSink).toBeCloseTo(flat - 8)
    const rising = sceneOf(on, prev, events, 0.2).cubeSink
    expect(rising).toBeLessThan(flat)
    expect(rising).toBeGreaterThan(flat - 8)
    expect(sceneOf(on, prev, events, 1).cubeHeat.length).toBeGreaterThan(0)
    expect(sceneOf(game, null, [], 1).cubeHeat).toEqual([])
  })

  it('화로로 밀리는 상자도 그릇 높이까지 이어서 오름', () => {
    const stage: Stage = {
      ...BRAZIER_STAGE,
      start: { x: 3, y: 1 },
      entities: [{ type: 'box', x: 2, y: 1 }],
    }
    const plain: Stage = { ...stage, fire: ['.....', '.....'] }
    const lifted = lastMove(stage, ['left'])
    const flat = lastMove(plain, ['left'])
    const y = ({ prev, game, events }: typeof flat, t: number) =>
      sceneOf(game, prev, events, t).boxFrames[0].y
    expect(y(lifted, 0.5) - y(flat, 0.5)).toBeLessThan(-1)
    expect(y(lifted, 0.5) - y(flat, 0.5)).toBeGreaterThan(-8)
  })
})

describe('sceneFrame 갈고리가 나가는 수', () => {
  const LINKED = { in: true, out: true }

  it('다음 입력이 기다려도 큐브는 갈고리 칸에 부드럽게 멈춘다', () => {
    const { prev, game, events } = hookShot('right')
    const at = (s: number, chain: Chain) =>
      sceneOf(game, prev, events, s / durationOf(events), { chain }).cube.x

    expect(at(0.2, LINKED)).toBeCloseTo(at(0.2, { in: true, out: false }))
    expect(at(0.2, LINKED)).toBeGreaterThan(5.9)
  })

  it('갈고리가 나간 다음 수는 이어 달리지 않고 멈춘 데서 출발한다', () => {
    const { game: prev, events: prevEvents } = hookShot('right')
    const { state: game, events } = move(prev, 'right')
    const at = (more: Parameters<typeof sceneOf>[4]) =>
      sceneOf(game, prev, events, 0.1, { chain: LINKED, ...more }).cube.x

    expect(at({ prevEvents })).toBeLessThan(at({}))
    expect(at({ prevEvents })).toBeCloseTo(at({ chain: { in: false, out: true } }))
  })

  it.each<Direction>(['right', 'down', 'left', 'up'])(
    '%s 한꺼번에 끌려오는 상자와 해골과 화약통은 저마다 걸친 앞 칸에서 따로 움직인다',
    (direction) => {
      const [box, skull, spot] = [2, 4, 6].map((n) => onLine(direction, n))
      const keg = { ...spot, fuse: false, lit: 0 }
      const { prev, game, events } = hookShot(
        direction,
        { boxes: [box], skulls: [skull], kegs: [keg] },
        { rules: { pierce: true } },
      )
      const { drag, down, end } = hookShotOf(events)!.times
      const at = (s: number) => {
        const { boxFrames, skullFrames, kegFrames } = sceneOf(
          game,
          prev,
          events,
          s / durationOf(events),
        )
        return [boxFrames, skullFrames, kegFrames]
      }
      const seats = [1, 2, 3].map((n) => onLine(direction, n))

      for (const s of [0, (drag + down) / 2, down, end - 0.001]) {
        expect(at(s).map((frames) => frames.length)).toEqual([1, 1, 1])
        expect(at(s).map(([frame]) => frame.to)).toEqual(seats)
      }
      expect(at(0).map(([frame]) => frame.cell)).toEqual([box, skull, spot])
      expect(at(down).map(([frame]) => frame.cell)).toEqual(seats)
      expect(at(durationOf(events)).map((frames) => frames.length)).toEqual([0, 0, 0])
    },
  )

  it('끌려오는 상자는 다 앉은 뒤에야 떠난 자리 대신 앉은 자리 앞 벽을 흐린다', () => {
    const heights = HOOK_STAGE.heights.map((row, y) =>
      row.map((h, x) => (x === 7 ? ([0, 0, 0, 3, 0, 2, 1][y] ?? h) : h)),
    )
    const { prev, game, events } = hookShot('up', { boxes: [onLine('up', 4)] }, { heights })
    const { drag, down, seated } = hookShotOf(events)!.times
    const walls = [drag, down, seated - 0.001, seated + 0.001].map((s) => {
      const { faded } = sceneOf(game, prev, events, s / durationOf(events))
      return [3, 5].map((y) => faded.some((p) => same(p, { x: 7, y })))
    })

    expect(walls).toEqual([
      [true, false],
      [true, false],
      [true, false],
      [false, true],
    ])
  })

  it('갈고리 칸에서 민 상자가 바로 앞에서 걸리면 미는 그림과 걸린 그림이 겹치지 않는다', () => {
    const { prev, game, events } = hookShot('right', { boxes: [onLine('right', 0)] })

    expect(events.map((e) => e.type)).toEqual(expect.arrayContaining(['pushed', 'hooked']))
    for (let i = 0; i <= 20; i++) {
      const { boxFrames, hook } = sceneOf(game, prev, events, (i / 20) * 0.99)
      const moving = hook !== null && hook.now < hookShotOf(events)!.times.end
      expect(boxFrames).toHaveLength(moving ? 1 : 0)
    }
  })

  it.each<Direction>(['right', 'down', 'left', 'up'])(
    '%s 큐브는 다 올라선 때부터 갈고리 칸에 그린다',
    (direction) => {
      const { prev, game, events } = hookShot(direction, { boxes: [onLine(direction, 4)] })
      const { start, end } = hookShotOf(events)!.times

      for (let s = start; s < end; s += 0.02) {
        const { cube } = sceneOf(game, prev, events, s / durationOf(events))
        expect(cube.cell).toEqual({ x: 6, y: 6 })
      }
    },
  )
})
