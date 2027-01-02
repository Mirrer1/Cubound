import { describe, expect, it } from 'vitest'

import { EYE } from '../view'
import { NO_EYE, eyeLookOf, eyeScene, thrownCube, thrownView } from './eyeFrame'
import { GAZE, THROW, type Throw, flightOf, landingsOf } from './eyeTimeFrame'
import { nightShift } from './nightFrame'
import { SECONDS } from './pathFrame'
import {
  BACKS,
  EYE_STAGE,
  STAGE,
  backWays,
  enterSight,
  lastMove,
  leaveSight,
  nightAt,
  throwBack,
  throwBeside,
  throwInto,
} from './testStages'
import { barShoveOf, durationOf, hookShotOf, shoveOf, throwOf, touchAt } from './timeFrame'
import { TILE } from '@/game/iso'
import { barCells, createState, move } from '@/game/rules'
import type { Direction, Entity, GameEvent, GameState, Guide, Point, Stage } from '@/game/types'

const p = (x: number, y: number): Point => ({ x, y })

const still = (game: GameState, guideNight: GameState | null = null, guide?: Guide) =>
  eyeScene({
    before: game,
    game,
    events: [],
    moving: false,
    dropping: false,
    t: 1,
    elapsed: 0,
    guide,
    guideNight,
  })!

interface Played {
  prev: GameState
  game: GameState
  events: GameEvent[]
}

const during = ({ prev, game, events }: Played, elapsed: number) =>
  eyeScene({
    before: prev,
    game,
    events,
    moving: true,
    dropping: false,
    t: elapsed / durationOf(events),
    elapsed,
  })!

const TURN: Stage = { ...EYE_STAGE, rules: { turn: true } }

describe('eyeScene 멈춘 판', () => {
  it('눈이 없는 판은 null이다', () => {
    const game = createState(STAGE)

    expect(
      eyeScene({
        before: game,
        game,
        events: [],
        moving: false,
        dropping: false,
        t: 1,
        elapsed: 0,
      }),
    ).toBeNull()
  })

  it('밝을 때 뜨고 어둠 1수 전에 반쯤 감고 어두우면 다 감아 시선이 없다', () => {
    const looks = [0, 2, 3, 4, 7, 8].map((m) => still(nightAt(m, EYE_STAGE)))

    expect(looks.map(({ shut }) => shut)).toEqual([0, 0, EYE.drowsy, 1, 1, 0])
    expect(looks.map((scene) => eyeLookOf(scene, p(1, 2)).lane)).toEqual([
      'x',
      'x',
      'x',
      '',
      '',
      'x',
    ])
    expect(looks.map(({ afloat }) => afloat)).toEqual([true, true, true, false, false, true])
  })

  it('시선은 보이는 칸마다 하나이고 마지막 칸만 끝 모양이다', () => {
    const scene = still(createState(EYE_STAGE))

    expect([1, 5, 6].map((x) => eyeLookOf(scene, p(x, 2)).lane)).toEqual(['x', 'x', 'x-high'])
    expect(eyeLookOf(scene, p(0, 2))).toMatchObject({ on: true, angle: -90, lane: '' })
    expect(eyeLookOf(scene, p(3, 1))).toEqual({ ...NO_EYE, floor: true })
  })

  it('가로세로로 만나는 칸은 두 시선이고 같은 줄로 겹친 시선은 하나다', () => {
    const eyes = (...entities: Stage['entities']) =>
      still(createState({ ...EYE_STAGE, entities: [...EYE_STAGE.entities, ...entities] }))
    const cross = eyes({ type: 'eye', x: 3, y: 0, dir: 'down' })
    const facing = eyes({ type: 'eye', x: 6, y: 2, dir: 'left' })

    expect(eyeLookOf(cross, p(3, 2)).lane).toBe('x|y')
    expect([1, 3, 5].map((x) => eyeLookOf(facing, p(x, 2)).lane)).toEqual(['x', 'x', 'x'])
  })

  it('도는 판은 어둠 동안 그대로이고 어둠이 끝나면 시계 방향으로 돌아 있다', () => {
    const angles = [3, 4, 7, 8, 16].map((m) => still(nightAt(m, TURN)).eyes[0].angle)

    expect(angles).toEqual([-90, -90, -90, 0, 90])
    expect(eyeLookOf(still(nightAt(8, TURN)), p(0, 3)).lane).toBe('y')
  })

  it('도는 판은 어둠 1수 전에만 다음에 볼 쪽 첫 칸에 자국이 있다', () => {
    const next = (moves: number, state: Partial<GameState> = {}) =>
      eyeLookOf(still({ ...nightAt(moves, TURN), ...state }), p(0, 3)).lane

    expect([2, 3, 4].map((moves) => next(moves))).toEqual(['', 'hint-down', ''])
    expect(next(3, { boxes: [p(0, 3)] })).toBe('')
    expect(eyeLookOf(still(nightAt(3, EYE_STAGE)), p(0, 3)).lane).toBe('')
  })

  it('어둠에 가이드가 비추는 눈만 덜 어둡게 남는다', () => {
    const guide: Guide = { id: 'eyeShut', target: p(0, 2) }
    const seen = (moves: number, at = p(0, 2), of?: Guide) =>
      eyeLookOf(still(nightAt(moves, EYE_STAGE), null, of), at).seen

    expect([4, 7].map((moves) => seen(moves, p(0, 2), guide))).toEqual([true, true])
    expect([3, 8].map((moves) => seen(moves, p(0, 2), guide))).toEqual([false, false])
    expect([seen(4), seen(4, p(1, 2), guide)]).toEqual([false, false])
  })

  it('가이드가 어두운 판을 보여 주는 동안 눈이 감긴다', () => {
    const scene = still(createState(EYE_STAGE), nightAt(4, EYE_STAGE))

    expect(eyeLookOf(scene, p(0, 2))).toMatchObject({ shut: 1, afloat: false })
    expect(eyeLookOf(scene, p(2, 2)).lane).toBe('')
  })

  it('어두운 판을 보여 주던 가이드가 닫히면 밝아지는 수처럼 눈 쪽 칸부터 천천히 나타난다', () => {
    const game = createState(EYE_STAGE)
    const scene = eyeScene({
      before: game,
      game,
      events: [],
      moving: false,
      dropping: false,
      t: 1,
      elapsed: 0,
      guideFrom: nightAt(4, EYE_STAGE),
    })
    const [near, far] = [1, 6].map((x) => eyeLookOf(scene, p(x, 2)))

    expect([near.lane, far.lane]).toEqual(['x', 'x-high'])
    expect([near.seconds, far.seconds]).toEqual([GAZE.dawn, GAZE.dawn])
    expect(far.late).toBeGreaterThan(near.late)
  })
})

describe('eyeScene 움직이는 판', () => {
  // 그 칸 시선이 바뀌기 시작하는 초, 칸마다 늦는 몫 포함
  const changeAt = (played: Played, at: Point) => {
    const total = durationOf(played.events)
    const lane = (s: number) => eyeLookOf(during(played, s), at)
    const first = lane(0).lane
    for (let s = 0; s < total; s += 0.01) if (lane(s).lane !== first) return s + lane(s).late / 1000
    return null
  }
  const step = (moves: number, stage = EYE_STAGE) =>
    lastMove(stage, ['right'], nightAt(moves, stage))

  it('어둠이 다가오고 내리는 수는 처음부터 감기고 시선은 모든 칸이 함께 사라진다', () => {
    expect([2, 3].map((moves) => during(step(moves), 0).shut)).toEqual([EYE.drowsy, 1])
    expect([1, 6].map((x) => changeAt(step(2), p(x, 2)))).toEqual([null, null])
    expect(during(step(3), 0).lanes.size).toBe(0)
  })

  it('밝아지는 수는 눈이 뜨이고 눈 쪽 칸부터 시선이 나타난다', () => {
    const played = step(7)
    const [near, far] = [1, 6].map((x) => changeAt(played, p(x, 2))!)

    expect(during(played, 0).shut).toBe(0)
    expect(near).toBeGreaterThan(0.05)
    expect(far - near).toBeGreaterThan(0.08)
    expect(far + GAZE.dawn).toBeLessThan(0.6)
  })

  it('밝아지는 수에 나타나는 시선만 천천히 진해진다', () => {
    const seconds = (played: Played, s: number, x: number) =>
      eyeLookOf(during(played, s), p(x, 2)).seconds

    expect(seconds(step(7), 0.15, 3)).toBe(GAZE.dawn)
    expect(seconds(step(0), 0.15, 3)).toBe(GAZE.ray)
    expect(seconds(step(3), 0.15, 3)).toBe(GAZE.ray)
    expect(eyeLookOf(during(step(7), 0.15), p(1, 3)).seconds).toBe(GAZE.ray)
  })

  it('밝아져 들킨 큐브는 그 칸 시선이 거의 다 진해진 뒤에 튕긴다', () => {
    const played = leaveSight()
    const { event, from } = throwOf(played.events)!

    expect(changeAt(played, event.from)! + GAZE.dawn).toBeLessThan(from + 0.1)
  })

  it('도는 판은 밝아지는 동안 돌고 거의 다 돈 뒤 새 쪽 시선만 나타난다', () => {
    const played = step(7, TURN)
    const { delay, seconds } = nightShift(played.events, { lead: 0, tail: 0 }, 'light')
    const at = (s: number) => during(played, s)
    const angles = [0, 0.25, 0.5, 0.75, 1].map((k) => at(delay + seconds * k).eyes[0].angle)

    expect(angles[0]).toBe(-90)
    expect(angles[2]).toBeCloseTo(-45)
    expect(angles[4]).toBeCloseTo(0)
    for (let i = 1; i < angles.length; i += 1) expect(angles[i]).toBeGreaterThan(angles[i - 1])
    expect(changeAt(played, p(0, 3))! - delay).toBeGreaterThan(seconds * 0.7)
    for (let s = 0; s < durationOf(played.events); s += 0.02)
      expect(eyeLookOf(at(s), p(1, 2)).lane).toBe('')
    expect([3, 5, 6].map((m) => during(step(m, TURN), 0.12).eyes[0].angle)).toEqual([-90, -90, -90])
  })

  // 상자가 (3, 2)로 밀려 들거나 (3, 2)에서 밀려 나는 수, 눈은 (0, 2)에서 오른쪽을 보는 판
  const push = (box: Point, player: Point, direction: Direction, moves = 0): Played => {
    const prev = { ...nightAt(moves, EYE_STAGE), player, boxes: [box] }
    const { state: game, events } = move(prev, direction)
    return { prev, game, events }
  }

  it('상자가 시선을 가리면 상자 쪽부터 먼 쪽으로 차례로 사라지고 앞쪽은 그대로다', () => {
    const played = push(p(3, 3), p(3, 4), 'up')
    const times = [3, 4, 5, 6].map((x) => changeAt(played, p(x, 2))!)

    expect(played.game.boxes).toEqual([p(3, 2)])
    expect(times[0]).toBeGreaterThan(0.08)
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeCloseTo(0.05)
    expect(changeAt(played, p(1, 2))).toBeNull()
    expect(eyeLookOf(during(played, 0.25), p(2, 2))).toMatchObject({ lane: 'x-high', late: 0 })
  })

  it('가리던 상자가 비키면 상자가 있던 칸부터 먼 쪽으로 뻗어 나간다', () => {
    const played = push(p(3, 2), p(2, 2), 'right', 4)
    const lit = {
      ...played,
      prev: { ...played.prev, moves: 0 },
      game: { ...played.game, moves: 1 },
    }

    expect(played.game.boxes).toEqual([p(4, 2)])
    expect(changeAt(lit, p(3, 2))).toBeGreaterThan(0.08)
    expect(changeAt(lit, p(5, 2))).toBeNull()
  })

  it.each<[string, Point, Entity[]]>([
    ['밀린', p(3, 3), []],
    ['끌려온', p(3, 1), [{ type: 'hook', x: 3, y: 3 }]],
  ])('%s 상자가 메운 구덩이로 이어지는 시선은 상자가 앉을 때 뻗는다', (_, box, entities) => {
    const pit = {
      ...EYE_STAGE,
      heights: EYE_STAGE.heights.map((row, y) => row.map((h, x) => (x === 3 && y === 2 ? -1 : h))),
      entities: [...EYE_STAGE.entities, ...entities],
    }
    const prev = { ...createState(pit), player: p(3, 4), boxes: [box] }
    const { state: game, events } = move(prev, 'up')
    const played = { prev, game, events }
    const seat = hookShotOf(events)?.times.seated ?? SECONDS.filled
    const times = [3, 4, 5].map((x) => changeAt(played, p(x, 2))!)

    expect(game.heights[2][3]).toBe(1)
    expect(times[0]).toBeGreaterThan(seat - 0.06)
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeCloseTo(0.05)
  })

  it('밝아지는 수에는 새 시선만 켜진다', () => {
    const played = push(p(3, 3), p(3, 4), 'up', 7)

    expect(changeAt(played, p(1, 2))).not.toBeNull()
    expect(changeAt(played, p(5, 2))).toBeNull()
  })

  it('다시 시작하면 눈은 처음부터 뜨이고 돌아 있던 눈은 옛 시선이 사라진 뒤 새 시선이 나타난다', () => {
    const at = (before: GameState, t: number) =>
      eyeScene({
        before,
        game: createState(TURN),
        events: [],
        moving: true,
        dropping: true,
        t,
        elapsed: 0,
      })!
    const [dark, turned] = [nightAt(5, TURN), nightAt(9, TURN)]
    const lanes = (t: number) => [p(0, 3), p(1, 2)].map((q) => eyeLookOf(at(turned, t), q).lane)

    expect(at(dark, 0).shut).toBe(0)
    expect([0, 1].map((t) => at(turned, t).eyes[0].angle)).toEqual([0, -90])
    expect(at(turned, 0.5).eyes[0].angle).toBeCloseTo(-45)
    expect(lanes(0)).toEqual(['', ''])
    expect(lanes(0.6)).toEqual(['', 'x'])
  })
})

describe('eyeScene 들킨 칸', () => {
  // 그 칸에 빛이 켜지고 꺼지는 때
  const litAt = (played: Played, cell: Point) => {
    const times = Array.from({ length: 4000 }, (_, i) => i / 1000)
    const lit = times.filter((s) => eyeLookOf(during(played, s), cell).flash)
    return { on: lit[0], off: lit.at(-1)! }
  }

  const HIGH = EYE_STAGE.heights.map((row, y) => row.map((h) => (y === 3 ? 2 : h)))

  it.each([
    ['걸어', enterSight('up')],
    ['뛰어내려', enterSight('up', { heights: HIGH })],
  ])('%s 들어선 칸은 닿는 순간 절반 물들고 튕겨 나가는 동안 가장 진하다', (_, played) => {
    const { from } = throwOf(played.events)!
    const { on, off } = litAt(played, p(3, 2))

    expect(on + GAZE.red / 2).toBeCloseTo(from - THROW.pause, 2)
    expect(on + GAZE.red).toBeCloseTo(off, 2)
    expect(eyeLookOf(during(played, from), p(3, 3)).flash).toBe(false)
  })

  it('되짚으며 내려앉는 칸은 닿는 순간 절반 물들고 큐브가 떠나는 동안 가장 진하다', () => {
    const played = throwBack('right', 'down', 3)
    const landings = landingsOf(throwOf(played.events)!)

    expect(landings.map(({ x, y }) => p(x, y))).toEqual([-1, -2, -3].map((i) => played.at(i, 0)))
    for (const { x, y, at } of landings) {
      const { on, off } = litAt(played, p(x, y))

      expect(on + GAZE.red / 2).toBeCloseTo(at, 2)
      expect(on + GAZE.red).toBeCloseTo(off, 2)
    }
  })

  it('가리던 물건을 밀고 든 칸은 시선이 이어지며 물든다', () => {
    const played = enterSight('up', {}, { boxes: [p(3, 2)] })
    const { from } = throwOf(played.events)!

    expect(played.game.boxes).toEqual([p(3, 1)])
    expect(eyeLookOf(during(played, 0), p(3, 2))).toMatchObject({ lane: '', flash: false })
    expect(eyeLookOf(during(played, from - 0.01), p(3, 2))).toMatchObject({
      lane: 'x',
      flash: true,
    })
  })

  const PIT = EYE_STAGE.heights.map((row, y) => row.map((h, x) => (x === 3 && y === 2 ? -1 : h)))

  it.each<[string, Played, Point]>([
    ['상자를 밀고 든', enterSight('up', {}, { boxes: [p(3, 2)] }), p(3, 2)],
    [
      '메운 구덩이로 이어진',
      (() => {
        const prev = {
          ...createState({ ...EYE_STAGE, heights: PIT }),
          player: p(5, 2),
          boxes: [p(4, 2)],
        }
        const { state: game, events } = move(prev, 'left')
        return { prev, game, events }
      })(),
      p(4, 2),
    ],
    ['밝아져 먼 칸에서 들킨', leaveSight({}, { player: p(5, 3) }), p(6, 2)],
  ])('%s 칸은 시선이 닿기 시작한 뒤에 물들고 절반 넘게 물든 뒤에 튕겨 나간다', (_, played, at) => {
    const { from } = throwOf(played.events)!
    const look = (s: number) => eyeLookOf(during(played, s), at)
    const times = Array.from({ length: 200 }, (_, i) => (from * i) / 200)
    const lit = times.find((s) => look(s).lane !== '')!
    const red = times.find((s) => look(s).flash)!

    expect(throwOf(played.events)!.event.from).toEqual(at)
    expect(red - lit - look(lit).late / 1000).toBeGreaterThan(0.02)
    expect(from - red).toBeGreaterThan(GAZE.red / 2)
  })
})

describe('eyeScene 튕겨 나온 큐브가 민 것', () => {
  // 아랫줄 (0, 4)의 눈이 오른쪽을 보고, 밀린 상자가 (3, 4)로 가는 판
  const TWO: Partial<Stage> = {
    entities: [...EYE_STAGE.entities, { type: 'eye', x: 0, y: 4, dir: 'right' }],
    goal: p(0, 0),
  }
  const laneAt = (played: Played, s: number, x: number) =>
    eyeLookOf(during(played, s), p(x, 4)).lane

  it('상자가 다 오기 전에는 이어진 시선이고 상자가 가리면 거기서 끊긴다', () => {
    const played = throwBeside('down', TWO, { boxes: [p(3, 3)] })
    const { from, to } = shoveOf(played.events)!

    expect(played.game.boxes).toEqual([p(3, 4)])
    expect([2, 3, 6].map((x) => laneAt(played, from, x))).toEqual(['x', 'x', 'x-high'])
    expect([2, 3, 6].map((x) => laneAt(played, to, x))).toEqual(['x-high', '', ''])
  })

  it('구덩이를 메우면 상자가 앉은 뒤 시선이 건너간다', () => {
    const heights = EYE_STAGE.heights.map((row, y) =>
      row.map((h, x) => (x === 3 && y === 4 ? -1 : h)),
    )
    const played = throwBeside('down', { ...TWO, heights }, { boxes: [p(3, 3)] })
    const { from, to } = shoveOf(played.events)!

    expect(played.game.heights[4][3]).toBe(1)
    expect([2, 4].map((x) => laneAt(played, from, x))).toEqual(['x-high', ''])
    expect([2, 4].map((x) => laneAt(played, to, x))).toEqual(['x', 'x'])
  })

  it.each<[string, Partial<GameState>]>([
    ['해골', { skulls: [p(3, 3)] }],
    ['화약통', { kegs: [{ ...p(3, 3), fuse: false, lit: 0 }] }],
  ])('밀린 %s도 다 오기 전에는 시선을 끊지 않는다', (_, state) => {
    const played = throwBeside('down', TWO, state)
    const { arrive } = touchAt(played.events, p(3, 4))

    expect(laneAt(played, throwOf(played.events)!.from, 6)).toBe('x-high')
    expect(laneAt(played, arrive!, 6)).toBe('')
  })

  it('돌아간 막대도 끝이 다 오기 전에는 시선을 끊지 않는다', () => {
    const played = throwBeside('down', TWO, {
      bars: [{ ...p(3, 3), dir: 'right', length: 2, level: 1, heat: null }],
    })
    const { from, to } = barShoveOf(played.events)!

    expect(barCells(played.game.bars[0])).toContainEqual(p(4, 4))
    expect([2, 4, 6].map((x) => laneAt(played, from, x))).toEqual(['x', 'x', 'x-high'])
    expect([3, 4, 6].map((x) => laneAt(played, to, x))).toEqual(['x-high', '', ''])
  })
})

describe('thrownCube', () => {
  const DIRECTIONS: Direction[] = ['right', 'down', 'left', 'up']
  const times = ({ from, to }: Throw) =>
    Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40)

  it.each(DIRECTIONS)('%s 들어선 칸에서 구르지 않고 떠서 온 칸으로 돌아온다', (direction) => {
    const { prev, game, events } = enterSight(direction)
    const thrown = throwOf(events)!
    const cubes = times(thrown).map((now) => thrownCube(prev, game, thrown, now))

    expect(cubes[0]).toMatchObject({ x: 3, y: 2, level: 1, lift: 0 })
    expect(cubes[40].x).toBeCloseTo(prev.player.x)
    expect(cubes[40].y).toBeCloseTo(prev.player.y)
    expect(cubes[20].lift).toBeGreaterThan(5)
    for (const { angle, last } of cubes) expect([angle, last]).toEqual([0, false])
  })

  // 한 층 높은 칸에서 내려섰다 되돌아 오르는 판
  const ledge = (direction: Direction) => {
    const { player } = enterSight(direction).prev
    return enterSight(direction, {
      heights: EYE_STAGE.heights.map((row, y) =>
        row.map((h, x) => (x === player.x && y === player.y ? 2 : h)),
      ),
    })
  }

  it.each(DIRECTIONS)(
    '%s 높은 칸으로 되오를 때 그 윗면보다 낮은 동안은 뒤 칸에 그린다',
    (direction) => {
      const { prev, game, events } = ledge(direction)
      const thrown = throwOf(events)!
      const isFront = prev.player.x + prev.player.y > 5
      const cubes = times(thrown).map((now) => thrownCube(prev, game, thrown, now))

      expect(thrown.event.rise).toBe(1)
      for (const { level, lift, cell, last } of cubes) {
        const isLow = level + lift / TILE.layer < 2
        expect(last).toBe(isFront && isLow)
        if (isFront) expect(cell).toEqual(isLow ? p(3, 2) : prev.player)
      }
      expect(cubes.some(({ last }) => last)).toBe(isFront)
      expect(cubes[40]).toMatchObject({ level: 2, last: false })
    },
  )

  it('넘어가는 길에 놓인 상자는 그보다 높이 떠서 넘는다', () => {
    const event = {
      type: 'spotted' as const,
      from: p(5, 2),
      to: p(3, 3),
      via: [p(4, 2), p(3, 2)],
      rise: 0,
      over: true as const,
    }
    const thrown = { event, own: [], rest: [], clear: 0, ...flightOf(event, [], 0) }
    const game = { ...createState(EYE_STAGE), player: event.to, boxes: [p(4, 2)] }
    const over = times(thrown)
      .map((now) => thrownCube(game, game, thrown, now))
      .filter(({ x }) => Math.abs(x - 4) < 0.58)

    expect(over.length).toBeGreaterThan(3)
    for (const { level, lift } of over) expect(level + lift / TILE.layer).toBeGreaterThan(1.75)
  })

  it.each(BACKS)(
    '%s 길을 두 칸 되짚어 %s 옆으로 가는 큐브는 세 번 뜨고 늘 걸친 칸의 앞쪽 칸에 그린다',
    (...way) => {
      const { prev, game, events, at } = throwBack(...way, 2)
      const thrown = throwOf(events)!
      const cubes = times(thrown).map((now) => thrownCube(prev, game, thrown, now))
      const lifts = cubes.map(({ lift }) => lift)
      const tops = lifts.filter(
        (lift, i) => lift > 5 && lift > lifts[i - 1] && lift >= lifts[i + 1],
      )

      expect(tops).toHaveLength(3)
      expect(cubes[40]).toMatchObject({ x: at(-2, 1).x, y: at(-2, 1).y })
      for (const { x, y, cell, last } of cubes) {
        expect(cell.x + cell.y).toBeGreaterThanOrEqual(Math.floor(x + y + 1e-9))
        expect(Math.max(Math.abs(cell.x - x), Math.abs(cell.y - y))).toBeLessThanOrEqual(1)
        expect(last).toBe(false)
      }
    },
  )

  it.each(DIRECTIONS)(
    '%s 옆 물건 쪽으로 꺾기 전까지는 물건과의 차례를 따로 안 바꾼다',
    (heading) => {
      const { prev, game, events } = throwInto(heading, backWays(heading)[1], 'boxes', 1, 1)
      const thrown = throwOf(events)!
      const cubeAt = (now: number) => thrownCube(prev, game, thrown, now)

      expect(thrown.swerve).not.toBeNull()
      for (let now = thrown.from; now < thrown.last; now += 0.01)
        expect(cubeAt(now)).toMatchObject({ under: false, last: false })
    },
  )

  it('튕겨 나온 뒤 터지는 화약통에 깎이는 칸은 깎이기 전 높이로 내려선다', () => {
    const { prev, game, events } = enterSight('up')
    const thrown = throwOf(events)!
    const low = { ...game, heights: game.heights.map((row) => row.map((h) => h - 1)) }
    const rest: GameEvent[] = [{ type: 'exploded', at: p(2, 3), lowered: [], caught: [] }]

    expect(thrownCube(prev, low, thrown, thrown.to).level).toBe(0)
    expect(thrownCube(prev, low, { ...thrown, rest }, thrown.to).level).toBe(1)
  })

  it('물건을 밀고 든 큐브도 다 들어섰다가 온 칸으로 돌아온다', () => {
    const { prev, game, events } = enterSight('up', {}, { boxes: [p(3, 2)] })
    const thrown = throwOf(events)!

    expect(thrownCube(prev, game, thrown, thrown.from)).toMatchObject({ x: 3, y: 2, lift: 0 })
    expect(thrownCube(prev, game, thrown, thrown.to).y).toBeCloseTo(3)
  })
})

describe('thrownView', () => {
  it('들어갔다 나오는 수는 온 칸에 머물고 밝아져 튕긴 수는 앞 칸에서 나온 칸으로 옮겨 간다', () => {
    const { prev, game } = enterSight('up')
    const dawn = leaveSight()

    for (const t of [0, 0.3, 0.6, 1]) expect(thrownView(prev, game, t)).toMatchObject(p(3, 3))
    expect(thrownView(dawn.prev, dawn.game, 0)).toEqual({ ...p(3, 2), level: 1 })
    expect(thrownView(dawn.prev, dawn.game, 1)).toEqual({ ...p(4, 3), level: 1 })
  })
})
