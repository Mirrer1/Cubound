import { type CheckContext, isObject } from './stageCheck'

const STEPS = new Map([
  ['up', { dx: 0, dy: -1 }],
  ['right', { dx: 1, dy: 0 }],
  ['down', { dx: 0, dy: 1 }],
  ['left', { dx: -1, dy: 0 }],
])

// 눈과 상호작용을 정하지 않은 요소, 한 판 금지
const BANNED_ENTITIES: [string, string][] = [
  ['warp', '짝 칸이'],
  ['tram', '움직이는 발판이'],
  ['vine', '덩굴이'],
  ['seed', '씨앗이'],
]

export const checkEyes = ({ data, grid, entities, add, isFloor }: CheckContext) => {
  const has = (type: string) => entities.some((e) => isObject(e) && e.type === type)
  if (!has('eye')) {
    if (isObject(data.rules) && data.rules.turn === true) add('rules.turn 판에 눈이 없다')
    return
  }

  entities.forEach((e, i) => {
    if (!isObject(e) || e.type !== 'eye' || !isFloor(e)) return
    const step = STEPS.get(e.dir as string)
    if (!step) return add(`entities[${i}]의 dir은 네 방향 중 하나여야 한다`)

    const level = grid[e.y][e.x]
    let { x, y } = { x: e.x + step.dx, y: e.y + step.dy }
    while (grid[y]?.[x] === level) {
      if (isFloor(data.start) && data.start.x === x && data.start.y === y) {
        add(`start가 entities[${i}]의 눈앞 길에 있다`)
      }
      x += step.dx
      y += step.dy
    }
  })

  if (data.ice !== undefined) add('눈 판에 얼음이 있다')
  if (data.swamp !== undefined) add('눈 판에 늪이 있다')
  if (data.mushroom !== undefined) add('눈 판에 버섯이 있다')
  if (data.water !== undefined) add('눈 판에 물이 있다')
  if (data.shadow !== undefined) add('눈 판에 그림자 다리가 있다')
  if (isObject(data.rules) && data.rules.wind !== undefined) add('눈 판에 바람이 있다')
  if (has('keg') && Array.isArray(data.fire) && data.fire.join('').includes('@')) {
    add('눈 판에 화로와 화약통이 함께 있다')
  }
  BANNED_ENTITIES.forEach(([type, name]) => {
    if (has(type)) add(`눈 판에 ${name} 있다`)
  })
}
