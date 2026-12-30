import { describe, expect, it } from 'vitest'

import { VALID, errorsOf } from './testStages'

const HOOK = { type: 'hook', x: 1, y: 1 }

// 갈고리 (1,1), 상자 (0,1)
const HOOK_VALID = {
  ...VALID,
  id: '23-1',
  heights: [
    [0, 0, 0],
    [0, 0, 0],
  ],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [HOOK, { type: 'box', x: 0, y: 1 }],
  guides: undefined,
  zones: [{ x: 0, y: 0, w: 3, h: 2 }],
}

const on = (extra: object) => errorsOf({ ...HOOK_VALID, ...extra })

const add = (...list: object[]) => on({ entities: [...HOOK_VALID.entities, ...list] })

describe('checkHooks', () => {
  it('갈고리를 여럿 둘 수 있다', () => {
    expect(add()).toEqual([])
    expect(add({ type: 'hook', x: 2, y: 1 })).toEqual([])
  })

  it('얼음, 늪, 버섯, 물, 바람, 그림자 다리와 한 판에 둘 수 없다', () => {
    expect(on({ ice: ['...', '..#'] })).toContain('갈고리 판에 얼음이 있다')
    expect(on({ swamp: ['...', '..#'] })).toContain('갈고리 판에 늪이 있다')
    expect(on({ mushroom: ['...', '..#'] })).toContain('갈고리 판에 버섯이 있다')
    expect(on({ water: 1 })).toContain('갈고리 판에 물이 있다')
    expect(on({ rules: { wind: 'up' } })).toContain('갈고리 판에 바람이 있다')
    expect(
      on({
        heights: [
          [0, 0, 0],
          [0, 0, -1],
        ],
        shadow: ['...', '..0'],
      }),
    ).toContain('갈고리 판에 그림자 다리가 있다')
  })

  it('짝 칸, 움직이는 발판, 덩굴, 씨앗과 한 판에 둘 수 없다', () => {
    expect(
      add({ type: 'warp', x: 1, y: 0, id: 'w' }, { type: 'warp', x: 2, y: 1, id: 'w' }),
    ).toContain('갈고리 판에 짝 칸이 있다')
    expect(
      add({ type: 'tram', id: 't', x: 2, y: 1, level: 0, cells: [{ x: 2, y: 1 }], dir: 1 }),
    ).toContain('갈고리 판에 움직이는 발판이 있다')
    expect(add({ type: 'vine', id: 'v', x: 1, y: 0, cells: [{ x: 2, y: 1 }] })).toContain(
      '갈고리 판에 덩굴이 있다',
    )
    expect(add({ type: 'seed', x: 2, y: 1 })).toContain('갈고리 판에 씨앗이 있다')
  })

  it('꿰뚫는 판에는 갈고리가 있어야 한다', () => {
    expect(on({ rules: { pierce: true } })).toEqual([])
    expect(on({ entities: [], rules: { pierce: true } })).toContain(
      'rules.pierce 판에 갈고리가 없다',
    )
    expect(on({ rules: { pierce: 1 } })).toContain('rules.pierce는 참이나 거짓이어야 한다')
  })

  it('사다리는 꿰뚫는 판이 아닐 때만 같이 둘 수 있다', () => {
    const entities = [...HOOK_VALID.entities, { type: 'ladder', x: 2, y: 1 }]

    expect(on({ entities })).toEqual([])
    expect(on({ entities, rules: { pierce: true } })).toEqual(['rules.pierce 판에 사다리가 있다'])
  })

  it('시작 칸, 목표 칸, 무너지는 칸, 불 칸에 둘 수 없다', () => {
    const reserved = 'entities[0]이 시작이나 목표 칸에 있다'

    expect(on({ start: { x: 1, y: 1 } })).toContain(reserved)
    expect(on({ goal: { x: 1, y: 1 } })).toContain(reserved)
    expect(on({ cracks: ['...', '.2.'] })).toContain('entities[0]이 무너지는 칸에 있다')
    for (const c of '*#=@') {
      expect(on({ fire: ['...', `.${c}.`] })).toContain('entities[0]가 불씨나 숯 칸에 있다')
    }
  })

  it('다른 오브젝트와 같은 칸에 둘 수 없다', () => {
    const { x, y } = HOOK
    const shared = 'entities[2]이 다른 오브젝트와 같은 칸에 있다'

    expect(add({ type: 'box', x, y })).toContain(shared)
    expect(add({ type: 'switch', x, y, target: 'a' })).toContain(shared)
    expect(add({ type: 'bar', x, y: y - 1, axis: 'y' })).toContain(
      'entities[2]의 막대가 다른 오브젝트와 같은 칸에 있다',
    )
  })
})
