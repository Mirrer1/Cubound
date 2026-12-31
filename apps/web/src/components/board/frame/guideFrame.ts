import {
  BAR,
  BAR_HEIGHT,
  BRAZIER,
  BRIDGE,
  CUBE,
  EYE,
  HOOK,
  KEG_SHAPE,
  LADDER_TIP,
  PIT_FLOOR,
  PLATE,
  POST,
  SKULL_SIZE,
  STONE,
  TAP,
  WATER,
  bridgeAxis,
  channelCells,
  hookBounds,
  pileLumps,
  pileReach,
  stoneSteps,
  surfaceRise,
  waterLook,
} from '../view'
import { isBrazier } from './brazierFrame'
import { filledCells } from './fillFrame'
import { fireKindAt } from './fireFrame'
import { MUSHROOM_STAND, mushroomPose } from './mushroomFrame'
import { has, same } from './pathFrame'
import { TILE, toScreen } from '@/game/iso'
import {
  barCells,
  createState,
  isBridge,
  isDark,
  isDoorOpen,
  isLiftRaised,
  rawHeight,
  readMushrooms,
  sights,
  warpExit,
  waterLevel,
} from '@/game/rules'
import { trams } from '@/game/rules/tramRule'
import type { Bar, Entity, GameState, Guide, Point, Stage } from '@/game/types'

const GUIDE_MARGIN = 12

// 가이드가 비출 수 있는 것, 엔티티와 칸 무늬
type Kind = 'cube' | Entity['type'] | 'crack' | 'swamp' | 'mushroom' | 'spark' | 'charcoal'

type Spot = Point & { fuse?: boolean; boss?: boolean }

const cellsWhere = <T>(rows: Iterable<T>[], keep: (value: T, p: Point) => boolean): Point[] =>
  rows.flatMap((row, y) =>
    [...row].flatMap((value, x) => (keep(value, { x, y }) ? [{ x, y }] : [])),
  )

const heldAt = (game: GameState, kind: Kind) => (game.carrying === kind ? [game.player] : [])

// 종류마다 지금 남아 있는 자리, 늘 제자리인 요소는 null
const SPOTS: Record<Kind, ((game: GameState) => Spot[]) | null> = {
  cube: (game) => [game.player],
  box: (game) => game.boxes,
  keg: (game) => game.kegs,
  skull: (game) => game.skulls,
  iceStone: (game) => game.stones,
  bar: (game) => game.bars.flatMap(barCells),
  tram: (game) => trams(game.stage).map(({ cells }, i) => cells[game.trams[i].at]),
  ladder: (game) => [...game.ladders, ...game.leaningLadders, ...heldAt(game, 'ladder')],
  // 다 솟은 씨앗은 높아진 땅
  seed: (game) => [
    ...game.seeds,
    ...game.planted,
    ...cellsWhere(game.stage.heights, (h, { x, y }) => h >= 0 && game.heights[y][x] > h),
    ...heldAt(game, 'seed'),
  ],
  crack: (game) => game.cracks.filter(({ left }) => left >= 0),
  swamp: (game) => game.swamps,
  mushroom: (game) => game.mushrooms,
  spark: (game) => game.sparks,
  charcoal: ({ stage, ashes }) =>
    cellsWhere(stage.fire ?? [], (c, p) => c === '#' && !has(ashes, p)),
  switch: null,
  door: null,
  lift: null,
  warp: null,
  vine: null,
  post: null,
  whirlpool: null,
  sluice: null,
  hook: null,
  eye: null,
}

const filledOf = ({ stage, heights, vines }: GameState) =>
  filledCells(heights, stage.heights, stage.entities, vines)

// 다 사라진 종류가 남긴 자리, 메운 바닥과 탄 자국과 터진 자국
const TRACES: Partial<Record<Kind, (game: GameState) => Point[]>> = {
  box: (game) => [...filledOf(game), ...game.charred],
  iceStone: filledOf,
  keg: (game) => game.scorched,
}

// 목록 차례가 안 바뀌는 종류, 나머지는 옮긴 것이 목록 끝
const KEEPS_ORDER = new Set<Kind>(['keg', 'skull', 'iceStone', 'bar', 'tram'])

// 처음 판에서 그 칸에 있던 것, 제자리 요소와 빈 칸은 null
const kindAt = (stage: Stage, p: Point) => {
  const start = createState(stage)
  return (Object.keys(SPOTS) as Kind[]).find((kind) => has(SPOTS[kind]?.(start) ?? [], p)) ?? null
}

// 블록 윗면 중심에서 맨 위 꼭짓점까지 높이
const halfTop = (width: number) => width / 4

// 땅 바닥에서 칸 윗면이나 수면까지 높이 px, 바닥이 없는 칸은 null
const surfaceOf = (game: GameState, p: Point) => {
  const h = game.heights[p.y]?.[p.x]
  if (h === undefined || h < 0) return null
  const { depth } = waterLook(game.stage, p, (q) => waterLevel(game, q))
  if (depth > 0) return h * TILE.layer + surfaceRise(depth)
  const lift = game.stage.entities.find((e) => e.type === 'lift' && same(e, p))
  const raised = lift?.type === 'lift' && isLiftRaised(game, lift.id) ? 1 : 0
  return (h + raised) * TILE.layer
}

// 윗면 중심 위로 그려지는 높이 px, 칸 윗면과 그 위에 선 것 중 가장 높은 곳
const reachOf = (game: GameState, p: Point, floating: boolean) => {
  const reaches = [halfTop(TILE.width)]
  const cube = halfTop(TILE.width * CUBE)
  const boxTop = floating ? WATER.lip : TILE.layer
  const boxed = has(game.boxes, p)
  const mushroom = has(readMushrooms(game.stage), p)
  const player = same(game.player, p)
  const entity = game.stage.entities.find((e) => same(e, p))
  const bowl = isBrazier(game.stage, p) ? BRAZIER.height : 0

  if (bowl) reaches.push(bowl + halfTop(TILE.width * BRAZIER.bowl))
  if (boxed) reaches.push(bowl + boxTop + cube)
  if (fireKindAt(game.stage, p) === 'wall' && !has(game.ashes, p)) reaches.push(pileReach())
  if (mushroom) {
    const pose = mushroomPose(player ? 2 : 0, has(game.mushrooms, p) ? 0 : 1)
    reaches.push(pose.stem + pose.thick + halfTop(TILE.width * pose.cap))
  }
  if (has(game.kegs, p)) {
    const body = KEG_SHAPE.bodyHeight + halfTop(TILE.width * KEG_SHAPE.body)
    const lid = KEG_SHAPE.bodyHeight + KEG_SHAPE.lidHeight + halfTop(TILE.width * KEG_SHAPE.lid)
    reaches.push(Math.max(body, lid))
  }
  if (game.bars.some((bar) => has(barCells(bar), p))) {
    reaches.push(BAR_HEIGHT + halfTop(TILE.width * BAR.base.width))
  }
  if (has(game.skulls, p)) reaches.push(SKULL_SIZE.height + halfTop(TILE.width * SKULL_SIZE.crown))
  if (has(game.stones, p)) {
    const peak = stoneSteps(0, 0, floating ? STONE.floatCut : 0, 1)[2]
    reaches.push(-peak.y + halfTop(peak.width))
  }
  if (player) {
    reaches.push(bowl + (boxed ? boxTop : mushroom ? MUSHROOM_STAND : 0) + TILE.layer + cube)
  }
  if (entity?.type === 'sluice')
    reaches.push(TAP.height + TAP.wheelDepth + halfTop(TILE.width * TAP.wheel))
  if (entity?.type === 'door' && !isDoorOpen(game, entity.id)) {
    reaches.push(TILE.layer + PLATE.rise + halfTop(TILE.width * PLATE.scale))
  }
  if (entity?.type === 'hook') reaches.push(HOOK.post.top + hookBounds(0, 0).height[1])
  // 뒤쪽 벽에 기댄 사다리 끝은 칸 중심보다 위, 앞쪽 벽이면 아래
  for (const ladder of game.leaningLadders.filter((l) => same(l, p))) {
    const back = ladder.direction === 'up' || ladder.direction === 'left'
    reaches.push(TILE.layer + LADDER_TIP + (back ? 1 : -1) * halfTop(TILE.height))
  }
  return Math.max(...reaches)
}

// 윗면 아래로 드러난 옆면 px, 앞 두 칸과 대각선 앞 칸이 가리는 곳은 제외, pit은 앞이 빈 쪽 옆면
const dropOf = (game: GameState, p: Point, surface: number, depth: number, pit = Infinity) => {
  const below = (q: Point) => {
    const other = surfaceOf(game, q)
    return other === null ? pit : surface - other
  }
  const corner = below({ x: p.x + 1, y: p.y + 1 })
  // 옆면 아래 모서리와 대각선 앞 칸 윗면 모서리가 만나는 곳까지
  const face = (side: Point) => {
    const edge = Math.max(0, Math.min(depth, below(side)))
    return corner >= edge ? edge : Math.min((corner + edge) / 2, TILE.height / 2 + corner)
  }
  return Math.max(0, face({ x: p.x, y: p.y + 1 }), face({ x: p.x + 1, y: p.y }))
}

const isEye = ({ stage }: GameState, p: Point) =>
  stage.entities.some((e) => e.type === 'eye' && same(e, p))

// 칸 대신 그 둘레만 감쌀 작은 물건, 밑면과 윗면 폭은 칸 단위, 높이 px, 여백 배수
// 씨앗은 밑동 폭 0.24, 머리 폭 0.13, 높이 11px, 바닥 사다리는 가로 폭 0.68, 뜬 높이 2px, 불씨는 화덕 폭 0.6
const smallShape = (game: GameState, p: Point, kind: Kind | null) => {
  if (same(game.player, p)) return null
  // 땅 위 상자만 상자 둘레, 뜬 상자와 화로 위 상자는 칸 기준
  if (kind === 'box' && has(game.boxes, p)) {
    const floating = waterLook(game.stage, p, (q) => waterLevel(game, q)).depth > 0
    if (floating || isBrazier(game.stage, p)) return null
    return { foot: CUBE, head: CUBE, height: TILE.layer, margin: 1 }
  }
  if (kind === 'keg' && has(game.kegs, p)) {
    const height = KEG_SHAPE.bodyHeight + KEG_SHAPE.lidHeight
    return { foot: KEG_SHAPE.body, head: KEG_SHAPE.lid, height, margin: 2 }
  }
  if (kind === 'skull' && has(game.skulls, p))
    return { foot: SKULL_SIZE.head, head: SKULL_SIZE.crown, height: SKULL_SIZE.height, margin: 1 }
  // 비추는 것 위에 다른 것이 올라온 칸은 칸 전체
  if (has([...game.boxes, ...game.kegs, ...game.skulls], p)) return null
  if (game.stage.entities.some((e) => e.type === 'post' && same(e, p)))
    return { foot: POST.width, head: POST.width, height: POST.height, margin: 2 }
  if (isEye(game, p)) {
    const height = EYE.low + EYE.height + EYE.bob
    return { foot: EYE.plate * 2, head: EYE.half * 2, height, margin: 1 }
  }
  if (has(game.seeds, p)) return { foot: 0.24, head: 0.13, height: 11, margin: 2 }
  if (has(readMushrooms(game.stage), p)) {
    const pose = mushroomPose(0, has(game.mushrooms, p) ? 0 : 1)
    return { foot: pose.cap, head: pose.cap, height: pose.stem + pose.thick, margin: 2 }
  }
  if (has(game.ladders, p)) return { foot: 0.68, head: 0.68, height: 2, margin: 1 }
  const fire = fireKindAt(game.stage, p)
  if (fire === 'wall' && !has(game.ashes, p))
    return { foot: pileLumps(false)[0].scale, head: 0, height: pileReach(), margin: 1 }
  if (fire === 'spark') return { foot: 0.6, head: 0.6, height: 0, margin: 1 }
  return null
}

// 가이드가 비추는 칸의 사각형, 윗면이나 수면과 그 위에 선 것, 드러난 옆면에 같은 여백
const cellRect = (game: GameState, p: Point, kind: Kind | null) => {
  // 바닥 없는 칸은 다리와 발판에 선 것이면 그 윗면, 아니면 덩굴 길이나 발판 길의 팬 구덩이
  const ground = surfaceOf(game, p)
  const over = rawHeight(game, p) ?? -1
  const surface = ground ?? (kind !== 'tram' && over >= 0 ? over * TILE.layer : null)
  const floating = waterLook(game.stage, p, (q) => waterLevel(game, q)).depth > 0
  const center = toScreen(p, 0)
  const y = center.y - (surface ?? 0)
  const reach = reachOf(game, p, floating)
  const x = center.x - TILE.width / 2 - GUIDE_MARGIN
  const width = TILE.width + GUIDE_MARGIN * 2

  const small = smallShape(game, p, kind)
  if (small) {
    const foot = TILE.width * small.foot
    const head = TILE.width * small.head
    const margin = GUIDE_MARGIN * small.margin
    const top = y - small.height - halfTop(head) - margin
    const bottom = y + halfTop(foot) + margin
    return {
      x: center.x - foot / 2 - margin,
      y: top,
      width: foot + margin * 2,
      height: bottom - top,
    }
  }

  // 얼음 돌은 돌을 가운데에 두고 윗면까지만, 옆면 제외
  if (has(game.stones, p)) {
    const foot = STONE.steps[0].width
    const mid = y + (halfTop(TILE.width * foot) - reach) / 2
    const half = Math.max(mid - (y - reach), y + TILE.height / 2 - mid) + GUIDE_MARGIN
    return { x, y: mid - half, width, height: half * 2 }
  }

  const top = y - reach - GUIDE_MARGIN
  const bridge = fireKindAt(game.stage, p) === 'bridge'
  const drop =
    surface === null
      ? dropOf(game, p, 0, PIT_FLOOR)
      : ground === null || kind === 'cube'
        ? 0
        : bridge
          ? dropOf(game, p, surface, TILE.lip)
          : dropOf(game, p, surface, surface + TILE.lip, 0)
  const bottom = y + TILE.height / 2 + drop + GUIDE_MARGIN

  return { x, y: top, width, height: bottom - top }
}

// 승강 발판은 맞닿은 스위치까지 감싼 사각형
const liftRect = (game: GameState, p: Point) => {
  const lift = game.stage.entities.find((e) => e.type === 'lift' && same(e, p))
  const lever = game.stage.entities.find(
    (e) =>
      e.type === 'switch' &&
      lift?.type === 'lift' &&
      e.target === lift.id &&
      Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1,
  )
  if (!lever) return null
  const rects = [cellRect(game, p, null), cellRect(game, lever, null)]
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x, y, width: right - x, height: bottom - y }
}

// 큐브를 비추는 가이드(이동, 어둠의 불빛), 칸이 아니라 큐브가 주인공
const CUBE_GUIDES = new Set(['move', 'nightLight'])

// 큐브만 가운데에 두고 감싼 사각형, 칸 전체(마름모 폭과 드러난 옆면)로 감싸면 옆으로 길고 밑이 넓어 보였음
// cube는 그려진 큐브 밑면 가운데
const cubeRect = (cube: Point) => {
  const width = TILE.width * CUBE
  const top = cube.y - TILE.layer - halfTop(width) - GUIDE_MARGIN
  const bottom = cube.y + halfTop(width) + GUIDE_MARGIN
  return {
    x: cube.x - width / 2 - GUIDE_MARGIN,
    y: top,
    width: width + GUIDE_MARGIN * 2,
    height: bottom - top,
  }
}

// 처음 그 칸에 있던 것의 지금 자리, 판 중간에 다시 연 가이드가 비추는 칸
// 어느 것인지 못 가리면 옮겨진 것부터 처음 칸에서 가까운 순서, 다 사라졌으면 남긴 자리, 그것도 없으면 처음 칸
export const followGuide = (game: GameState, guide: Guide): Point | undefined => {
  if (typeof guide.target !== 'object') return undefined
  const p = guide.target
  const kind = kindAt(game.stage, p)
  const spotsOf = kind && SPOTS[kind]
  if (!spotsOf) return p
  const was = spotsOf(createState(game.stage))
  const now = spotsOf(game)
  const i = was.findIndex((q) => same(q, p))
  const away = (q: Point) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y)
  const nearest = (list: Point[]): Point | undefined =>
    [...list].sort((a, b) => away(a) - away(b))[0]
  const alike = now.filter((q) => q.fuse === was[i].fuse && q.boss === was[i].boss)
  const moved = alike.filter((q) => same(q, p) || !has(was, q))
  const spot =
    KEEPS_ORDER.has(kind) && was.length === now.length
      ? now[i]
      : (nearest(moved) ?? nearest(alike) ?? nearest(TRACES[kind]?.(game) ?? []))
  return spot ? { x: spot.x, y: spot.y } : p
}

const shadowLevel = (game: GameState, p: Point) => {
  const c = game.stage.shadow?.[p.y]?.[p.x]
  return c === undefined || c === '.' || (game.heights[p.y]?.[p.x] ?? 0) >= 0 ? null : Number(c)
}

// 어두운 판에서 안 보이는 가이드 대상 칸, 스스로 보이는 큐브, 해골, 그림자 다리와 덜 어둡게 남는 눈은 null
export const hiddenGuide = (game: GameState, guide: Guide | undefined): Point | null => {
  const p = guide && isDark(game) ? followGuide(game, guide) : undefined
  if (!p || has([game.player, ...game.skulls], p) || isEye(game, p)) return null
  return shadowLevel(game, p) === null ? p : null
}

// 눈과 바로 앞 칸 윗면을 함께 감싼 사각형, 어두운 판은 감긴 눈만
const eyeRect = (game: GameState, p: Point) => {
  const eye = cellRect(game, p, null)
  const front = isDark(game) ? undefined : sights(game).find((e) => same(e, p))?.cells[0]
  const tops = front ? [toScreen(front, game.heights[front.y][front.x])] : []
  const [half, tall] = [TILE.width / 2 + GUIDE_MARGIN, TILE.height / 2 + GUIDE_MARGIN]
  const x = Math.min(eye.x, ...tops.map((c) => c.x - half))
  const y = Math.min(eye.y, ...tops.map((c) => c.y - tall))
  const right = Math.max(eye.x + eye.width, ...tops.map((c) => c.x + half))
  const bottom = Math.max(eye.y + eye.height, ...tops.map((c) => c.y + tall))
  return { x, y, width: right - x, height: bottom - y }
}

// p와 이어진 그림자 다리 칸 전부
const bridgeCells = (game: GameState, p: Point) => {
  const axis = bridgeAxis(game.stage.shadow!, game.heights, p)
  const d = axis === 'x' ? { x: 1, y: 0 } : { x: 0, y: 1 }
  const run = (sign: number) => {
    const cells: Point[] = []
    for (let q = { x: p.x + d.x * sign, y: p.y + d.y * sign }; shadowLevel(game, q) !== null;) {
      cells.push(q)
      q = { x: q.x + d.x * sign, y: q.y + d.y * sign }
    }
    return cells
  }
  return [...run(-1), p, ...run(1)]
}

// 어두운 판의 가이드가 비추어 더 밝게 보이는 그림자 다리 칸
export const seenBridge = (game: GameState, guide: Guide | undefined): Point[] => {
  const p = guide?.target
  if (typeof p !== 'object' || !isDark(game) || shadowLevel(game, p) === null) return []
  return bridgeCells(game, p)
}

// 그림자 다리 칸은 이어진 다리 칸 전부, 다리 윗면 높이에서 두께까지
const shadowRect = (game: GameState, p: Point, level: number) => {
  const cells = bridgeCells(game, p)
  const centers = cells.map((c) => toScreen(c, level))
  const xs = centers.map((c) => c.x)
  const ys = centers.map((c) => c.y)
  const x = Math.min(...xs) - TILE.width / 2 - GUIDE_MARGIN
  const y = Math.min(...cells.map((c, i) => ys[i] - reachOf(game, c, false))) - GUIDE_MARGIN
  const right = Math.max(...xs) + TILE.width / 2 + GUIDE_MARGIN
  const bottom = Math.max(...ys) + TILE.height / 2 + BRIDGE.thick + GUIDE_MARGIN
  return { x, y, width: right - x, height: bottom - y }
}

// 막대가 차지한 칸 전부를 감싸고 좌우는 받침 네 모서리까지인 사각형, 다리는 두께만큼 칸 윗면 아래
const barRect = (game: GameState, bar: Bar) => {
  const cells = barCells(bar)
  const bridge = isBridge(game, bar)
  const level = bar.level * TILE.layer
  const ends = [cells[0], cells[cells.length - 1]]
  const d = { x: Math.sign(ends[1].x - ends[0].x), y: Math.sign(ends[1].y - ends[0].y) }
  const half = BAR.base.width / 2
  const reach = bridge ? 0.5 : BAR.reach
  const corners = [-1, 1].flatMap((end) =>
    [-1, 1].map((side) => {
      const c = ends[end < 0 ? 0 : 1]
      return toScreen(
        {
          x: c.x + d.x * reach * end + d.y * half * side,
          y: c.y + d.y * reach * end + d.x * half * side,
        },
        0,
      ).x
    }),
  )
  const tops = cells.map((c) => toScreen(c, 0).y - level - reachOf(game, c, false))
  const bottoms = cells.map((c) => toScreen(c, 0).y - (surfaceOf(game, c) ?? level))
  const x = Math.min(...corners) - GUIDE_MARGIN
  const y = Math.min(...tops) - GUIDE_MARGIN
  const right = Math.max(...corners) + GUIDE_MARGIN
  const bottom = Math.max(...bottoms) + TILE.height / 2 + (bridge ? BAR_HEIGHT : 0) + GUIDE_MARGIN
  return { x, y, width: right - x, height: bottom - y }
}

// 비추는 것의 사각형, 움직이는 것은 그것만, 제자리 칸은 다리와 막대와 발판 전체
export const guideRect = (game: GameState, p: Point, kind = kindAt(game.stage, p)) => {
  if (kind !== null && kind !== 'bar') return cellRect(game, p, kind)
  const level = shadowLevel(game, p)
  if (level !== null) return shadowRect(game, p, level)
  if (isEye(game, p)) return eyeRect(game, p)
  const bar = game.bars.find((b) => has(barCells(b), p))
  return bar ? barRect(game, bar) : (liftRect(game, p) ?? cellRect(game, p, kind))
}

// 짝 칸은 나올 칸, 문은 그 문을 여는 스위치, 가이드가 함께 비추는 칸
export const pairRect = (game: GameState, p: Point) => {
  const { entities } = game.stage
  const door = entities.find((e) => e.type === 'door' && same(e, p))
  const lever = entities.find(
    (e) => e.type === 'switch' && door?.type === 'door' && e.target === door.id,
  )
  const pair = warpExit(game.stage, p) ?? lever ?? null
  return pair ? guideRect(game, { x: pair.x, y: pair.y }) : null
}

// 타는 짐 가이드가 비추는 상자와 맞닿은 화로, 두 칸 모두 윗면까지만, 화로에서 떨어지면 상자만
export const burnRect = (game: GameState, p: Point) => {
  const near = [
    { x: p.x + 1, y: p.y },
    { x: p.x - 1, y: p.y },
    { x: p.x, y: p.y + 1 },
    { x: p.x, y: p.y - 1 },
  ].filter((q) => isBrazier(game.stage, q))
  if (near.length === 0) return guideRect(game, p, 'box')
  const rects = [p, ...near].map((q) => {
    const rect = guideRect(game, q, q === p ? 'box' : null)
    const bottom = toScreen(q, 0).y - (surfaceOf(game, q) ?? 0) + TILE.height / 2 + GUIDE_MARGIN
    return { ...rect, height: bottom - rect.y }
  })
  const left = Math.min(...rects.map((r) => r.x))
  const top = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// 가이드 단계가 비추는 사각형 전부, 화면 요소 단계는 없음
// cube는 그려진 큐브 밑면 가운데
export const stepRects = (game: GameState, guide: Guide, p: Point, cube: Point) => {
  if (typeof guide.target !== 'object') return []
  if (CUBE_GUIDES.has(guide.id)) return [cubeRect(cube)]
  if (game.stage.rules?.burnBox) return [burnRect(game, p)]
  const kind = kindAt(game.stage, guide.target)
  const pair = kind === null ? pairRect(game, p) : null
  return [guideRect(game, p, kind), ...(pair ? [pair] : [])]
}

// 갑문 가이드가 비추는 칸, 장치와 물길과 물길이 닿는 두 웅덩이 칸, 물길이 없으면 두 웅덩이 전체
const lockCells = (stage: Stage): Point[] => {
  const path = [...channelCells(stage)].map(([key, axis]) => {
    const [x, y] = key.split('-').map(Number)
    return { x, y, axis }
  })
  const water = stage.water ?? 0
  if (path.length === 0)
    return stage.heights.flatMap((row, y) =>
      row.flatMap((h, x) => (h >= 0 && h <= water ? [{ x, y }] : [])),
    )
  const dx = path[0].axis === 'x' ? 1 : 0
  const first = path[0]
  const last = path[path.length - 1]
  return [
    { x: first.x - dx, y: first.y - (1 - dx) },
    ...path,
    { x: last.x + dx, y: last.y + (1 - dx) },
  ]
}

export const lockRect = (game: GameState) => {
  const rects = lockCells(game.stage).map((p) => guideRect(game, p))
  const left = Math.min(...rects.map((r) => r.x))
  const top = Math.min(...rects.map((r) => r.y))
  const right = Math.max(...rects.map((r) => r.x + r.width))
  const bottom = Math.max(...rects.map((r) => r.y + r.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// 갑문 가이드에서 카메라가 맞추는 칸, 두 웅덩이 사이의 장치
export const lockFocus = (stage: Stage): Point | null => {
  const sluice = stage.rules?.lock ? stage.entities.find((e) => e.type === 'sluice') : undefined
  return sluice ? { x: sluice.x, y: sluice.y } : null
}

// 가이드 카메라가 비추는 단계, 화면 요소 단계는 앞의 칸 단계 자리 유지
export const cameraGuideStep = (guides: Guide[], step: number) => {
  for (let i = step; i >= 0; i--) {
    if (typeof guides[i].target === 'object' || guides[i].target === 'lock') return i
  }
  return step
}

// 큐브 곁이라 카메라를 옮기지 않는 가이드 칸, 이 거리는 스프링 없이 건너뛰어 화면이 흔들리는 탓
export const guideNearCube = (game: GameState, cell: Point, cube: Point & { level: number }) => {
  const at = toScreen(cell, game.heights[cell.y]?.[cell.x] ?? 0)
  const from = toScreen(cube, cube.level)
  return Math.hypot(at.x - from.x, at.y - from.y) <= TILE.width * 1.5
}
