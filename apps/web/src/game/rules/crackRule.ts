import type { GameEvent, GameState, MoveResult, Point } from '../types'
import { hasBar, hasBox, hasKeg, hasStone, same } from './cellRule'

// 칸을 딛는 것, 상자 위에 선 큐브는 제외, 한 수에 자리를 잇는 해골끼리는 순서로 구분
const restingOn = (state: GameState, p: Point) => {
  if (hasBox(state, p) || hasStone(state, p) || hasKeg(state, p) || hasBar(state, p)) return 'box'
  if (same(state.player, p)) return 'player'
  const skull = state.skulls.findIndex((s) => same(s, p))
  return skull < 0 ? null : skull
}

// 기대 놓은 사다리가 선 칸은 다 닳아도 유지, 허공에 남는 사다리 방지
const holdsLadder = (state: GameState, p: Point) => state.leaningLadders.some((l) => same(l, p))

// 닳는 칸은 before와 after 사이에 새로 딛는 것이 올라선 칸, 무너지는 칸은 다 닳은 뒤 비고 base에서도 빈 칸
// landed는 갈고리에 끌려온 것이 새로 앉은 칸, 다른 것이 막 떠난 자리라도 닳는 칸
export const crumble = (
  before: GameState,
  after: GameState,
  base: GameState = after,
  landed: Point[] = [],
): MoveResult => {
  if (base.cracks.length === 0) return { state: base, events: [] }

  const events: GameEvent[] = []
  const heights = [...base.heights]

  const cracks = base.cracks.map((crack) => {
    const was = restingOn(before, crack)
    const now = restingOn(after, crack)
    const swapped = landed.some((p) => same(p, crack))
    // 기댄 사다리가 붙들던 빈 칸, 갈고리에 끌려간 수에 무너지는 자리
    const held = now === null && holdsLadder(before, crack)
    if (crack.left < 0 || (was === now && !swapped && !held)) return crack

    const { x, y } = crack
    if (now !== null) {
      // 다 닳은 칸에 올라선 수는 횟수 그대로, 흔들림 연출 몫 이벤트
      if (crack.left === 0) {
        events.push({ type: 'cracked', at: { x, y }, left: 0, gone: false, worn: true })
        return crack
      }
      events.push({ type: 'cracked', at: { x, y }, left: crack.left - 1, gone: false })
      return { x, y, left: crack.left - 1 }
    }

    const gone = crack.left === 0 && restingOn(base, crack) === null && !holdsLadder(base, crack)
    if (!gone) return crack
    events.push({ type: 'cracked', at: { x, y }, left: 0, gone: true })
    heights[y] = heights[y].map((h, i) => (i === x ? -1 : h))
    return { x, y, left: -1 }
  })

  if (events.length === 0) return { state: base, events }
  return { state: { ...base, cracks, heights }, events }
}
