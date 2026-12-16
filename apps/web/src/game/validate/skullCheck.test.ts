import { describe, expect, it } from 'vitest'

import { VALID, errorsOf } from './testStages'

// 해골 (0,0)과 (2,1)
const SKULL_VALID = {
  ...VALID,
  id: '22-1',
  heights: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  start: { x: 1, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [
    { type: 'skull', x: 0, y: 0 },
    { type: 'skull', x: 2, y: 1 },
  ],
  guides: undefined,
  zones: [{ x: 0, y: 0, w: 3, h: 2 }],
}

describe('checkSkulls', () => {
  it('해골은 무너지는 칸과 스위치 위에서도 시작한다', () => {
    const entities = [
      ...SKULL_VALID.entities,
      { type: 'switch', x: 2, y: 1, target: 'a' },
      { type: 'door', x: 1, y: 1, id: 'a' },
    ]

    expect(errorsOf(SKULL_VALID)).toEqual([])
    expect(errorsOf({ ...SKULL_VALID, entities, cracks: ['2..', '...'] })).toEqual([])
  })

  it('보스 해골은 한 판에 하나고 boss는 true만 쓴다', () => {
    const mark = (...marks: unknown[]) =>
      errorsOf({
        ...SKULL_VALID,
        entities: SKULL_VALID.entities.map((e, i) => ({ ...e, boss: marks[i] })),
      })

    expect(mark(true)).toEqual([])
    expect(mark(true, true)).toContain('보스 해골이 둘 이상이다')
    expect(mark(false)).toContain('entities[0]의 boss는 true여야 한다')
  })

  it('얼음, 늪, 버섯, 물, 바람, 그림자 다리와 한 판에 둘 수 없다', () => {
    const on = (extra: object) => errorsOf({ ...SKULL_VALID, ...extra })

    expect(on({ ice: ['...', '.#.'] })).toContain('해골 판에 얼음이 있다')
    expect(on({ swamp: ['...', '.#.'] })).toContain('해골 판에 늪이 있다')
    expect(on({ mushroom: ['...', '.#.'] })).toContain('해골 판에 버섯이 있다')
    expect(on({ water: 1 })).toContain('해골 판에 물이 있다')
    expect(on({ rules: { wind: 'up' } })).toContain('해골 판에 바람이 있다')
    expect(
      on({
        heights: [
          [0, 0, 0],
          [0, -1, 0],
        ],
        shadow: ['...', '.0.'],
      }),
    ).toContain('해골 판에 그림자 다리가 있다')
  })

  it('짝 칸, 움직이는 발판, 덩굴, 씨앗과 한 판에 둘 수 없다', () => {
    const add = (...list: object[]) =>
      errorsOf({ ...SKULL_VALID, entities: [...SKULL_VALID.entities, ...list] })

    expect(
      add({ type: 'warp', x: 0, y: 1, id: 'w' }, { type: 'warp', x: 1, y: 1, id: 'w' }),
    ).toContain('해골 판에 짝 칸이 있다')
    expect(
      add({ type: 'tram', id: 't', x: 0, y: 1, level: 0, cells: [{ x: 0, y: 1 }], dir: 1 }),
    ).toContain('해골 판에 움직이는 발판이 있다')
    expect(add({ type: 'vine', id: 'v', x: 0, y: 1, cells: [{ x: 1, y: 1 }] })).toContain(
      '해골 판에 덩굴이 있다',
    )
    expect(add({ type: 'seed', x: 0, y: 1 })).toContain('해골 판에 씨앗이 있다')
  })
})
