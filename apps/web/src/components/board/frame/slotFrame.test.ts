import { describe, expect, it } from 'vitest'

import { pullLanes, veilMiddle } from '../view'
import { barKeys } from './barFrame'
import { boardCells } from './cellFrame'
import { cellLook } from './cellLookFrame'
import { NO_CHAIN } from './curveFrame'
import { type NightHold, guideNightOf } from './nightFrame'
import { sceneFrame } from './sceneFrame'
import { bridgeLooks } from './shadowFrame'
import { type Slot, sameSlot, slotFrame, slotOf } from './slotFrame'
import { swampTime } from './swampFrame'
import { carved, hookShot, onLine } from './testStages'
import { durationOf, hookShotOf } from './timeFrame'
import { TILE } from '@/game/iso'
import { createState, move } from '@/game/rules'
import type { Direction, GameEvent, GameState, Guide, Stage } from '@/game/types'

// 판 그리기와 같은 순서로 모은 그 순간 칸 값
const slotsOf = (
  game: GameState,
  prevGame: GameState | null,
  events: GameEvent[],
  t: number,
  hold?: NightHold,
  guide: { night: GameState | null; from: GameState | null; step?: Guide } = {
    night: null,
    from: null,
  },
) => {
  const { stage } = game
  const swampSeconds = swampTime(prevGame, game)
  const base = {
    game,
    prevGame,
    events,
    prevEvents: [],
    restarting: false,
    swampSeconds,
    guideNight: guide.night,
  }
  const scene = sceneFrame({
    ...base,
    t,
    chain: NO_CHAIN,
    trams: [],
    filled: [],
    lanes: pullLanes(stage),
  })
  const bridges = bridgeLooks(stage)
  const railDirs = new Map<string, string>()
  const bare = [barKeys(scene.bar), scene.hook?.bare, ...bridges.keys()].join(' ')
  const fillingKeys = scene.hook?.filling ?? ''
  const cells = boardCells(
    game.heights,
    scene.before.heights,
    railDirs,
    new Map(),
    fillingKeys,
    bare,
  )
  const lookOf = cellLook({
    stage,
    game,
    events,
    t,
    swampSeconds,
    fillingKeys,
    railDirs,
    scene,
    ambient: null,
  })
  const frame = slotFrame({
    game,
    prevGame,
    events,
    guideNight: guide.night,
    guideFrom: guide.from,
    guide: guide.step,
    hold,
    beat: null,
    bridges,
    lookOf,
    t,
    scene,
    cells,
  })
  return {
    frame,
    slot: (key: string) =>
      slotOf(
        frame,
        cells.find((c) => c.key === key)!,
      ),
  }
}

const after = (stage: Stage, dirs: Direction[]) => {
  let prev = createState(stage)
  let result = { state: prev, events: [] as GameEvent[] }
  for (const dir of dirs) {
    prev = result.state
    result = move(prev, dir)
  }
  return { prev, game: result.state, events: result.events }
}

const LINE: Stage = {
  version: 1,
  id: 'test-slot-frame',
  heights: [[0, 0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [],
}

// 21월드부터 도는 어둠 박자, 2칸 다리 하나
const NIGHT: Stage = {
  version: 1,
  id: '21-97',
  heights: [[0, 0, -1, 0, 0, 0, 0, 0]],
  shadow: ['..0.....'],
  start: { x: 0, y: 0 },
  goal: { x: 7, y: 0 },
  entities: [],
}

describe('slotFrame', () => {
  it('밝은 판은 어둠 막과 덮개 없음', () => {
    const { prev, game, events } = after(LINE, ['right'])
    const { frame, slot } = slotsOf(game, prev, events, 0.5)

    expect(frame.night).toBeNull()
    expect(frame.covers).toEqual([])
    expect(slot('3-0').veil).toBeNull()
  })

  it('큐브를 그리는 칸만 장면 값으로 얹어 그림', () => {
    const { prev, game, events } = after(LINE, ['right'])
    const { slot } = slotsOf(game, prev, events, 0.5)

    expect(slot('1-0').content).toBe(true)
    expect(slot('3-0').content).toBe(false)
  })

  it('어둠에는 칸마다 막, 다리 진하기는 다리 칸에만', () => {
    const { prev, game, events } = after(NIGHT, ['right', 'left', 'right', 'left'])
    const { frame, slot } = slotsOf(game, prev, events, 1)

    expect(frame.night?.bridge).toBeGreaterThan(0)
    expect(slot('2-0').shownBridge).toBe(frame.night?.bridge)
    expect(slot('4-0').shownBridge).toBe(0)
    expect(slot('4-0').veil).not.toBeNull()
    expect(frame.playerCover).not.toBeNull()
  })

  it('희미한 다리 칸에 상자가 빠지는 수에는 그 칸 다리만 옅어져 없어진다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, -1, -1, 0, 0, 0, 0]],
      shadow: ['..00....'],
      entities: [{ type: 'box', x: 1, y: 0 }],
    }
    const prev = { ...createState(stage), moves: 3 }
    const { state: game, events } = move(prev, 'right')
    const shown = (key: string) =>
      [0, 0.5, 1].map((t) => slotsOf(game, prev, events, t).slot(key).shownBridge)

    expect(game.heights[0][2]).toBe(0)
    const [start, middle, end] = shown('2-0')
    expect([start, end]).toEqual([0.5, 0])
    expect(middle).toBeGreaterThan(0)
    expect(middle).toBeLessThan(0.25)
    expect(shown('3-0')[2]).toBe(1)
  })

  it('다리에서 상자를 밀고 되돌아가는 수에 상자는 밀기 전보다 어두워지지 않고 밝아지기만 한다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, -1, -1, 0, 0, 0, 0]],
      shadow: ['..00....'],
    }
    const prev = {
      ...createState(stage),
      moves: 7,
      player: { x: 2, y: 0 },
      entry: { x: 1, y: 0 },
      boxes: [{ x: 3, y: 0 }],
    }
    const { state: game, events } = move(prev, 'right')
    const seen = Array.from({ length: 25 }, (_, i) => {
      const { frame, slot } = slotsOf(game, prev, events, i / 24)
      return (frame.boxCover?.opacity ?? slot('4-0').shade!.box!) * frame.night!.field
    })

    expect(game.player).toEqual({ x: 1, y: 0 })
    expect(seen[0]).toBeLessThan(1)
    expect(seen).toEqual([...seen].sort((a, b) => b - a))
  })

  it('멈춘 판에서 붙여 둔 어둠 그림은 밝은 수에도 칸마다 세기 0 막', () => {
    const { prev, game, events } = after(NIGHT, ['right', 'left'])
    const { frame, slot } = slotsOf(game, prev, events, 1, 'keep')

    expect(frame.night?.field).toBe(0)
    expect(slot('4-0').veil).not.toBeNull()
  })

  it('높은 데서 메운 칸 막은 그려지는 판 두께만큼만 내려간다', () => {
    const row = [1, 1, 1, 1, 1, 1, 1, 1]
    const stage: Stage = {
      ...NIGHT,
      heights: [row, row],
      shadow: undefined,
      cracks: ['...0....', '........'],
      start: { x: 3, y: 0 },
      goal: { x: 7, y: 1 },
      entities: [{ type: 'box', x: 5, y: 0 }],
    }
    const dirs: Direction[] = ['down', 'right', 'right', 'right', 'up', 'left', 'left', 'right']
    const { prev, game, events } = after(stage, dirs)
    const { slot } = slotsOf(game, prev, events, 0.5)

    expect(slot('3-0').veil?.depth).toBe(TILE.lip)
    expect(slot('2-0').veil?.depth).toBe(TILE.layer + TILE.lip)
  })

  it('어둠에서 숯 벽은 타는 동안만 장식 칸', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, 0, 0, 0, 0, 0, 0]],
      shadow: undefined,
      fire: ['...*#..#'],
    }
    const { prev, game, events } = after(stage, ['right', 'left', 'right', 'right', 'right'])
    const { slot } = slotsOf(game, prev, events, 1)

    expect(game.burning).toEqual([{ x: 4, y: 0 }])
    expect(slot('4-0').shade?.deco).toBe(true)
    expect(slot('7-0').shade?.deco).toBe(false)
  })

  it('숯 다리 칸 막과 칠 조각은 장작 판 두께만큼만 내려간다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[2, 2, 2, 2, 2, 2, 2, 2]],
      shadow: undefined,
      fire: ['..=.....'],
    }
    const { prev, game, events } = after(stage, ['right', 'left', 'right', 'left'])
    const { slot } = slotsOf(game, prev, events, 1)

    expect(slot('2-0').veil?.depth).toBe(TILE.lip)
    expect(slot('2-0').shade?.depth).toBe(TILE.lip)
  })
})

describe('slotOf 엘리베이터', () => {
  it('어둠에서 솟은 발판에 선 큐브 밑 발판은 다른 바닥처럼 밝다', () => {
    const made = createState({
      ...NIGHT,
      heights: [[0, 0, 0, 0, 0, 0]],
      shadow: undefined,
      start: { x: 1, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [
        { type: 'switch', x: 3, y: 0, target: 'a' },
        { type: 'box', x: 3, y: 0 },
        { type: 'lift', x: 1, y: 0, id: 'a' },
      ],
    })
    const game = { ...made, moves: 4 }
    const { slot } = slotsOf(game, game, [], 1)
    const lift = slot('1-0').shade
    const floor = slotsOf({ ...game, player: { x: 4, y: 0 } }, game, [], 1).slot('4-0').shade

    expect(game.player).toEqual({ x: 1, y: 0 })
    expect(veilMiddle(lift!.veil.split(',').map(Number))).toBeLessThan(
      veilMiddle(floor!.veil.split(',').map(Number)) + 0.05,
    )
  })

  it('큐브를 태우고 솟는 발판은 오르는 동안 다 솟은 때만큼 밝다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, 0, 0, 0, 0]],
      shadow: undefined,
      start: { x: 1, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [
        { type: 'switch', x: 3, y: 0, target: 'a' },
        { type: 'box', x: 2, y: 0 },
        { type: 'lift', x: 2, y: 0, id: 'a' },
      ],
    }
    const prev = { ...createState(stage), moves: 4 }
    const { state: game, events } = move(prev, 'right')
    const lit = (t: number) => {
      const s = slotsOf(game, prev, events, t).slot('2-0')
      return { h: s.look.h, veil: veilMiddle(s.shade!.veil.split(',').map(Number)) }
    }
    const end = lit(1)
    const rising = [0.5, 0.6, 0.7, 0.8, 0.9].map(lit).filter((v) => v.h > 0.1 && v.h < 0.9)

    expect(game.player).toEqual({ x: 2, y: 0 })
    expect(rising.length).toBeGreaterThan(0)
    for (const v of rising) expect(v.veil).toBeLessThan(end.veil + 0.05)
  })
})

describe('slotOf 가이드가 바꾼 어둠', () => {
  const floorAt = (moves: number) => {
    const game = { ...createState(NIGHT), moves }
    const guide = { night: guideNightOf(game, 'shadow'), from: game }
    return slotsOf(game, null, [], 1, undefined, guide).slot('2-0').bridgeFloor
  }

  it('밝게 보여 주는 동안에도 그림자 다리는 지금 박자의 진하기보다 옅어지지 않는다', () => {
    expect([3, 4, 7].map(floorAt)).toEqual([0.5, 1, 1])
  })

  it('밝은 박자는 어둠 세기만큼만, 가이드가 없으면 섞지 않는다', () => {
    const game = createState(NIGHT)

    expect(floorAt(0)).toBe(0)
    expect(slotsOf(game, null, [], 1).slot('2-0').bridgeFloor).toBeNull()
  })

  it('가이드가 비추는 다리만 더 밝게 표시한다', () => {
    const game = { ...createState(NIGHT), moves: 4 }
    const seenAt = (x: number) => {
      const step = { id: 'shadow', target: { x, y: 0 } }
      return slotsOf(game, null, [], 1, undefined, { night: null, from: null, step }).slot('2-0')
        .bridgeSeen
    }

    expect([2, 0].map(seenAt)).toEqual([true, false])
  })
})

describe('sameSlot', () => {
  const cell = { key: '1-1' }
  const base = (over: Partial<Slot> = {}) =>
    ({
      cell,
      look: { x: 1, y: 2, ice: { on: false } },
      content: false,
      sinkingBox: false,
      shownBridge: 0,
      bridgeFloor: null,
      bridgeLit: 0,
      bridge: undefined,
      bridgeBox: null,
      bareSkull: null,
      behindGoal: null,
      shade: { veil: '1', sides: '', inner: '', shut: '', depth: 8, deco: false, fall: 0 },
      veil: null,
      ...over,
    }) as unknown as Slot

  it('그릴 값이 같으면 새 묶음이어도 같은 칸', () => {
    expect(sameSlot(base(), base())).toBe(true)
  })

  it('빛 지도나 칸 모습이 바뀌면 다시 그림', () => {
    const lit = base({ shade: { ...base().shade!, veil: '0.5' } })
    expect(sameSlot(base(), lit)).toBe(false)
    expect(sameSlot(base(), base({ look: { x: 1, y: 3, ice: { on: false } } } as never))).toBe(
      false,
    )
  })

  it('칸 위 물건이 있는 칸은 늘 다시 그림', () => {
    expect(sameSlot(base({ content: true }), base({ content: true }))).toBe(false)
  })
})

describe('slotOf 무너지는 칸', () => {
  it('어둠에서 큐브가 내려서며 무너지는 칸 조각은 떠나기 전 빛에서 시작한다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[2, 2, 1, 1, 1, 1]],
      shadow: undefined,
      cracks: ['.1....'],
      start: { x: 0, y: 0 },
      goal: { x: 5, y: 0 },
    }
    const { prev, game, events } = after(stage, ['right', 'right'])
    const shift = (s: GameState) => ({ ...s, moves: s.moves + 2 })
    const { slot } = slotsOf(shift(game), shift(prev), events, 0.6)
    const shade = slot('1-0').shade!

    expect(slot('1-0').look.crack.broken).toBeGreaterThan(0)
    expect(veilMiddle(shade.veil.split(',').map(Number))).toBe(1)
    expect(shade.crumble).toBeLessThan(0.5)
  })

  it('무너지는 칸을 보는 옆면은 밟혀 내려앉은 동안도 무너지는 동안도 바깥 면이다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, 0, 0, 0]],
      shadow: undefined,
      cracks: ['..1..'],
      start: { x: 0, y: 0 },
      goal: { x: 4, y: 0 },
    }
    const shift = (s: GameState) => ({ ...s, moves: s.moves + 2 })
    const on = after(stage, ['right', 'right'])
    const off = after(stage, ['right', 'right', 'right'])
    const inner = ({ prev, game, events }: typeof on, t: number) =>
      slotsOf(shift(game), shift(prev), events, t).slot('1-0').shade?.inner

    expect(off.game.heights[0][2]).toBeLessThan(0)
    expect(inner(on, 1)).toBe('')
    for (const t of [0.05, 0.6, 1]) expect(inner(off, t)).toBe('')
  })
})

describe('slotOf 혼자인 칸', () => {
  it('어둠에서 상자가 처음 놓인 칸 옆 대각선 칸은 맞닿은 변에서 그 칸과 같은 빛이다', () => {
    const base = createState({
      ...NIGHT,
      heights: [
        [0, 0, 0],
        [-1, -1, 0],
      ],
      shadow: undefined,
      start: { x: 1, y: 0 },
      goal: { x: 0, y: 0 },
      entities: [{ type: 'box', x: 2, y: 0 }],
    })
    const { slot } = slotsOf({ ...base, moves: 5 }, null, [], 1)
    const grid = (key: string) => slot(key).shade!.veil.split(',').map(Number)

    expect(grid('2-1').slice(0, 8)).toEqual(grid('2-0').slice(56))
  })

  it('어둠에서 옆 숯 다리가 재가 되는 수의 혼자인 칸은 수 처음 빛에서 수 끝 빛으로만 바뀐다', () => {
    const base = createState({
      ...NIGHT,
      heights: [
        [-1, 0, -1, -1],
        [-1, 0, -1, -1],
        [-1, 0, 0, -1],
        [-1, -1, 0, -1],
      ],
      shadow: undefined,
      fire: ['.=..', '.=..', '....', '....'],
      start: { x: 2, y: 3 },
      goal: { x: 3, y: 3 },
      entities: [{ type: 'box', x: 2, y: 2 }],
    })
    const prev = { ...base, moves: 5, boxes: [], burning: [{ x: 1, y: 1 }] }
    const { state: game, events } = move(prev, 'up')
    const grid = (s: Slot) => {
      const values = s.shade!.veil.split(',').map(Number)
      return values.length === 1 ? Array<number>(64).fill(values[0]) : values
    }
    const start = grid(slotsOf(prev, null, [], 1).slot('1-2'))
    const at = (t: number) => grid(slotsOf(game, prev, events, t).slot('1-2'))
    const end = at(1)

    expect(game.heights[1][1]).toBeLessThan(0)
    at(0).forEach((v, k) => expect(v).toBeCloseTo(start[k], 1))
    for (const t of [0.02, 0.3, 0.6, 0.9])
      at(t).forEach((v, k) => {
        expect(v).toBeGreaterThan(Math.min(start[k], end[k]) - 0.01)
        expect(v).toBeLessThan(Math.max(start[k], end[k]) + 0.01)
      })
  })
})

describe('slotOf 밀려 온 상자', () => {
  it('불이 옆 칸으로 옮겨 붙는 수에 밀려 와 멈춘 상자는 수가 끝날 때까지 수 끝 빛이다', () => {
    const row = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    const stage: Stage = {
      ...NIGHT,
      heights: [row, row],
      shadow: undefined,
      fire: ['..*......', '..#######'],
      start: { x: 0, y: 0 },
      goal: { x: 8, y: 0 },
      entities: [{ type: 'box', x: 3, y: 0 }],
    }
    const { prev, game, events } = after(stage, ['right', 'right', 'right', 'right'])
    const shift = (s: GameState) => ({ ...s, moves: s.moves + 2 })
    const slot = (t: number) => slotsOf(shift(game), shift(prev), events, t).slot('5-0')
    const end = slot(1).shade!

    expect(events.some((e) => e.type === 'caught')).toBe(true)
    expect(slot(0.9).look.box).toBe(true)
    expect(slot(0.9).shade?.box).toBe(veilMiddle(end.veil.split(',').map(Number)))
  })
})

describe('slotOf 걸어 온 해골', () => {
  it('불이 꺼지는 수에 걸어 와 선 해골은 수가 끝날 때까지 수 끝 빛이다', () => {
    const row = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    const stage: Stage = {
      ...NIGHT,
      id: '22-97',
      heights: [row, row, row],
      shadow: undefined,
      fire: ['.........', '..#......', '.........'],
      start: { x: 0, y: 0 },
      goal: { x: 8, y: 0 },
      entities: [{ type: 'skull', x: 4, y: 1 }],
    }
    const [from, to, ember] = [
      { x: 4, y: 1 },
      { x: 3, y: 1 },
      { x: 2, y: 1 },
    ]
    const base = createState(stage)
    const prev = { ...base, moves: 5, burning: [ember] }
    const game = { ...base, moves: 6, player: { x: 0, y: 1 }, skulls: [to], ashes: [ember] }
    const events: GameEvent[] = [
      { type: 'moved', from: base.player, to: game.player },
      { type: 'skullWalked', from, to, rise: 0 },
      { type: 'ashed', cells: [ember] },
    ]
    const slot = (t: number) => slotsOf(game, prev, events, t).slot('3-1')
    const end = slot(1).shade!

    expect(slot(0.7).look.skull.on).toBe(true)
    expect(veilMiddle(slot(0.7).shade!.veil.split(',').map(Number))).not.toBe(
      veilMiddle(end.veil.split(',').map(Number)),
    )
    expect(slot(0.7).shade?.skull).toBe(veilMiddle(end.veil.split(',').map(Number)))
  })
})

describe('slotOf 다리 위에 선 해골', () => {
  it('막대 다리에 멈춰 선 해골을 다리 높이에 그린다', () => {
    const stage: Stage = {
      ...LINE,
      heights: [[1, 1, 1, -1, -1, 1]],
      goal: { x: 0, y: 0 },
      entities: [],
    }
    const game: GameState = {
      ...createState(stage),
      moves: 4,
      bars: [{ x: 3, y: 0, dir: 'right', length: 2, level: 1, heat: null }],
      skulls: [{ x: 4, y: 0 }],
    }
    const { slot } = slotsOf(game, game, [], 1)

    expect(slot('4-0').look.skull.on).toBe(true)
    expect(slot('4-0').bareSkull?.y).toBe(slot('4-0').cell.y - TILE.layer)
    expect(slot('4-0').bareSkull?.ground).toBe(0)
    expect(slot('3-0').bareSkull).toBeNull()
    expect(slot('5-0').bareSkull).toBeNull()
  })
})

describe('slotOf 문', () => {
  it('어둠에서 큐브가 떠나는 문 칸의 문은 수 전체에 걸쳐 앞 수 끝 빛에서 이번 수 끝 빛으로 옮겨 간다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, 0, 0, 0, 0]],
      shadow: undefined,
      start: { x: 3, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [
        { type: 'switch', target: 'a', x: 3, y: 0 },
        { type: 'door', id: 'a', x: 2, y: 0 },
      ],
    }
    const { prev, game, events } = after(stage, ['left', 'left'])
    const shift = (s: GameState) => ({ ...s, moves: s.moves + 3 })
    const slot = (t: number) => slotsOf(shift(game), shift(prev), events, t).slot('2-0')
    const middle = (s: Slot) => veilMiddle(s.shade!.veil.split(',').map(Number))
    const start = middle(slotsOf(shift(prev), null, [], 1).slot('2-0'))
    const end = middle(slot(1))
    const smooth = (t: number) => t * t * (3 - 2 * t)

    expect(slot(0).look.device.entity).toBe('door')
    expect(end - start).toBeGreaterThan(0.3)
    expect(slot(0).shade?.door).toBeCloseTo(start, 2)
    for (const t of [0.2, 0.5, 0.8])
      expect(slot(t).shade?.door).toBeCloseTo(start + (end - start) * smooth(t), 2)
    expect(slot(1).shade?.door).toBeUndefined()

    const on = after(stage, ['left'])
    const later = (s: GameState) => ({ ...s, moves: s.moves + 4 })
    expect(slotsOf(later(on.game), later(on.prev), on.events, 0.5).slot('2-0').shade?.door).toBe(
      undefined,
    )
  })
})

describe('slotOf 기댄 사다리', () => {
  it('어둠에서 기댄 사다리는 발 칸과 기댄 칸 중 밝은 쪽 빛이다', () => {
    const made = createState({
      ...NIGHT,
      heights: [[0, 0, 0, 0, 1, 1]],
      shadow: undefined,
      start: { x: 5, y: 0 },
      goal: { x: 0, y: 0 },
    })
    const game = {
      ...made,
      moves: 4,
      leaningLadders: [{ x: 3, y: 0, direction: 'right' as const }],
    }
    const { slot } = slotsOf(game, game, [], 1)
    const foot = slot('3-0').shade!
    const leaned = slot('4-0').shade!

    expect(foot.ladder).toBe(veilMiddle(leaned.veil.split(',').map(Number)))
    expect(foot.ladder).toBeLessThan(veilMiddle(foot.veil.split(',').map(Number)))
  })
})

describe('slotOf 사다리를 타는 수', () => {
  it('어둠이 내리며 사다리를 타는 수에도 사다리는 기댄 칸 빛보다 어둡지 않다', () => {
    const made = createState({
      ...NIGHT,
      heights: [[0, 0, 0, 0, 1, 1]],
      shadow: undefined,
      start: { x: 3, y: 0 },
      goal: { x: 0, y: 0 },
    })
    const prev = {
      ...made,
      moves: 3,
      leaningLadders: [{ x: 3, y: 0, direction: 'right' as const }],
    }
    const { state: game, events } = move(prev, 'right')

    expect(game.player).toEqual({ x: 4, y: 0 })
    for (const t of [0.1, 0.5, 1]) {
      const { slot } = slotsOf(game, prev, events, t)
      const leaned = veilMiddle(slot('4-0').shade!.veil.split(',').map(Number))
      expect(slot('3-0').shade!.ladder).toBeLessThanOrEqual(leaned)
    }
  })

  it('어둠 속에서 불을 들고 사다리를 오르는 동안 사다리는 수 처음과 끝보다 어두워지지 않는다', () => {
    const made = createState({
      ...NIGHT,
      heights: [[0, 0, 0, 0, 1, 1]],
      shadow: undefined,
      start: { x: 3, y: 0 },
      goal: { x: 0, y: 0 },
    })
    const prev = {
      ...made,
      moves: 5,
      flame: 4,
      leaningLadders: [{ x: 3, y: 0, direction: 'right' as const }],
    }
    const { state: game, events } = move(prev, 'right')
    const ladder = (t: number) => slotsOf(game, prev, events, t).slot('3-0').shade!.ladder!
    const darkest = Math.max(ladder(0), ladder(1))

    expect(game.player).toEqual({ x: 4, y: 0 })
    for (const t of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) {
      expect(ladder(t)).toBeLessThanOrEqual(darkest)
    }
  })
})

describe('slotOf 사다리를 집는 수', () => {
  it('어둠 속에서 내려와 사다리를 집는 동안 사다리는 수 시작 밝기보다 어두워지지 않는다', () => {
    const made = createState({
      ...NIGHT,
      heights: [[0, 0, 0, 0, 1, 1]],
      shadow: undefined,
      start: { x: 4, y: 0 },
      goal: { x: 0, y: 0 },
    })
    const prev = {
      ...made,
      moves: 5,
      leaningLadders: [{ x: 3, y: 0, direction: 'right' as const }],
    }
    const { state: game, events } = move(prev, 'left')
    const start = slotsOf(prev, null, [], 1).slot('3-0').shade!.ladder!

    expect(game.leaningLadders).toEqual([])
    for (const t of [0, 0.3, 0.5, 0.7]) {
      expect(slotsOf(game, prev, events, t).slot('3-0').shade!.ladder).toBeLessThanOrEqual(start)
    }
  })
})

describe('slotOf 큐브 앞 사다리', () => {
  const made = createState({
    ...NIGHT,
    heights: [[0, 0, 0, 0, 1, 1]],
    shadow: undefined,
    start: { x: 2, y: 0 },
    goal: { x: 0, y: 0 },
  })
  const prev = { ...made, leaningLadders: [{ x: 3, y: 0, direction: 'right' as const }] }

  it('발 칸에 선 큐브 앞쪽에 기댄 사다리는 큐브 위에 한 번 더 그린다', () => {
    const { state: game, events } = move(prev, 'right')
    const { slot } = slotsOf(game, prev, events, 1)

    expect(game.player).toEqual({ x: 3, y: 0 })
    expect(slot('3-0').ladderOver).toBe('right:1')
  })

  it('사다리를 타고 떠나는 수의 시작에도 큐브 위에 그린다', () => {
    const at = move(prev, 'right').state
    const { state: game, events } = move(at, 'right')

    expect(game.player).toEqual({ x: 4, y: 0 })
    expect(slotsOf(game, at, events, 0).slot('3-0').ladderOver).toBe('right:1')
  })

  it.each<Direction>(['right', 'down'])(
    '%s 낮은 칸 위로 사슬이 지나는 동안 그 칸 앞쪽에 기댄 사다리도 사슬 위에 한 번 더 그린다',
    (direction) => {
      const p = onLine(direction, 2)
      const { prev, game, events } = hookShot(
        direction,
        { leaningLadders: [{ ...p, direction }] },
        { heights: carved(direction, { 2: -1 }).heights.map((row) => row.map((h) => h + 1)) },
      )
      const over = (t: number) => slotsOf(game, prev, events, t).slot(`${p.x}-${p.y}`).ladderOver

      expect([0, 0.5, 1].map(over)).toEqual(['', `${direction}:1`, ''])
    },
  )
})

describe('slotOf 메워지는 구덩이 옆 칸', () => {
  const faces = (slot: Slot) => [slot.shade!.inner, slot.shade!.shut]

  it('어둠에서 갈고리 칸 앞 옆면은 끌려온 상자가 앉을 때까지 구덩이를 본다', () => {
    const { prev, game, events } = hookShot(
      'right',
      { boxes: [onLine('right', 3)], moves: 4 },
      { ...carved('right', { 1: -1 }), id: '23-1' },
    )
    const { seated } = hookShotOf(events)!.times
    const at = (now: number) =>
      faces(slotsOf(game, prev, events, now / durationOf(events)).slot('6-6'))

    expect(at(seated - 0.01)).toEqual(['L', 'L'])
    expect(at(seated + 0.01)).toEqual(['LR', 'LR'])
  })

  it('어둠에서 상자를 민 칸 앞 옆면은 밀린 상자가 앉을 때까지 구덩이를 본다', () => {
    const stage: Stage = {
      ...NIGHT,
      heights: [[0, 0, 0, -1, 0, 0, 0, 0]],
      shadow: undefined,
      entities: [{ type: 'box', x: 2, y: 0 }],
    }
    const { prev, game, events } = after(stage, ['right', 'right'])
    const shift = (s: GameState) => ({ ...s, moves: s.moves + 3 })
    const at = (t: number) => faces(slotsOf(shift(game), shift(prev), events, t).slot('2-0'))

    expect(game.heights[0][3]).toBe(0)
    expect(at(0.5)).toEqual(['', ''])
    expect(at(1)).toEqual(['R', 'R'])
  })

  it.each<[string, Partial<Stage>]>([
    ['메운 구덩이', { heights: [[1, 1, 1, -1, 1, 1, 1, 1]] }],
    ['메운 무너진 칸', { cracks: ['...0....'] }],
    ['숯 다리', { fire: ['...=....'] }],
  ])('어둠에서 높은 데의 %s 밑으로 보이는 옆 칸 벽은 바깥 면이다', (_, patch) => {
    const heights = [[1, 1, 1, 1, 1, 1, 1, 1]]
    const made = createState({ ...NIGHT, heights, shadow: undefined, ...patch })
    const game = { ...made, heights, cracks: [], player: { x: 2, y: 0 }, moves: 5 }

    expect(faces(slotsOf(game, null, [], 1).slot('2-0'))).toEqual(['', ''])
  })
})

describe('slotOf 갈고리에 끌려오는 것', () => {
  const from = onLine('left', 4)
  const ITEMS: [string, Partial<GameState>][] = [
    ['상자', { boxes: [from] }],
    ['해골', { skulls: [from] }],
    ['화약통', { kegs: [{ ...from, fuse: false, lit: 0 }] }],
  ]
  const middle = (slot: Slot) => veilMiddle(slot.shade!.veil.split(',').map(Number))

  it.each(ITEMS)('어둠에서 %s의 어둠 값은 앞뒤 멈춘 그림과 이어지고 튀지 않는다', (_, items) => {
    const { prev, game, events } = hookShot('left', { ...items, moves: 4 }, { id: '23-1' })
    const { end } = hookShotOf(events)!.times
    const dimAt = (s: number) =>
      slotsOf(game, prev, events, s / durationOf(events)).frame.dragCovers[0].opacity
    const still = slotsOf(prev, null, [], 1).slot(`${from.x}-${from.y}`)
    const seated = slotsOf(game, prev, events, end / durationOf(events)).slot('5-6')
    const dims = Array.from({ length: 41 }, (__, i) =>
      dimAt((end * i) / 40 - (i === 40 ? 1e-6 : 0)),
    )

    expect(dims[0]).toBeCloseTo(middle(still))
    expect(dims[40]).toBeCloseTo(middle(seated))
    for (let i = 1; i < dims.length; i++) expect(Math.abs(dims[i] - dims[i - 1])).toBeLessThan(0.15)
  })

  it.each(ITEMS)('어둠에서 앉기 전 칸에 %s 덮개를 미리 깔지 않는다', (_, items) => {
    const { prev, game, events } = hookShot('left', { ...items, moves: 4 }, { id: '23-1' })
    const { slot } = slotsOf(game, prev, events, 0.3)

    expect(slot('5-6').veil!.cover).toBe('')
    expect(slot(`${from.x}-${from.y}`).veil!.cover).toBe('')
  })
})
