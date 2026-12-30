import type { Direction, FloorLadder, GameState, LeaningLadder, MoveResult, Point } from '../types'
import { boxLanding } from './boxRule'
import { hasBox, isFrozen, same } from './cellRule'
import { fireAt } from './fireRule'
import { climbsLeft, limitBlocked } from './limitRule'
import { SEED_WAIT, canPlant, isPlanted } from './seedRule'
import { isFloodable } from './sluiceRule'
import { floorAt, standHeight } from './stateRule'
import { arrive } from './walkRule'

// 끌려온 사다리가 놓일 맨바닥, 판에 처음 놓을 수 있는 칸과 같은 기준
export const ladderLanding = (state: GameState, p: Point, level: number): number | null => {
  const floor = boxLanding(state, p, level)
  const plain =
    (fireAt(state.stage, p) ?? '.') === '.' &&
    !state.cracks.some((c) => c.left >= 0 && same(c, p)) &&
    !state.stage.entities.some(
      (e) => ['switch', 'door', 'lift', 'hook'].includes(e.type) && same(e, p),
    )
  return floor !== null && floor >= 0 && plain ? floor : null
}

// 그 칸의 사다리, 놓인 것 먼저이고 기댄 것이 둘이면 놓은 차례와 무관한 하나
export const ladderAt = (state: GameState, p: Point): FloorLadder | LeaningLadder | undefined =>
  state.ladders.find((l) => same(l, p)) ??
  state.leaningLadders
    .filter((l) => same(l, p))
    .sort((a, b) => a.direction.localeCompare(b.direction))[0]

// to 칸에 놓인 모습, 기댔던 사다리는 기댄 방향 그대로 누움
export const laidAt = (ladder: FloorLadder | LeaningLadder, { x, y }: Point): FloorLadder => {
  const across =
    'direction' in ladder
      ? ladder.direction === 'up' || ladder.direction === 'down'
      : ladder.dir === 'down'
  return across ? { x, y, dir: 'down' } : { x, y }
}

// 한 층 높은 칸 쪽으로 미는 수의 결과, 기댄 사다리로 오르기와 사다리 놓기와 발밑에 씨앗 심기
export const climbOrPlaceLadder = (
  state: GameState,
  to: Point,
  direction: Direction,
): MoveResult | null => {
  const from = state.player
  const toFloor = floorAt(state, to)
  // 녹으면 물 위에 남는 언 칸과 물이 오르면 잠기는 칸은 놓기와 심기 모두 불가
  if (
    hasBox(state, from) ||
    isFrozen(state, from) ||
    isFloodable(state.stage, from) ||
    toFloor !== standHeight(state, from) + 1
  ) {
    return null
  }

  if (state.leaningLadders.some((l) => same(l, from) && l.direction === direction)) {
    if (climbsLeft(state) === 0) return limitBlocked(state, direction, 'climbs')

    const climbing: GameState = { ...state, climbs: state.climbs + 1 }
    return arrive(climbing, to, direction, { type: 'climbed', from, to, via: 'ladder' })
  }

  if (state.carrying === 'seed') {
    if (!canPlant(state, from)) return null

    const at = { x: from.x, y: from.y }
    return {
      state: {
        ...state,
        carrying: null,
        planted: [...state.planted, { ...at, left: SEED_WAIT, rises: 0 }],
        moves: state.moves + 1,
      },
      events: [{ type: 'planted', at, direction }],
    }
  }

  // 솟으면 사다리 높이가 어긋나는 심은 칸은 사다리 발치와 기댈 칸 모두 불가
  if (!state.carrying || isPlanted(state, from) || isPlanted(state, to)) return null

  const ladder = { ...from, direction }
  return {
    state: {
      ...state,
      carrying: null,
      leaningLadders: [...state.leaningLadders, ladder],
      moves: state.moves + 1,
    },
    events: [{ type: 'placed', ladder }],
  }
}
