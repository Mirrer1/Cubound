import type { sceneFrame } from './sceneFrame'
import { railsUnder, underWall } from './tramFrame'
import type { VineLook } from './vineFrame'
import { toScreen } from '@/game/iso'
import type { Point } from '@/game/types'

// x, y는 화면 좌표, p는 칸 좌표, 다시 구멍이 되는 메운 칸은 사라지기 전 높이
// 구덩이로 그리는 칸, 발판 길과 아직 바닥 없는 덩굴 길
// bare는 칸 없이 그 위에 걸친 것만 그리는 구덩이 칸, bareKeys는 그런 칸 키를 띄어 이은 값
export const boardCells = (
  heights: number[][],
  beforeHeights: number[][],
  railDirs: Map<string, string>,
  vines: Map<string, VineLook>,
  fillingKeys = '', // 상자가 메우는 중인 구덩이 칸 키를 띄어 이은 값
  bareKeys = '',
) =>
  heights
    .flatMap((row, y) =>
      row.map((_, x) => {
        const key = `${x}-${y}`
        const rail = railDirs.get(key) ?? ''
        const now = fillingKeys.split(' ').includes(key) ? beforeHeights[y][x] : heights[y][x]
        const pit = rail !== '' || (vines.has(key) && now < 0)
        const raw = pit ? 0 : Math.max(now, beforeHeights[y][x])
        const bare = raw < 0 && bareKeys.split(' ').includes(key)
        const h = bare ? 0 : raw
        return { ...toScreen({ x, y }, h), h, rail, pit, bare, p: { x, y }, key }
      }),
    )
    .filter((cell) => cell.h >= 0)
    .sort((a, b) => a.p.x + a.p.y - (b.p.x + b.p.y))

// 굴러 나가는 큐브와 밀리는 상자가 옆 칸 앞으로 튀어나오지 않게 같은 깊이 맨 앞에 둔 칸, last면 맨 뒤
export const cubeFirst = <T extends { p: Point }>(cells: T[], cube: Point, last = false) => {
  const index = cells.findIndex(({ p }) => p.x === cube.x && p.y === cube.y)
  if (index < 0) return cells
  const depth = cube.x + cube.y
  const moved = [...cells]
  const [cell] = moved.splice(index, 1)
  const peers = moved.flatMap(({ p }, i) => (p.x + p.y === depth ? [i] : []))
  const at = peers.length === 0 ? index : last ? peers[peers.length - 1] + 1 : peers[0]
  if (at === index) return cells
  moved.splice(at, 0, cell)
  return moved
}

type OrderScene = Pick<
  ReturnType<typeof sceneFrame>,
  'box' | 'kegFrames' | 'iceStone' | 'skullFrames' | 'hook' | 'hooks' | 'tramFrames' | 'cube'
>

// 칸을 그리는 차례, 움직이는 것이 있는 칸은 같은 깊이 칸 중 맨 앞
export const drawOrderOf = <T extends { p: Point }>(
  cells: T[],
  scene: OrderScene,
  heights: number[][],
) =>
  railsUnder(
    cubeFirst(
      underWall(scene.tramFrames, heights).reduce(
        (ordered, p) => cubeFirst(ordered, p),
        [
          // 옆 칸 모서리를 넘는 갈고리 끝이 큐브가 오가도 같은 차례
          ...scene.hooks,
          scene.box?.cell,
          ...scene.kegFrames.map((keg) => keg.cell),
          ...scene.iceStone.stones.map((stone) => stone.cell),
          // 같은 깊이 맨 앞으로 옮기는 차례라 화면 앞쪽 해골 칸부터, 뒤쪽 해골 칸이 먼저 그려지는 순서
          ...scene.skullFrames.map((skull) => skull.cell).reverse(),
          ...(scene.hook?.cells ?? []),
        ].reduce((ordered, p) => (p ? cubeFirst(ordered, p) : ordered), cells),
      ),
      scene.cube.cell,
      scene.cube.last,
    ),
    scene.tramFrames,
  )
