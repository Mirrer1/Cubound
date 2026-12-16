import { type CheckContext, isObject } from './stageCheck'

// 해골과 상호작용을 정하지 않은 요소, 한 판 금지
const BANNED_ENTITIES: [string, string][] = [
  ['warp', '짝 칸이'],
  ['tram', '움직이는 발판이'],
  ['vine', '덩굴이'],
  ['seed', '씨앗이'],
]

export const checkSkulls = ({ data, entities, add }: CheckContext) => {
  if (!entities.some((e) => isObject(e) && e.type === 'skull')) return

  const isBoss = (e: unknown) => isObject(e) && e.type === 'skull' && e.boss !== undefined
  entities.forEach((e, i) => {
    if (isBoss(e) && isObject(e) && e.boss !== true) add(`entities[${i}]의 boss는 true여야 한다`)
  })
  if (entities.filter(isBoss).length > 1) add('보스 해골이 둘 이상이다')

  if (data.ice !== undefined) add('해골 판에 얼음이 있다')
  if (data.swamp !== undefined) add('해골 판에 늪이 있다')
  if (data.mushroom !== undefined) add('해골 판에 버섯이 있다')
  if (data.water !== undefined) add('해골 판에 물이 있다')
  if (data.shadow !== undefined) add('해골 판에 그림자 다리가 있다')
  if (isObject(data.rules) && data.rules.wind !== undefined) add('해골 판에 바람이 있다')
  BANNED_ENTITIES.forEach(([type, name]) => {
    if (entities.some((e) => isObject(e) && e.type === type)) add(`해골 판에 ${name} 있다`)
  })
}
