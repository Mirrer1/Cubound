import { describe, expect, it } from 'vitest'

import { VALID, errorsOf } from './testStages'

const EYE = { type: 'eye', x: 0, y: 1, dir: 'right' }

// 눈 (0,1)이 보는 아랫줄, 시작과 목표는 윗줄
const EYE_VALID = {
  ...VALID,
  id: '24-1',
  heights: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [EYE],
  guides: undefined,
  zones: [{ x: 0, y: 0, w: 3, h: 2 }],
}

const on = (extra: object) => errorsOf({ ...EYE_VALID, ...extra })

const add = (...list: object[]) => on({ entities: [...EYE_VALID.entities, ...list] })

describe('checkEyes', () => {
  it('눈을 여럿 둘 수 있고 집은 눈앞 길에 있어도 된다', () => {
    expect(on({})).toEqual([])
    expect(add({ type: 'eye', x: 2, y: 1, dir: 'up' })).toEqual([])
  })

  it('바라보는 쪽은 네 방향 중 하나여야 한다', () => {
    const wrong = 'entities[0]의 dir은 네 방향 중 하나여야 한다'

    expect(on({ entities: [{ ...EYE, dir: 'north' }] })).toContain(wrong)
    expect(on({ entities: [{ type: 'eye', x: 0, y: 1 }] })).toContain(wrong)
  })

  it('시작 칸은 눈앞 길에 둘 수 없다', () => {
    const lane = 'start가 entities[0]의 눈앞 길에 있다'
    const start = { x: 2, y: 1 }

    expect(on({ start })).toContain(lane)
    expect(on({ start, entities: [EYE, { type: 'box', x: 1, y: 1 }] })).toContain(lane)
    expect(
      on({
        start,
        heights: [
          [0, 0, 0],
          [0, 1, 0],
        ],
      }),
    ).toEqual([])
  })

  it('얼음, 늪, 버섯, 물, 바람, 그림자 다리와 한 판에 둘 수 없다', () => {
    expect(on({ ice: ['...', '..#'] })).toContain('눈 판에 얼음이 있다')
    expect(on({ swamp: ['...', '..#'] })).toContain('눈 판에 늪이 있다')
    expect(on({ mushroom: ['...', '..#'] })).toContain('눈 판에 버섯이 있다')
    expect(on({ water: 1 })).toContain('눈 판에 물이 있다')
    expect(on({ rules: { wind: 'up' } })).toContain('눈 판에 바람이 있다')
    expect(
      on({
        heights: [
          [0, 0, 0],
          [0, 0, -1],
        ],
        shadow: ['...', '..0'],
      }),
    ).toContain('눈 판에 그림자 다리가 있다')
  })

  it('화로와 화약통을 함께 둘 수 없다', () => {
    const both = '눈 판에 화로와 화약통이 함께 있다'
    const fire = ['...', '..@']
    const keg = { type: 'keg', x: 1, y: 0 }

    expect(on({ fire, entities: [EYE, keg] })).toContain(both)
    expect(on({ fire })).toEqual([])
    expect(add(keg)).toEqual([])
  })

  it('짝 칸, 움직이는 발판, 덩굴, 씨앗과 한 판에 둘 수 없다', () => {
    expect(
      add({ type: 'warp', x: 1, y: 0, id: 'w' }, { type: 'warp', x: 2, y: 1, id: 'w' }),
    ).toContain('눈 판에 짝 칸이 있다')
    expect(
      add({ type: 'tram', id: 't', x: 2, y: 1, level: 0, cells: [{ x: 2, y: 1 }], dir: 1 }),
    ).toContain('눈 판에 움직이는 발판이 있다')
    expect(add({ type: 'vine', id: 'v', x: 1, y: 0, cells: [{ x: 2, y: 1 }] })).toContain(
      '눈 판에 덩굴이 있다',
    )
    expect(add({ type: 'seed', x: 2, y: 1 })).toContain('눈 판에 씨앗이 있다')
  })

  it('도는 판에는 눈이 있어야 한다', () => {
    expect(on({ rules: { turn: true } })).toEqual([])
    expect(on({ entities: [], rules: { turn: true } })).toContain('rules.turn 판에 눈이 없다')
    expect(on({ rules: { turn: 1 } })).toContain('rules.turn은 참이나 거짓이어야 한다')
  })

  it('다른 오브젝트, 시작 칸, 목표 칸, 무너지는 칸, 불 칸에 둘 수 없다', () => {
    const reserved = 'entities[0]이 시작이나 목표 칸에 있다'

    expect(add({ type: 'box', x: 0, y: 1 })).toContain(
      'entities[1]이 다른 오브젝트와 같은 칸에 있다',
    )
    expect(on({ start: { x: 0, y: 1 } })).toContain(reserved)
    expect(on({ goal: { x: 0, y: 1 } })).toContain(reserved)
    expect(on({ cracks: ['...', '1..'] })).toContain('entities[0]이 무너지는 칸에 있다')
    expect(on({ fire: ['...', '*..'] })).toContain('entities[0]가 불씨나 숯 칸에 있다')
  })
})
