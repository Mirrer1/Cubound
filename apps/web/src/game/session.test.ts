import { describe, expect, it } from 'vitest'

import { createState, isLiftRaised, move, tideLeft, windLeft } from './rules'
import { LURE_STAGE } from './rules/testStages'
import { SESSION_VERSION, restoreSession, toSession } from './session'
import type { Direction, Point, Stage } from './types'

const STAGE: Stage = {
  version: 1,
  id: '1-3',
  heights: [
    [0, 0, 0],
    [0, -1, 1],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 1 },
  entities: [{ type: 'box', x: 1, y: 0 }],
}

const MID = {
  heights: STAGE.heights,
  boxes: [{ x: 2, y: 0 }],
  tethered: [],
  plugged: [],
  stones: [],
  iced: [],
  melt: null,
  cracks: [],
  sparks: [],
  burning: [],
  ashes: [],
  flame: 0,
  trail: [],
  charred: [],
  kegs: [],
  skulls: [],
  gazes: [],
  scorched: [],
  bars: [],
  held: [],
  trams: [],
  swamps: [],
  mushrooms: [],
  vines: [],
  struggles: 0,
  ladders: [],
  leaningLadders: [],
  seeds: [],
  planted: [],
  carrying: null,
  player: { x: 1, y: 0 },
  entry: null,
  moves: 1,
  pushes: 1,
  climbs: 0,
  rides: 0,
  dirUses: 0,
  sinks: 0,
}

const saved = (state: object) => ({ version: SESSION_VERSION, stageId: '1-3', ...state })

describe('toSession', () => {
  it('스테이지 데이터 없이 중간 상태만 담는다', () => {
    const state = move(createState(STAGE), 'right').state

    expect(toSession(state)).toEqual(saved(MID))
  })
})

describe('restoreSession', () => {
  it('저장한 상태를 그대로 이어서 시작한다', () => {
    const state = move(createState(STAGE), 'right').state

    expect(restoreSession(toSession(state), STAGE)).toEqual(state)
  })

  it('저장된 것이 없거나 깨졌으면 null이다', () => {
    expect(restoreSession(undefined, STAGE)).toBeNull()
    expect(restoreSession(null, STAGE)).toBeNull()
    expect(restoreSession('깨진 값', STAGE)).toBeNull()
  })

  it('버전이 다르면 버린다', () => {
    expect(restoreSession({ ...saved(MID), version: 99 }, STAGE)).toBeNull()
  })

  it('다른 스테이지의 기록이면 버린다', () => {
    expect(restoreSession({ ...saved(MID), stageId: '1-4' }, STAGE)).toBeNull()
  })

  it('맵 크기가 달라졌으면 버린다', () => {
    expect(restoreSession(saved({ ...MID, heights: [[0, 0, 0]] }), STAGE)).toBeNull()
  })

  it('큐브가 맵 밖이면 버린다', () => {
    expect(restoreSession(saved({ ...MID, player: { x: 9, y: 0 } }), STAGE)).toBeNull()
  })

  it('큐브가 바닥 없는 칸이면 버린다', () => {
    expect(restoreSession(saved({ ...MID, player: { x: 1, y: 1 } }), STAGE)).toBeNull()
  })

  it('상자로 메운 칸은 인정하고 그 위에 선 것도 이어간다', () => {
    const filled = [
      [0, 0, 0],
      [0, 0, 1],
    ]
    const session = saved({ ...MID, heights: filled, boxes: [], player: { x: 1, y: 1 } })

    expect(restoreSession(session, STAGE)?.player).toEqual({ x: 1, y: 1 })
  })

  it('메운 칸이 아닌데 높이가 다르면 버린다', () => {
    const changed = [
      [0, 0, 3],
      [0, -1, 1],
    ]
    expect(restoreSession(saved({ ...MID, heights: changed }), STAGE)).toBeNull()
  })

  it('상자가 스테이지보다 많으면 버린다', () => {
    const many = [
      { x: 2, y: 0 },
      { x: 0, y: 1 },
    ]
    expect(restoreSession(saved({ ...MID, boxes: many }), STAGE)).toBeNull()
  })

  it('상자가 바닥 없는 칸에 있으면 버린다', () => {
    expect(restoreSession(saved({ ...MID, boxes: [{ x: 1, y: 1 }] }), STAGE)).toBeNull()
  })

  it('사다리가 스테이지보다 많으면 버린다', () => {
    expect(restoreSession(saved({ ...MID, ladders: [{ x: 0, y: 1 }] }), STAGE)).toBeNull()
  })

  it('바닥 사다리의 누운 방향을 이어가고 모르는 방향은 처음 놓인 방향으로 읽는다', () => {
    const stage: Stage = { ...STAGE, entities: [...STAGE.entities, { type: 'ladder', x: 0, y: 1 }] }
    const back = (dir?: unknown) =>
      restoreSession(saved({ ...MID, ladders: [{ x: 0, y: 1, dir } as Point] }), stage)?.ladders

    expect(back('down')).toEqual([{ x: 0, y: 1, dir: 'down' }])
    expect(back()).toEqual([{ x: 0, y: 1 }])
    expect(back('left')).toEqual([{ x: 0, y: 1 }])
  })

  it('든 것이 참과 거짓이던 예전 저장은 참을 사다리로 읽는다', () => {
    const stage: Stage = { ...STAGE, entities: [...STAGE.entities, { type: 'ladder', x: 0, y: 1 }] }

    expect(restoreSession(saved({ ...MID, carrying: true }), stage)?.carrying).toBe('ladder')
    expect(restoreSession(saved({ ...MID, carrying: false }), stage)?.carrying).toBeNull()
    expect(restoreSession(saved({ ...MID, carrying: true }), STAGE)).toBeNull()
  })

  it('든 것이 사다리도 씨앗도 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, carrying: 'box' }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, carrying: 'seed' }), STAGE)).toBeNull()
  })

  it('이동 수가 음수이거나 정수가 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, moves: -1 }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, moves: 1.5 }), STAGE)).toBeNull()
  })

  it('민 횟수를 그대로 이어간다', () => {
    const state = move(createState(STAGE), 'right').state

    expect(state.pushes).toBe(1)
    expect(restoreSession(toSession(state), STAGE)?.pushes).toBe(1)
  })

  it('민 횟수가 음수이거나 정수가 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, pushes: -1 }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, pushes: 1.5 }), STAGE)).toBeNull()
  })

  it('오른 횟수를 그대로 이어간다', () => {
    const stage: Stage = {
      ...STAGE,
      heights: [
        [0, 0, 1],
        [0, -1, 1],
      ],
    }
    const state = move(createState(stage), 'right').state

    expect(state.climbs).toBe(1)
    expect(restoreSession(toSession(state), stage)?.climbs).toBe(1)
  })

  it('오른 횟수가 음수이거나 정수가 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, climbs: -1 }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, climbs: 1.5 }), STAGE)).toBeNull()
  })

  it('탄 횟수가 음수이거나 정수가 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, rides: -1 }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, rides: 1.5 }), STAGE)).toBeNull()
  })

  it('탄 횟수가 없는 예전 저장은 0으로 읽는다', () => {
    const { rides: _rides, ...old } = MID
    expect(restoreSession(saved(old), STAGE)?.rides).toBe(0)
  })

  it('제한 방향을 쓴 횟수가 음수이거나 정수가 아니면 버린다', () => {
    expect(restoreSession(saved({ ...MID, dirUses: -1 }), STAGE)).toBeNull()
    expect(restoreSession(saved({ ...MID, dirUses: 1.5 }), STAGE)).toBeNull()
  })

  it('제한 방향을 쓴 횟수가 없는 예전 저장은 0으로 읽는다', () => {
    const { dirUses: _dirUses, ...old } = MID
    expect(restoreSession(saved(old), STAGE)?.dirUses).toBe(0)
  })

  it('제한 방향을 쓴 횟수를 그대로 이어간다', () => {
    const stage: Stage = { ...STAGE, rules: { dirLimit: { dir: 'right', count: 3 } } }
    const state = move(createState(stage), 'right').state

    expect(state.dirUses).toBe(1)
    expect(restoreSession(toSession(state), stage)?.dirUses).toBe(1)
  })

  it('이어서 시작한 상태는 클리어 전이다', () => {
    expect(restoreSession(saved(MID), STAGE)?.cleared).toBe(false)
  })
})

const CRACK_STAGE: Stage = {
  version: 1,
  id: '3-1',
  heights: [[0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [],
  cracks: ['.2.'],
}

const crossed = (directions: Direction[]) =>
  directions.reduce((state, d) => move(state, d).state, createState(CRACK_STAGE))

describe('restoreSession 무너지는 칸', () => {
  it('남은 횟수를 그대로 이어간다', () => {
    const state = crossed(['right', 'left'])
    const restored = restoreSession(toSession(state), CRACK_STAGE)

    expect(state.cracks).toEqual([{ x: 1, y: 0, left: 1 }])
    expect(restored).toEqual(state)
  })

  it('무너진 칸을 그대로 이어간다', () => {
    const state = crossed(['right', 'left', 'right', 'left'])
    const restored = restoreSession(toSession(state), CRACK_STAGE)

    expect(state.heights[0][1]).toBe(-1)
    expect(restored).toEqual(state)
  })

  it('스테이지의 무너지는 칸과 어긋나면 버린다', () => {
    const state = crossed(['right', 'left'])
    const session = toSession(state)

    expect(restoreSession({ ...session, cracks: [] }, CRACK_STAGE)).toBeNull()
    expect(
      restoreSession({ ...session, cracks: [{ x: 0, y: 0, left: 1 }] }, CRACK_STAGE),
    ).toBeNull()
    expect(
      restoreSession({ ...session, cracks: [{ x: 1, y: 0, left: 3 }] }, CRACK_STAGE),
    ).toBeNull()
    expect(restoreSession({ ...session, cracks: undefined }, CRACK_STAGE)).toBeNull()
  })
})

const LIFT_STAGE: Stage = {
  version: 1,
  id: '2-9',
  heights: [[0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [{ type: 'switch', x: 1, y: 0, target: 'a' }],
}

describe('restoreSession 발판', () => {
  it('발판 상태를 담지 않아도 스위치를 누른 자리에서 올라간 채로 살아난다', () => {
    const stage: Stage = {
      ...LIFT_STAGE,
      heights: [[0, 0, 0, 0]],
      goal: { x: 3, y: 0 },
      entities: [...LIFT_STAGE.entities, { type: 'lift', x: 2, y: 0, id: 'a' }],
    }
    const state = move(createState(stage), 'right').state
    const session = toSession(state)

    expect(restoreSession(session, stage)).toEqual(state)
    expect(isLiftRaised(restoreSession(session, stage)!, 'a')).toBe(true)
  })
})

const TRAM_STAGE: Stage = {
  version: 1,
  id: '4-1',
  heights: [
    [0, 0, 0, 0, 0],
    [0, -1, -1, -1, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 4, y: 1 },
  entities: [
    {
      type: 'tram',
      x: 1,
      y: 1,
      id: 'tram-a',
      level: 0,
      cells: [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
      ],
      dir: 1,
    },
  ],
}

describe('restoreSession 움직이는 발판', () => {
  it('발판 자리와 방향을 그대로 이어간다', () => {
    const state = move(createState(TRAM_STAGE), 'up').state

    expect(state.trams).toEqual([{ id: 'tram-a', at: 1, dir: 1 }])
    expect(restoreSession(toSession(state), TRAM_STAGE)).toEqual(state)
  })

  it('발판에 탄 채로 나가도 그 자리에서 이어간다', () => {
    const state = move(createState(TRAM_STAGE), 'right').state

    expect(state.player).toEqual({ x: 2, y: 1 })
    expect(TRAM_STAGE.heights[1][2]).toBe(-1)
    expect(restoreSession(toSession(state), TRAM_STAGE)).toEqual(state)
  })

  it('탄 횟수를 그대로 이어간다', () => {
    const rode = move(createState(TRAM_STAGE), 'right').state
    const state = move(rode, 'up').state

    expect(state.rides).toBe(1)
    expect(restoreSession(toSession(state), TRAM_STAGE)?.rides).toBe(1)
  })

  it('스테이지의 발판과 어긋나면 버린다', () => {
    const session = toSession(move(createState(TRAM_STAGE), 'up').state)

    expect(restoreSession({ ...session, trams: [] }, TRAM_STAGE)).toBeNull()
    expect(restoreSession({ ...session, trams: undefined }, TRAM_STAGE)).toBeNull()
    expect(
      restoreSession({ ...session, trams: [{ id: 'tram-b', at: 1, dir: 1 }] }, TRAM_STAGE),
    ).toBeNull()
    expect(
      restoreSession({ ...session, trams: [{ id: 'tram-a', at: 3, dir: 1 }] }, TRAM_STAGE),
    ).toBeNull()
    expect(
      restoreSession({ ...session, trams: [{ id: 'tram-a', at: 1, dir: 0 }] }, TRAM_STAGE),
    ).toBeNull()
  })
})

const SWAMP_STAGE: Stage = {
  version: 1,
  id: '6-1',
  heights: [[0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [],
  swamp: ['.#.'],
}

describe('restoreSession 늪', () => {
  it('버둥거린 수와 남은 늪 칸을 그대로 이어간다', () => {
    const entered = move(createState(SWAMP_STAGE), 'right').state
    const state = move(entered, 'right').state

    expect(state.struggles).toBe(1)
    expect(restoreSession(toSession(state), SWAMP_STAGE)).toEqual(state)
  })

  it('늪이 없던 때 저장한 것은 늪 칸 전부와 버둥 0으로 읽는다', () => {
    const session = {
      ...toSession(createState(SWAMP_STAGE)),
      swamps: undefined,
      struggles: undefined,
    }
    const state = restoreSession(session, SWAMP_STAGE)

    expect(state?.swamps).toEqual([{ x: 1, y: 0 }])
    expect(state?.struggles).toBe(0)
  })

  it('스테이지에 없는 늪 칸이나 버둥 수가 들어오면 버린다', () => {
    const session = toSession(createState(SWAMP_STAGE))

    expect(restoreSession({ ...session, swamps: [{ x: 0, y: 0 }] }, SWAMP_STAGE)).toBeNull()
    expect(restoreSession({ ...session, struggles: 3 }, SWAMP_STAGE)).toBeNull()
    expect(restoreSession({ ...session, struggles: -1 }, SWAMP_STAGE)).toBeNull()
  })
})

const DEEP_SWAMP_STAGE: Stage = {
  version: 1,
  id: '6-10',
  heights: [[0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 3, y: 0 },
  entities: [],
  swamp: ['.#..'],
  rules: { swampDeepen: true },
}

describe('restoreSession 깊어지는 늪', () => {
  it('빠진 횟수를 그대로 이어간다', () => {
    const state = move(createState(DEEP_SWAMP_STAGE), 'right').state

    expect(state.sinks).toBe(1)
    expect(restoreSession(toSession(state), DEEP_SWAMP_STAGE)).toEqual(state)
  })

  it('깊어지는 늪이 없던 때 저장한 것은 빠진 횟수 0으로 읽는다', () => {
    const session = { ...toSession(createState(DEEP_SWAMP_STAGE)), sinks: undefined }

    expect(restoreSession(session, DEEP_SWAMP_STAGE)?.sinks).toBe(0)
  })

  it('빠진 횟수가 깨졌거나 버둥 수가 그보다 많으면 버린다', () => {
    const session = toSession(createState(DEEP_SWAMP_STAGE))

    expect(restoreSession({ ...session, sinks: -1 }, DEEP_SWAMP_STAGE)).toBeNull()
    expect(restoreSession({ ...session, sinks: 2, struggles: 5 }, DEEP_SWAMP_STAGE)).toBeNull()
    expect(restoreSession({ ...session, sinks: 2, struggles: 3 }, DEEP_SWAMP_STAGE)).not.toBeNull()
  })
})

const VINE_STAGE: Stage = {
  version: 1,
  id: '8-1',
  heights: [[0, 0, -1, -1, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [
    {
      type: 'vine',
      id: 'vine-a',
      x: 1,
      y: 0,
      cells: [
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
    },
  ],
}

// (3, 0)이 한 층 높아 (2, 0)에 심는 판
const SEED_STAGE: Stage = {
  version: 1,
  id: '9-1',
  heights: [
    [0, 0, 0, 1],
    [0, 0, 0, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 3, y: 1 },
  entities: [
    { type: 'seed', x: 1, y: 0 },
    { type: 'seed', x: 1, y: 1 },
  ],
}

const played = (stage: Stage, directions: Direction[]) =>
  directions.reduce((state, d) => move(state, d).state, createState(stage))

// 하나를 (2, 0)에 심고 두 수 뒤 다른 하나를 주운 상태
const SEEDED: Direction[] = ['right', 'right', 'right', 'down', 'left']

describe('restoreSession 씨앗', () => {
  it('심은 칸의 남은 수와 든 것을 그대로 이어간다', () => {
    const state = played(SEED_STAGE, SEEDED)

    expect(state.planted).toEqual([{ x: 2, y: 0, left: 2, rises: 0 }])
    expect(state.carrying).toBe('seed')
    expect(state.seeds).toEqual([])
    expect(restoreSession(toSession(state), SEED_STAGE)).toEqual(state)
  })

  it('솟은 높이와 콩나무의 층을 그대로 이어간다', () => {
    const stage: Stage = { ...SEED_STAGE, rules: { seedGrow: true } }
    const state = played(stage, [...SEEDED, 'right', 'left'])

    expect(state.heights[0][2]).toBe(1)
    expect(state.planted).toEqual([{ x: 2, y: 0, left: 4, rises: 1 }])
    expect(restoreSession(toSession(state), stage)).toEqual(state)
  })

  it('씨앗이 없던 때 저장한 것은 바닥의 씨앗을 스테이지대로 읽는다', () => {
    const { seeds: _seeds, planted: _planted, ...session } = toSession(createState(SEED_STAGE))
    const state = restoreSession(session, SEED_STAGE)

    expect(state?.seeds).toEqual([
      { x: 1, y: 0 },
      { x: 1, y: 1 },
    ])
    expect(state?.planted).toEqual([])
  })

  it('씨앗이 스테이지보다 많으면 버린다', () => {
    const session = toSession(played(SEED_STAGE, SEEDED))
    const more = { ...session, seeds: [{ x: 0, y: 1 }] }

    expect(restoreSession(more, SEED_STAGE)).toBeNull()
  })

  it('심은 칸의 값이 어긋나면 버린다', () => {
    const session = toSession(played(SEED_STAGE, SEEDED))
    const planted = (value: unknown) => restoreSession({ ...session, planted: value }, SEED_STAGE)

    expect(planted([{ x: 2, y: 0, left: 4, rises: 0 }])?.planted).toEqual([
      { x: 2, y: 0, left: 4, rises: 0 },
    ])
    expect(planted([{ x: 2, y: 0, left: 0, rises: 0 }])).toBeNull()
    expect(planted([{ x: 2, y: 0, left: 5, rises: 0 }])).toBeNull()
    expect(planted([{ x: 2, y: 0, left: 2, rises: 1 }])).toBeNull()
    expect(planted([{ x: 9, y: 0, left: 2, rises: 0 }])).toBeNull()
    expect(planted('2,0')).toBeNull()
  })

  it('씨앗이 없는 판에서 바닥이 솟아 있으면 버린다', () => {
    const risen = toSession(played(SEED_STAGE, [...SEEDED, 'right', 'left']))
    const stage: Stage = { ...SEED_STAGE, entities: [] }

    expect(restoreSession(risen, SEED_STAGE)?.heights[0][2]).toBe(1)
    expect(restoreSession({ ...risen, seeds: [], carrying: null }, stage)).toBeNull()
  })
})

describe('restoreSession 덩굴', () => {
  it('자란 길이와 굳은 것을 그대로 이어간다', () => {
    const stage: Stage = { ...VINE_STAGE, rules: { vineStop: true } }
    const state = move(move(createState(stage), 'right').state, 'right').state

    expect(state.vines).toEqual([{ id: 'vine-a', grown: 1, stopped: true }])
    expect(restoreSession(toSession(state), stage)).toEqual(state)
  })

  it('덩굴이 없던 때 저장한 것은 하나도 안 자란 것으로 읽는다', () => {
    const { vines: _, ...session } = toSession(createState(VINE_STAGE))

    expect(restoreSession(session, VINE_STAGE)?.vines).toEqual([
      { id: 'vine-a', grown: 0, stopped: false },
    ])
  })

  it('스테이지의 덩굴과 어긋나면 버린다', () => {
    const session = toSession(createState(VINE_STAGE))
    const vines = (value: unknown) => restoreSession({ ...session, vines: value }, VINE_STAGE)

    expect(vines([])).toBeNull()
    expect(vines([{ id: 'vine-b', grown: 0, stopped: false }])).toBeNull()
    expect(vines([{ id: 'vine-a', grown: 3, stopped: false }])).toBeNull()
    expect(vines([{ id: 'vine-a', grown: -1, stopped: false }])).toBeNull()
    expect(vines([{ id: 'vine-a', grown: 0, stopped: 1 }])).toBeNull()
  })
})

describe('restoreSession 바람', () => {
  it('이동 수에서 다음 바람까지 남은 수를 그대로 이어간다', () => {
    const stage: Stage = {
      version: 1,
      id: '10-10',
      heights: [[0, 0, 0, 0, 0, 0]],
      start: { x: 2, y: 0 },
      goal: { x: 5, y: 0 },
      entities: [],
      rules: { wind: 'left' },
    }
    const state = (['right', 'left', 'right'] as Direction[]).reduce(
      (s, d) => move(s, d).state,
      createState(stage),
    )
    const restored = restoreSession(toSession(state), stage)

    expect(restored).toEqual(state)
    expect(restored && windLeft(restored)).toBe(1)
    expect(restored && move(restored, 'right').state.player).toEqual({ x: 3, y: 0 })
  })
})

describe('restoreSession 묶인 배', () => {
  // 물 높이 1, (0,1) 말뚝에 줄 길이 2로 묶인 배가 (1,1)
  const TETHER_STAGE: Stage = {
    version: 1,
    id: '11-10',
    heights: [
      [1, 1, 1, 1, 1],
      [1, 0, 0, 0, 1],
      [1, 1, 1, 1, 1],
    ],
    water: 1,
    start: { x: 1, y: 0 },
    goal: { x: 4, y: 2 },
    entities: [
      { type: 'box', x: 1, y: 1 },
      { type: 'post', x: 0, y: 1, length: 2, boat: { x: 1, y: 1 } },
    ],
  }
  const rowed = (['down', 'right'] as Direction[]).reduce(
    (s, d) => move(s, d).state,
    createState(TETHER_STAGE),
  )

  it('묶인 배 자리를 그대로 이어가고 줄 길이 끝에서 막힌다', () => {
    const restored = restoreSession(toSession(rowed), TETHER_STAGE)

    expect(restored).toEqual(rowed)
    expect(restored?.tethered).toEqual([{ x: 2, y: 1 }])
    expect(restored && move(restored, 'right').state).toBe(restored)
  })

  it('묶인 배가 없던 때 저장한 것은 판의 처음 자리로 읽는다', () => {
    const session = { ...toSession(createState(TETHER_STAGE)), tethered: undefined }

    expect(restoreSession(session, TETHER_STAGE)?.tethered).toEqual([{ x: 1, y: 1 }])
  })

  it('묶인 배가 상자 자리에 없거나 말뚝 수와 다르면 버린다', () => {
    const session = toSession(rowed)

    expect(restoreSession({ ...session, tethered: [{ x: 3, y: 1 }] }, TETHER_STAGE)).toBeNull()
    expect(restoreSession({ ...session, tethered: [] }, TETHER_STAGE)).toBeNull()
    expect(restoreSession({ ...session, tethered: undefined }, TETHER_STAGE)).toBeNull()
  })
})

describe('restoreSession 소용돌이', () => {
  // 물 높이 1, (1,2) 소용돌이 위 (1,1)에 마개로 밀어 넣을 땅 상자
  const PLUG_STAGE: Stage = {
    version: 1,
    id: '12-10',
    heights: [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [1, 0, 0, 1],
      [1, 1, 1, 1],
    ],
    water: 1,
    start: { x: 1, y: 0 },
    goal: { x: 3, y: 3 },
    entities: [
      { type: 'whirlpool', x: 1, y: 2 },
      { type: 'box', x: 1, y: 1 },
    ],
    rules: { plug: true },
  }
  const plugged = move(createState(PLUG_STAGE), 'down').state

  it('막힌 소용돌이를 그대로 이어간다', () => {
    const restored = restoreSession(toSession(plugged), PLUG_STAGE)

    expect(restored).toEqual(plugged)
    expect(restored?.plugged).toEqual([{ x: 1, y: 2 }])
  })

  it('막힌 소용돌이가 없던 때 저장한 것은 막힌 것 없이 읽는다', () => {
    const session = { ...toSession(createState(PLUG_STAGE)), plugged: undefined }

    expect(restoreSession(session, PLUG_STAGE)?.plugged).toEqual([])
  })

  it('소용돌이가 아닌 칸이나 겹친 칸이 막혔다고 하면 버린다', () => {
    const session = toSession(plugged)
    const at = { x: 1, y: 2 }

    expect(restoreSession({ ...session, plugged: [{ x: 2, y: 2 }] }, PLUG_STAGE)).toBeNull()
    expect(restoreSession({ ...session, plugged: [at, at] }, PLUG_STAGE)).toBeNull()
  })
})

describe('restoreSession 얼음 돌', () => {
  // 물 높이 1, (1,1) 돌을 띄우고 (2,1) 상자를 언 칸 (2,2) 위로 민 판
  const STONE_STAGE: Stage = {
    version: 1,
    id: '13-10',
    heights: [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [1, 0, 0, 0],
      [1, 0, 0, 0],
    ],
    water: 1,
    start: { x: 1, y: 0 },
    goal: { x: 0, y: 3 },
    entities: [
      { type: 'iceStone', x: 1, y: 1 },
      { type: 'box', x: 2, y: 1 },
    ],
    rules: { melt: 5 },
  }
  const iced = played(STONE_STAGE, ['down', 'up', 'right', 'down'])

  it('돌 자리와 언 칸 위 상자와 녹는 숫자를 그대로 이어간다', () => {
    expect(iced.stones).toEqual([{ x: 1, y: 2 }])
    expect(iced.iced).toEqual([{ x: 2, y: 2 }])
    expect(iced.melt).toBe(2)
    expect(restoreSession(toSession(iced), STONE_STAGE)).toEqual(iced)
  })

  it('얼음 돌이 없던 때 저장한 것은 판의 처음 돌로 읽는다', () => {
    const session = {
      ...toSession(createState(STONE_STAGE)),
      stones: undefined,
      iced: undefined,
      melt: undefined,
    }

    expect(restoreSession(session, STONE_STAGE)).toEqual(createState(STONE_STAGE))
  })

  it('판 숫자보다 큰 녹는 숫자와 상자가 없는 언 칸 위 상자는 버린다', () => {
    const session = toSession(iced)

    expect(restoreSession({ ...session, melt: 6 }, STONE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, iced: [{ x: 3, y: 3 }] }, STONE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, stones: [{ x: 9, y: 9 }] }, STONE_STAGE)).toBeNull()
  })
})

describe('restoreSession 밀물', () => {
  it('이동 수에서 다음 물때까지 남은 수를 그대로 이어간다', () => {
    const stage: Stage = {
      version: 1,
      id: '15-10',
      heights: [
        [2, 2, 2],
        [2, 1, 2],
      ],
      water: 1,
      start: { x: 0, y: 0 },
      goal: { x: 2, y: 1 },
      entities: [],
      rules: { tide: true },
    }
    const state = (['right', 'left', 'right'] as Direction[]).reduce(
      (s, d) => move(s, d).state,
      createState(stage),
    )
    const restored = restoreSession(toSession(state), stage)

    expect(restored).toEqual(state)
    expect(restored && tideLeft(restored)).toEqual({ left: 1, up: true })
    expect(restored && move(restored, 'down').events).toContainEqual({
      type: 'limit',
      limit: 'tide',
    })
  })
})

describe('restoreSession 번지는 불', () => {
  // 불씨 (1,1)에서 숯 벽 (2,1)과 숯 다리 (3,1), (4,1)로 이어진 판
  const FIRE_STAGE: Stage = {
    version: 1,
    id: '16-1',
    heights: [
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ],
    fire: ['......', '.*#==.'],
    start: { x: 1, y: 0 },
    goal: { x: 5, y: 0 },
    entities: [],
  }
  const burnt = played(FIRE_STAGE, ['down', 'up', 'down'])

  it('켠 불씨와 불붙은 숯과 재를 그대로 이어간다', () => {
    expect(burnt.sparks).toEqual([])
    expect(burnt.burning).toEqual([{ x: 4, y: 1 }])
    expect(burnt.heights[1][3]).toBe(-1)
    expect(restoreSession(toSession(burnt), FIRE_STAGE)).toEqual(burnt)
  })

  it('불이 없던 때 저장한 것은 판의 처음 불씨로 읽는다', () => {
    const session = {
      ...toSession(createState(FIRE_STAGE)),
      sparks: undefined,
      burning: undefined,
      ashes: undefined,
    }

    expect(restoreSession(session, FIRE_STAGE)).toEqual(createState(FIRE_STAGE))
  })

  it('판에 없는 불씨나 숯 칸은 버린다', () => {
    const session = toSession(burnt)

    expect(restoreSession({ ...session, sparks: [{ x: 2, y: 1 }] }, FIRE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, burning: [{ x: 1, y: 1 }] }, FIRE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, ashes: [{ x: 0, y: 0 }] }, FIRE_STAGE)).toBeNull()
  })
})

describe('restoreSession 화로', () => {
  // 화로 (1,0), 상자 (3,0), 타는 짐 판
  const BRAZIER_STAGE: Stage = {
    version: 1,
    id: '17-10',
    heights: [[0, 0, 0, 0, 0, 0]],
    fire: ['.@....'],
    start: { x: 0, y: 0 },
    goal: { x: 5, y: 0 },
    entities: [{ type: 'box', x: 3, y: 0 }],
    rules: { burnBox: true },
  }
  const burnt = played(BRAZIER_STAGE, ['right', 'right', 'right'])

  it('큐브 불의 남은 수와 재 자국을 그대로 이어간다', () => {
    expect(burnt.flame).toBe(2)
    expect(burnt.charred).toEqual([{ x: 4, y: 0 }])
    expect(restoreSession(toSession(burnt), BRAZIER_STAGE)).toEqual(burnt)
  })

  it('화로가 없던 때 저장한 것은 불 없이 자국 없이 읽는다', () => {
    const session = { ...toSession(burnt), flame: undefined, charred: undefined }

    expect(restoreSession(session, BRAZIER_STAGE)).toEqual({ ...burnt, flame: 0, charred: [] })
  })

  it('남은 수가 0에서 4 밖이거나 자국이 상자보다 많으면 버린다', () => {
    const session = toSession(burnt)
    const twice = [
      { x: 4, y: 0 },
      { x: 2, y: 0 },
    ]

    expect(restoreSession({ ...session, flame: 5 }, BRAZIER_STAGE)).toBeNull()
    expect(restoreSession({ ...session, flame: -1 }, BRAZIER_STAGE)).toBeNull()
    expect(restoreSession({ ...session, charred: twice }, BRAZIER_STAGE)).toBeNull()
  })
})

describe('restoreSession 꼬리 불', () => {
  // 꼬리 불 판, 한 줄 다섯 칸
  const TRAIL_STAGE: Stage = {
    version: 1,
    id: '20-10',
    heights: [[0, 0, 0, 0, 0]],
    fire: ['.....'],
    start: { x: 0, y: 0 },
    goal: { x: 4, y: 0 },
    entities: [],
    rules: { trail: true },
  }
  const walked = played(TRAIL_STAGE, ['right', 'right'])

  it('꼬리 불 칸과 남은 수를 그대로 이어간다', () => {
    expect(walked.trail).toEqual([
      { x: 0, y: 0, left: 2 },
      { x: 1, y: 0, left: 3 },
    ])
    expect(restoreSession(toSession(walked), TRAIL_STAGE)).toEqual(walked)
  })

  it('꼬리 불이 없던 때 저장한 것은 꼬리 없이 판의 처음 불로 읽는다', () => {
    const session = { ...toSession(walked), trail: undefined, flame: undefined }

    expect(restoreSession(session, TRAIL_STAGE)).toEqual({ ...walked, trail: [] })
  })

  it('남은 수가 1에서 3 밖이거나 칸이 판 밖이면 버린다', () => {
    const session = toSession(walked)

    expect(restoreSession({ ...session, trail: [{ x: 0, y: 0, left: 4 }] }, TRAIL_STAGE)).toBeNull()
    expect(restoreSession({ ...session, trail: [{ x: 0, y: 0, left: 0 }] }, TRAIL_STAGE)).toBeNull()
    expect(restoreSession({ ...session, trail: [{ x: 9, y: 0, left: 1 }] }, TRAIL_STAGE)).toBeNull()
  })
})

describe('restoreSession 막대', () => {
  // 막대 (1,0)-(2,0)을 밀어 두 칸 구덩이에 다리를 놓는 판
  const BAR_STAGE: Stage = {
    version: 1,
    id: '19-1',
    heights: [[0, 0, 0, -1, -1, 0]],
    start: { x: 0, y: 0 },
    goal: { x: 5, y: 0 },
    entities: [{ type: 'bar', x: 1, y: 0, axis: 'x' }],
  }
  const onBridge = played(BAR_STAGE, ['right', 'right', 'right'])

  it('막대 자리와 높이를 이어가고 다리 위 큐브도 이어간다', () => {
    expect(onBridge.player).toEqual({ x: 3, y: 0 })
    expect(restoreSession(toSession(onBridge), BAR_STAGE)).toEqual(onBridge)
  })

  it('다리 위 해골도 이어간다', () => {
    const stage: Stage = {
      ...BAR_STAGE,
      entities: [...BAR_STAGE.entities, { type: 'skull', x: 5, y: 0 }],
    }
    const skulls = [{ x: 4, y: 0 }]
    const crossing = { ...played(stage, ['right', 'right']), skulls }

    expect(restoreSession(toSession(crossing), stage)?.skulls).toEqual(skulls)
  })

  it('막대가 판보다 적거나 세 칸 막대가 보스 판 밖이면 버린다', () => {
    const session = toSession(onBridge)

    expect(restoreSession({ ...session, bars: [] }, BAR_STAGE)).toBeNull()
    expect(
      restoreSession({ ...session, bars: [{ ...onBridge.bars[0], length: 3 }] }, BAR_STAGE),
    ).toBeNull()
  })
})

describe('restoreSession 화약통', () => {
  // 화로 (0,0)에서 불을 붙여 화약통 (2,0)을 터뜨리면 (3,0)이 깎이는 판
  const KEG_STAGE: Stage = {
    version: 1,
    id: '18-1',
    heights: [[0, 0, 0, 1, 0]],
    fire: ['@....'],
    start: { x: 1, y: 0 },
    goal: { x: 4, y: 0 },
    entities: [{ type: 'keg', x: 2, y: 0 }],
  }
  const FUSE_STAGE: Stage = { ...KEG_STAGE, entities: [{ type: 'keg', x: 2, y: 0, fuse: true }] }
  const blown = played(KEG_STAGE, ['left', 'right', 'right'])
  const lit = played(FUSE_STAGE, ['left', 'right', 'right', 'left'])

  it('깎인 높이와 화약통 자리와 심지 남은 수를 그대로 이어간다', () => {
    expect(blown.heights[0][3]).toBe(0)
    expect(blown.kegs).toEqual([])
    expect(blown.scorched).toEqual([{ x: 2, y: 0 }])
    expect(restoreSession(toSession(blown), KEG_STAGE)).toEqual(blown)
    expect(lit.kegs).toEqual([{ x: 2, y: 0, fuse: true, lit: 3 }])
    expect(restoreSession(toSession(lit), FUSE_STAGE)).toEqual(lit)
  })

  it('화약통이 없던 때 저장한 것은 판의 처음 화약통으로 읽는다', () => {
    const start = createState(KEG_STAGE)
    const session = { ...toSession(start), kegs: undefined }

    expect(restoreSession(session, KEG_STAGE)).toEqual(start)
  })

  it('터진 자리가 없던 때 저장한 것은 빈 목록으로 읽는다', () => {
    const session = { ...toSession(blown), scorched: undefined }

    expect(restoreSession(session, KEG_STAGE)).toEqual({ ...blown, scorched: [] })
  })

  it('터진 자리가 판 밖이거나 화약통보다 많으면 버린다', () => {
    const session = toSession(blown)
    const twice = [
      { x: 2, y: 0 },
      { x: 2, y: 0 },
    ]

    expect(restoreSession({ ...session, scorched: [{ x: 9, y: 0 }] }, KEG_STAGE)).toBeNull()
    expect(restoreSession({ ...session, scorched: twice }, KEG_STAGE)).toBeNull()
  })

  it('심지 남은 수가 0에서 4 밖이거나 화약통이 판보다 많으면 버린다', () => {
    const session = toSession(lit)
    const keg = { x: 2, y: 0, fuse: true, lit: 5 }

    expect(restoreSession({ ...session, kegs: [keg] }, FUSE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, kegs: [{ ...keg, lit: 1 }, keg] }, FUSE_STAGE)).toBeNull()
  })
})

describe('restoreSession 그림자 다리', () => {
  // (3,0) (4,0)이 그림자 다리 두 칸
  const SHADOW: Stage = {
    version: 1,
    id: '21-10',
    heights: [
      [0, 0, 0, -1, -1, 0, 0],
      [0, 0, 0, -1, -1, 0, 0],
    ],
    shadow: ['...00..', '.......'],
    start: { x: 6, y: 0 },
    goal: { x: 0, y: 1 },
    entities: [],
  }

  it('다리 위에서 나가도 그 자리와 돌아갈 칸을 이어간다', () => {
    const path: Direction[] = ['left', 'down', 'up', 'down', 'up', 'left']
    const state = path.reduce((s, d) => move(s, d).state, createState(SHADOW))

    expect(state.player).toEqual({ x: 4, y: 0 })
    expect(state.entry).toEqual({ x: 5, y: 0 })
    expect(restoreSession(toSession(state), SHADOW)).toEqual(state)
  })
})

describe('restoreSession 해골', () => {
  const walked = played(LURE_STAGE, ['right', 'up', 'right', 'right', 'right', 'down'])

  it('걸어온 해골 자리를 그대로 이어간다', () => {
    expect(walked.skulls).toEqual([{ x: 3, y: 0 }])
    expect(restoreSession(toSession(walked), LURE_STAGE)).toEqual(walked)
  })

  it('밀린 보스 해골을 보스로 이어간다', () => {
    const stage: Stage = {
      ...LURE_STAGE,
      entities: LURE_STAGE.entities.map((e) => (e.type === 'skull' ? { ...e, boss: true } : e)),
    }
    const pushed = played(stage, ['right'])

    expect(pushed.skulls).toEqual([{ x: 2, y: 1, boss: true }])
    expect(restoreSession(toSession(pushed), stage)).toEqual(pushed)
  })

  it('보스 해골 수가 판과 다르면 버린다', () => {
    const session = toSession(walked)
    const skulls = [{ x: 3, y: 0, boss: true as const }]

    expect(restoreSession({ ...session, skulls }, LURE_STAGE)).toBeNull()
  })

  it('해골 수가 판과 다르거나 바닥 없는 칸에 있으면 버린다', () => {
    const session = toSession(walked)

    expect(restoreSession({ ...session, skulls: [] }, LURE_STAGE)).toBeNull()
    expect(restoreSession({ ...session, skulls: [{ x: 9, y: 0 }] }, LURE_STAGE)).toBeNull()
  })
})

describe('restoreSession 눈', () => {
  // 눈 (0,1)이 보는 가운뎃줄, (2,2)는 한 번 밟고 떠나면 무너지는 칸
  const EYE_STAGE: Stage = {
    version: 1,
    id: '24-1',
    heights: [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ],
    cracks: ['....', '....', '..1.'],
    start: { x: 3, y: 2 },
    goal: { x: 0, y: 0 },
    entities: [{ type: 'eye', x: 0, y: 1, dir: 'right' }],
  }

  it('눈앞 길에서 나가도 들어서기 전 칸과 들어선 쪽을 이어간다', () => {
    const state = played(EYE_STAGE, ['up', 'up', 'up', 'up', 'up'])

    expect(state).toMatchObject({ player: { x: 3, y: 1 }, moves: 5 })
    expect(state.entry).toEqual({ x: 3, y: 2, direction: 'up' })
    expect(restoreSession(toSession(state), EYE_STAGE)).toEqual(state)
  })

  it('들어서기 전 칸이 무너졌어도 이어간다', () => {
    const state = played(EYE_STAGE, ['up', 'up', 'up', 'left', 'up'])

    expect(state.heights[2][2]).toBe(-1)
    expect(state.entry).toEqual({ x: 2, y: 2, direction: 'up' })
    expect(restoreSession(toSession(state), EYE_STAGE)).toEqual(state)
  })

  it('들어서기 전 칸이나 들어선 쪽이 이상하면 버린다', () => {
    const session = toSession(played(EYE_STAGE, ['up', 'up', 'up', 'up', 'up']))
    const broken = [
      { x: 9, y: 2, direction: 'up' },
      { x: 3, y: 2, direction: 'north' },
    ]

    broken.forEach((entry) => {
      expect(restoreSession({ ...session, entry }, EYE_STAGE)).toBeNull()
    })
  })
})

describe('restoreSession 갈고리', () => {
  // 갈고리 (1,0)이 앞의 구덩이를 상자로 메우고 해골과 화약통과 막대를 끌어오는 판
  const HOOK_STAGE: Stage = {
    version: 1,
    id: '23-10',
    heights: [[1, 1, -1, 1, 1, 1, 1, 1, 1]],
    start: { x: 0, y: 0 },
    goal: { x: 8, y: 0 },
    entities: [
      { type: 'hook', x: 1, y: 0 },
      { type: 'box', x: 3, y: 0 },
      { type: 'skull', x: 4, y: 0 },
      { type: 'keg', x: 5, y: 0 },
      { type: 'bar', x: 6, y: 0, axis: 'x' },
    ],
    rules: { pierce: true },
  }

  it('끌어서 메운 높이와 끌려온 것의 자리를 그대로 이어간다', () => {
    const shot = played(HOOK_STAGE, ['right'])

    expect(shot.boxes).toEqual([])
    expect(shot.heights[0][2]).toBe(1)
    expect([shot.skulls[0].x, shot.kegs[0].x, shot.bars[0].x]).toEqual([3, 4, 5])
    expect(restoreSession(toSession(shot), HOOK_STAGE)).toEqual(shot)
  })
})
