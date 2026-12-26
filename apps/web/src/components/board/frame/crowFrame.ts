import { crowSide, isPerch } from '../view'
import type { HookScene } from './hookFrame'
import { isDark } from '@/game/rules'
import type { GameEvent, GameState, Point } from '@/game/types'

interface CrowScene {
  moving: boolean
  hook: HookScene | null
}

// 갈고리와 끌려오는 것이 지나거나 옆에서 화약통이 터지는 칸
const isStirred = ({ moving, hook }: CrowScene, events: GameEvent[], p: Point) =>
  hook?.bare.split(' ').includes(`${p.x}-${p.y}`) ||
  (moving &&
    events.some(
      (e) => e.type === 'exploded' && Math.abs(e.at.x - p.x) <= 1 && Math.abs(e.at.y - p.y) <= 1,
    ))

// 까마귀가 날아가는 때와 화면 옆 방향, 방향은 큐브가 옆 칸일 때만 그 반대쪽
export const crowFlight = (
  scene: CrowScene,
  game: GameState,
  events: GameEvent[],
  cells: Point[],
) => {
  const near = cells.some((p) => Math.abs(p.x - game.player.x) + Math.abs(p.y - game.player.y) <= 1)
  return {
    leave:
      near || isDark(game) || cells.some((p) => !isPerch(game, p) || isStirred(scene, events, p)),
    side: crowSide(cells, game.player, near),
  }
}
