import { VEIL_STEPS, glowOf, leaningOf, veilMiddle } from '../view'
import { type boardCells } from './cellFrame'
import { type cellLook, sameBundle, sameCellLook } from './cellLookFrame'
import {
  type MovingCover,
  type NightCell,
  bridgeLight,
  cubeCover,
  draggedCover,
  mixVeil,
  movingBoxCover,
  movingKegCover,
  movingSkullCover,
  nightCellOf,
  sinkingBoxCovers,
  stillBoxCover,
  tramCover,
} from './coverFrame'
import { lerp, smooth } from './curveFrame'
import { type FillView, heightNow } from './fillFrame'
import { seenBridge } from './guideFrame'
import {
  type NightBeat,
  type NightHold,
  type NightScene,
  bridgeShown,
  nightScene,
} from './nightFrame'
import { same } from './pathFrame'
import { type sceneFrame } from './sceneFrame'
import { type BridgeLook, sinkingNow } from './shadowFrame'
import { skullGround } from './skullFrame'
import { TILE } from '@/game/iso'
import { isDark, rawHeight, standHeight, step } from '@/game/rules'
import type { Entity, GameEvent, GameState, Guide, Point } from '@/game/types'

type Cell = ReturnType<typeof boardCells>[number]
type Scene = ReturnType<typeof sceneFrame>
type LookOf = ReturnType<typeof cellLook>
type Look = ReturnType<LookOf>

interface SlotView {
  game: GameState
  prevGame: GameState | null
  events: GameEvent[]
  guideNight: GameState | null // 가이드가 지금 박자 대신 보여 주는 장면
  guideFrom: GameState | null // 가이드가 열리거나 닫혀 어둠이 바뀌기 전 장면, 수 없이 이어 바꿈
  guide?: Guide
  hold?: NightHold // 멈춘 판에서 정한 어둠 그림 상태
  beat: NightBeat | null
  bridges: Map<string, BridgeLook>
  lookOf: LookOf
  t: number
  scene: Scene
  cells: Cell[]
}

export interface Tap {
  cell: Point
  device: Point
  look: Look['look']
}

// 이 칸 수면 뒤에 비치는 물에 잠긴 골, x와 y는 골 칸 윗면 중심
export interface BehindGoal {
  x: number
  y: number
  parity: boolean
  sunk: number
  depth: number
}

export interface SlotFrame {
  guideShift: boolean // 수 없이 가이드로 어둠이 바뀌는 중
  game: GameState
  beat: NightBeat | null
  bridges: Map<string, BridgeLook>
  scene: Scene
  night: ReturnType<typeof nightScene>
  lookOf: LookOf
  taps: Tap[]
  sunkGoal: BehindGoal | null
  boxCover: MovingCover | null
  kegCover: MovingCover | null // 밀려 가는 화약통을 따라가는 덮개
  playerCover: MovingCover | null
  sinkCovers: MovingCover[]
  tramCovers: MovingCover[] // 움직이는 발판, to는 발판을 그리는 칸
  skullCovers: MovingCover[] // 걸어가거나 밀려 가는 해골, to는 가는 칸
  dragCovers: MovingCover[] // 갈고리에 끌려오는 것, to는 앉는 칸
  covers: MovingCover[] // 바닥 막에서 모양을 잘라 내는 지나가는 것 모두
  climbFrom: Point | null // 이 수에 큐브가 사다리를 타고 떠나는 칸
  pushedTo: Point | null // 이 수에 상자가 밀려 오는 칸
  walkedTo: Point[] // 이 수에 해골이 걸어 오는 칸
  floor: FillView // 상자가 앉기 전의 메우는 칸을 구덩이로 두는 땅 높이
  seenBridge: Point[]
}

export interface Slot extends Look {
  cell: Cell
  taps: Tap[]
  sinkingBox: boolean
  bridge: BridgeLook | undefined
  shownBridge: number
  bridgeFloor: number | null // 가이드가 열리고 닫힐 때 칸 어둠과 같은 박자로 바뀌는 그림자 다리의 가장 옅은 진하기, 가이드가 아니면 null
  bridgeLit: number
  bridgeSeen: boolean // 어두운 판의 가이드가 비추는 다리
  bridgeBox: ReturnType<typeof stillBoxCover> | null
  bareSkull: { y: number; opacity: number | null; ground: number } | null // 다리 위에 멈춘 해골의 윗면 자리, 어둠 값, 그림자 진하기
  veil: NightCell | null
  behindGoal: BehindGoal | null
  content: boolean // 칸 위에 그 순간 장면 값으로 얹어 그리는 것
  shade: ShadeLook | null // 막 대신 타일 색 자체를 어둡게 칠하는 평범한 바닥 칸
  ladderOver: string // 큐브나 갈고리 위에 한 번 더 그리는 앞쪽에 기댄 사다리, "방향:투명도"를 |로 이은 값
  ladderDim: number | null // 그 사다리 어둠 값, 칸 그림의 기댄 사다리와 같음
}

// 원시값 묶음이라 빛 지도가 그대로인 프레임은 칸을 다시 그리지 않음
export interface ShadeLook {
  veil: string // 윗면 빛 지도, 쉼표로 이음
  sides: string // 옆면 빛 지도, 윗면과 같으면 빈 글자
  inner: string // 판 안쪽 칸을 보는 앞 옆면, 'L'은 왼쪽(아래 칸), 'R'은 오른쪽(오른 칸), 받침 띠도 빛대로
  shut: string // 같거나 높은 옆 칸에 가려지는 앞 옆면, 'L' 왼쪽, 'R' 오른쪽
  depth: number
  deco: boolean // 바닥 위 장식이 있는 칸, 장식 모양대로 어둠 막을 씌움
  ladder?: number // 기댄 사다리 어둠 값, 없으면 칸 가운데 값
  box?: number // 이 수에 밀려 와 멈춘 상자 어둠 값, 없으면 칸 가운데 값
  skull?: number // 이 수에 걸어 와 선 해골 어둠 값, 없으면 칸 가운데 값
  door?: number // 어둠이 이어지는 수의 문 어둠 값, 없으면 칸 가운데 값
  crumble?: number // 무너지는 조각이 떨어지기 시작하는 어둠 값, 큐브가 떠나기 전 빛
  fall: number // 옆면 빛 중 위에서 오는 몫 0~1
  rise: number // 칸 윗면에서 아래 빛까지 층 수
}

// 그 순간 판 전체에서 칸마다 쓰는 값
export const slotFrame = ({
  game,
  prevGame,
  events,
  guideNight,
  guideFrom,
  guide,
  hold,
  beat,
  bridges,
  lookOf,
  t,
  scene,
  cells,
}: SlotView): SlotFrame => {
  const night = nightScene({
    prev: guideFrom ?? guideNight ?? prevGame,
    game: guideNight ?? game,
    events: guideNight || guideFrom ? [] : events,
    t,
    cube: scene.cube,
    dropping: scene.dropping,
    hold,
  })
  // 물에 잠긴 골, 앞줄 칸이 자기 수면 위에 다시 비추는 자리
  const goalCell = cells.find((cell) => same(cell.p, game.stage.goal))
  const goalLook = goalCell ? lookOf(goalCell).look : null
  const sunkGoal =
    goalLook && goalLook.sluice.sunk > 0
      ? {
          x: goalLook.x,
          y: goalLook.y,
          parity: goalLook.parity,
          sunk: goalLook.sluice.sunk,
          depth: goalLook.water.depth,
        }
      : null
  // 장치 위로 올라온 물건 앞에 다시 그리는 꼭지
  const taps = scene.taps.flatMap((tap) => {
    const device = cells.find((cell) => same(cell.p, tap.device))
    return device ? [{ ...tap, look: lookOf(device).look }] : []
  })
  const movingFrame = scene.box && scene.boxFrames.find((frame) => same(frame.to, scene.box!.to))
  const boxCover =
    night && movingFrame ? movingBoxCover(night, movingFrame, scene.box!, events) : null
  const pushedKeg = scene.kegFrames.find((frame) => !frame.dragged)
  const kegCover = night && pushedKeg ? movingKegCover(night, pushedKeg) : null
  const playerCover = night ? cubeCover(night, scene) : null
  const sinkCovers = night && night.sink < 1 ? sinkingBoxCovers(night, game) : []
  const tramCovers = night ? scene.tramFrames.map((frame) => tramCover(night, frame)) : []
  const skullCovers = night
    ? scene.skullFrames
        .filter((frame) => !frame.dragged)
        .map((frame) => movingSkullCover(night, frame, scene.hook !== null))
    : []
  const dragCovers = night
    ? [...scene.boxFrames, ...scene.kegFrames, ...scene.skullFrames].flatMap((frame) =>
        frame.dragged ? [draggedCover(night, frame.to, frame.dragged)] : [],
      )
    : []
  const climb = events.find((e) => e.type === 'climbed' && e.via === 'ladder')
  const push = events.find((e) => e.type === 'pushed')
  return {
    climbFrom: climb?.type === 'climbed' ? climb.from : null,
    pushedTo: push?.type === 'pushed' ? push.to : null,
    walkedTo: events.flatMap((e) => (e.type === 'skullWalked' ? [e.to] : [])),
    floor: {
      heights: game.heights,
      before: scene.before,
      fillingKeys: [scene.landing, scene.hook?.filling].join(' '),
    },
    seenBridge: seenBridge(guideNight ?? game, guide),
    guideShift: guideFrom !== null,
    game,
    beat,
    bridges,
    scene,
    night,
    lookOf,
    taps,
    sunkGoal,
    boxCover,
    kegCover,
    playerCover,
    sinkCovers,
    tramCovers,
    skullCovers,
    dragCovers,
    covers: [
      boxCover,
      kegCover,
      playerCover,
      ...sinkCovers,
      ...tramCovers,
      ...skullCovers,
      ...dragCovers,
    ].flatMap((c) => (c ? [c] : [])),
  }
}

const frontOfGoal = (goal: Point, p: Point) =>
  p.x - goal.x >= 0 &&
  p.y - goal.y >= 0 &&
  p.x - goal.x + p.y - goal.y > 0 &&
  p.x - goal.x <= 1 &&
  p.y - goal.y <= 1

// 타일 블록 하나로 그리고 바닥 장식이 없는 칸, 그 밖 칸은 막으로
// 무너지는 칸, 엘리베이터 발판, 짝 칸도 칠함, 막은 칸 윗면보다 솟은 조각과 판 테두리를 못 덮어 밝게 샘
// 발판 길 구덩이 칸도 칠함(상자처럼 한 색), 막은 전환 중 칸 둘레로 잘려 구덩이 테두리가 하얗게 샘
const plainFloor = (cell: Cell, look: Look['look']) =>
  (!cell.pit || cell.rail !== '') &&
  (!look.goal || look.sluice.sunk === 0) &&
  look.seed.land === 0 &&
  look.seed.leaves === 0 &&
  look.water.depth === 0 &&
  !look.swamp.on &&
  !look.ice.on &&
  look.ice.frost === 0 &&
  look.iceStone.cover === 0 &&
  !look.mushroom.on &&
  look.tether.post === 0 &&
  look.vine.kind === null &&
  look.whirl.eye === 0 &&
  look.whirl.ghost === 0 &&
  look.whirl.lane === null &&
  look.sluice.channel === null &&
  look.tide.wet === 0 &&
  look.tide.band === 0

// 불씨와 꼬리 불, 화로 그릇, 타는 동안의 숯 벽 불빛, 재 자국은 칠 조각으로 따로
const decorated = ({ fire, trail, brazier }: Look['look']) =>
  (fire.kind === 'wall' ? glowOf(fire.heat) * (1 - fire.crumble) > 0 : fire.kind !== null) ||
  trail.flame > 0 ||
  brazier.on

// 높은 데서 메운 칸과 숯 다리, 밑으로 옆 칸 벽이 보이는 판 하나 두께
const isSlab = ({ heights, stage }: GameState, x: number, y: number) =>
  heights[y][x] > 0 &&
  (stage.heights[y][x] < 0 ||
    (stage.cracks?.[y]?.[x] ?? '.') !== '.' ||
    stage.fire?.[y]?.[x] === '=')

// h층 이상 꽉 찬 땅과 맞닿은 앞 옆면, 작게 내려앉아 그리는 무너지는 칸과 판은 틈이 보여 제외
const shutFaces = ({ game, floor }: SlotFrame, p: Point, h: number) => {
  const covers = (x: number, y: number) =>
    (heightNow(floor, x, y) ?? -1) >= h &&
    !game.cracks.some((c) => c.x === x && c.y === y) &&
    !isSlab(game, x, y)
  return (covers(p.x, p.y + 1) ? 'L' : '') + (covers(p.x + 1, p.y) ? 'R' : '')
}

const shadeOf = (veil: NightCell, look: Look['look'], inner: string, shut: string): ShadeLook => ({
  veil: veil.veil,
  sides: veil.sides,
  inner,
  shut,
  depth: veil.depth,
  fall: veil.fall,
  rise: veil.rise,
  deco: decorated(look),
})

// 옮겨 다니는 요소, 처음 놓인 칸도 보통 바닥
const LOOSE = new Set<Entity['type']>(['box', 'ladder', 'seed', 'iceStone', 'keg', 'bar', 'skull'])

// 빛 층을 그리는 이어진 바닥, 같은 높이의 땅이고 금 간 칸, 장치, 숯 더미, 화로가 없는 칸
const bandedFloor = (game: GameState, q: Point, h: number) => {
  if ((game.heights[q.y]?.[q.x] ?? -1) !== h) return false
  if ((game.stage.cracks?.[q.y]?.[q.x] ?? '.') !== '.') return false
  if (game.stage.entities.some((e) => !LOOSE.has(e.type) && same(e, q))) return false
  const fire = game.stage.fire?.[q.y]?.[q.x] ?? '.'
  return fire !== '#' && fire !== '=' && fire !== '@'
}

const around = (p: Point) => [
  { x: p.x + 1, y: p.y },
  { x: p.x - 1, y: p.y },
  { x: p.x, y: p.y + 1 },
  { x: p.x, y: p.y - 1 },
]

// 둘레 네 칸에 빛 층을 그리는 바닥이 없는 혼자인 바닥 칸
const lonelyFloor = (game: GameState, p: Point, h: number) =>
  around(p).every((q) => !bandedFloor(game, q, h))

// 이 수에 둘레 네 칸 중 땅 높이가 바뀌는 칸
const reshaped = (before: GameState, game: GameState, p: Point) =>
  before.heights !== game.heights &&
  around(p).some((q) => before.heights[q.y]?.[q.x] !== game.heights[q.y]?.[q.x])

// 혼자인 바닥 칸이 빛과 대각선이면 빛 고리 모서리만 겹쳐 피라미드처럼 보임
// 빛 쪽 두 이웃 중 땅이 하나뿐이면 그 길에서 빛이 들어오듯 곧은 줄무늬로(빛 쪽 줄 값을 칸 전체에 폄)
// 양쪽 다 땅이거나 둘 다 아니면 그대로
const pathStripe = (game: GameState, p: Point, veil: string) => {
  // 숯 줄 칸은 둘레가 숯과 구덩이뿐이라 늘 혼자인데, 줄무늬로 펴면 타는 숯과 대각선인 칸이 통째로 밝아짐
  if ((game.stage.fire?.[p.y]?.[p.x] ?? '.') !== '.') return veil
  const grid = veil.split(',').map(Number)
  const n = VEIL_STEPS
  if (grid.length !== n * n) return veil
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
  const row = (j: number) => grid.slice(j * n, j * n + n)
  const col = (i: number) => Array.from({ length: n }, (_, j) => grid[j * n + i])
  const [left, right, top, bottom] = [
    mean(col(0)),
    mean(col(n - 1)),
    mean(row(0)),
    mean(row(n - 1)),
  ]
  // 두 방향으로 다 옅어질 때만 대각선 빛, 한 방향이면 이미 곧은 줄무늬
  if (left === right || top === bottom) return veil
  const sx = left < right ? -1 : 1
  const sy = top < bottom ? -1 : 1
  const ground = (q: Point) => (game.heights[q.y]?.[q.x] ?? -1) >= 0
  const alongX = ground({ x: p.x + sx, y: p.y })
  const alongY = ground({ x: p.x, y: p.y + sy })
  if (alongX === alongY) return veil
  const edge = alongX ? row(sy < 0 ? 0 : n - 1) : col(sx < 0 ? 0 : n - 1)
  return Array.from({ length: n * n }, (_, k) => edge[alongX ? k % n : Math.floor(k / n)]).join(',')
}

// 혼자인 바닥 칸이면 줄무늬로 바꾼 빛 지도
const laneVeil = (game: GameState, p: Point, h: number, veil: string) =>
  lonelyFloor(game, p, h) ? pathStripe(game, p, veil) : veil

// 줄무늬로 바꾼 칸은 옆면과 테두리도 그 줄무늬 값, 옛 고리 값이 남으면 테두리가 빛 밖처럼 까맸음
const striped = (shade: ShadeLook, veil: string): ShadeLook =>
  veil === shade.veil ? shade : { ...shade, veil, sides: '' }

const mixShade = (a: ShadeLook, b: ShadeLook, t: number): ShadeLook => {
  const mix = (from: string, to: string) =>
    mixVeil(from.split(',').map(Number), to.split(',').map(Number), t).join(',')
  const veil = mix(a.veil, b.veil)
  const sides = mix(a.sides || a.veil, b.sides || b.veil)
  return { ...b, veil, sides: sides === veil ? '' : sides }
}

// 빛 지도들 중 자리마다 밝은 값, 한 값짜리 지도는 칸 전체 값
const brighter = (...lists: number[][]) =>
  Array.from({ length: Math.max(...lists.map((list) => list.length)) }, (_, i) =>
    Math.min(...lists.map((list) => list[list.length === 1 ? 0 : i])),
  ).join(',')

// 이 수에 걸어 와 선 해골은 땅 위와 같은 수 끝 빛
const stillSkullOf = (
  { game, scene, night, walkedTo }: SlotFrame,
  { p, y }: Cell,
  lift: number,
) => {
  const state = game.skulls.some((s) => same(s, p)) ? game : scene.before
  const level = standHeight(state, p)
  const veilAt = night && (walkedTo.some((q) => same(q, p)) ? night.edgeVeilOf(1) : night.veilOf)
  return {
    y: y - (level + lift) * TILE.layer,
    opacity: veilAt ? veilMiddle(veilAt(p, level).top) : null,
    ground: skullGround(state, p),
  }
}

// 칸 하나를 그리는 값
export const slotOf = (frame: SlotFrame, cell: Cell): Slot => {
  const { game, bridges, night, covers } = frame
  const drawn = frame.lookOf(cell)
  const taps = frame.taps.filter((tap) => same(tap.cell, cell.p))
  const sinking = night?.sinking.some((p) => same(p, cell.p)) ?? false
  const bridge = bridges.get(cell.key)
  const sinkingBox = sinkingNow(sinking, night?.sink ?? 1)
  const filled = !cell.bare && !sinkingBox
  const filling = filled && frame.scene.before.heights[cell.p.y][cell.p.x] < 0
  const openBridge = frame.guideShift ? 1 : (night?.bridge ?? 0)
  const leftBridge = filling ? (night?.leftBridge ?? 0) : 0
  // 다리 위에 멈춘 상자, 구덩이 칸이라 칸 그림이 그리지 않는 자리
  const bridgeBox =
    night && bridge && !sinking && !drawn.over.overlay && game.boxes.some((p) => same(p, cell.p))
      ? stillBoxCover(night, cell, bridge.level)
      : null
  const bareSkull =
    cell.bare && drawn.look.skull.on ? stillSkullOf(frame, cell, drawn.look.skull.lift) : null
  const cellVeil =
    night && !cell.bare && !sinkingBox
      ? nightCellOf(night, game, cell.p, drawn.look.h, covers, frame.scene.dropping)
      : null
  // 높은 데서 메운 칸과 숯 다리는 판 하나 두께, 밑은 빈 칸
  const slab = (drawn.look.ground.filled && drawn.look.h > 0) || drawn.look.fire.kind === 'bridge'
  const nightVeil = cellVeil && slab ? { ...cellVeil, depth: TILE.lip } : cellVeil
  const floorShade =
    nightVeil && plainFloor(cell, drawn.look)
      ? shadeOf(
          nightVeil,
          drawn.look,
          shutFaces(frame, cell.p, 0),
          shutFaces(frame, cell.p, drawn.look.h),
        )
      : null
  const { before } = frame.scene
  // 수 처음이나 수 끝의 땅과 빛으로 그린 칸
  const edgeShade = (shade: ShadeLook, edge: 0 | 1) => {
    const { top, sides } = night!.edgeVeilOf(edge)(cell.p, drawn.look.h)
    const veil = top.join(',')
    return striped(
      { ...shade, veil, sides: sides === top ? '' : sides.join(',') },
      laneVeil(edge === 0 ? before : game, cell.p, drawn.look.h, veil),
    )
  }
  // 둘레 땅이 바뀌는 수에 수 처음 그림에서 수 끝 그림으로 이어 바꿀 혼자인 칸
  const turning =
    frame.scene.moving &&
    isDark(before) &&
    reshaped(before, game, cell.p) &&
    (lonelyFloor(before, cell.p, drawn.look.h) || lonelyFloor(game, cell.p, drawn.look.h))
  // 엘리베이터는 요소라 상자, 문처럼 한 색, 바닥 높이 빛, 지금 윗면 높이 빛, 큐브가 오는 발판은 수 끝 높이 빛 중 밝은 쪽
  // 빛보다 높은 칸 규칙(윗면 까맘)은 벽 같은 바닥만
  const shade =
    floorShade && night && drawn.look.device.lift
      ? {
          ...floorShade,
          veil: brighter(
            night.veilOf(cell.p, 0).top,
            floorShade.veil.split(',').map(Number),
            ...(same(game.player, cell.p)
              ? [night.veilOf(cell.p, standHeight(game, cell.p)).top]
              : []),
          ),
        }
      : floorShade && turning
        ? mixShade(edgeShade(floorShade, 0), edgeShade(floorShade, 1), smooth(frame.scene.progress))
        : floorShade && striped(floorShade, laneVeil(game, cell.p, drawn.look.h, floorShade.veil))
  // 칠하는 칸의 가만히 놓인 상자와 화약통은 덮개 없이 제 색을 직접 어둡게(BoardBox dim, BoardKeg night)
  // 화약통에 상자 크기 덮개를 씌우면 둘레 바닥이 한 번 더 덮여 검은 네모가 보임
  const painted =
    shade !== null &&
    (drawn.look.box || drawn.look.keg.on) &&
    !drawn.look.iceStone.iced &&
    drawn.look.iceStone.boat === 0 &&
    drawn.look.water.depth === 0
  const veil = nightVeil && painted ? { ...nightVeil, cover: '' } : nightVeil
  // 사다리를 타거나 사다리 칸으로 오는 수의 사다리는 첫 3분의 1 동안 수 끝 밝기로 옮겨 감, 그 뒤 그대로
  // 큐브가 떠나며 드러나는 사다리가 큐브 빛에 밝은 노랑으로 보였다가 어두워져 번쩍이는 듯했음(21-3 54수)
  const ladderOf = (start: ShadeLook) => {
    const from = start.ladder ?? veilMiddle(start.veil.split(',').map(Number))
    const settled = night!.settledVeilOf(1)
    const end = Math.min(veilMiddle(settled(cell.p, drawn.look.h).top), ...leanedOf(settled))
    return Math.round((from + (end - from) * Math.min(1, night!.arrived * 3)) * 100) / 100
  }
  // 기댄 사다리는 발 칸과 기댄 칸 중 밝은 쪽 빛, 기댄 칸 위로 나온 끝도 같은 빛
  const leanedOf = (veilAt: NightScene['veilOf']) =>
    leaningOf(drawn.look.ladder.leaning).map((l) => {
      const q = step(cell.p, l.direction)
      return veilMiddle(veilAt(q, rawHeight(game, q) ?? 0).top)
    })
  const leanOf = (start: ShadeLook) =>
    Math.min(veilMiddle(start.veil.split(',').map(Number)), ...leanedOf(night!.veilOf))
  const leaning =
    shade && night && drawn.look.ladder.leaning ? { ...shade, ladder: leanOf(shade) } : shade
  const climbed =
    leaning &&
    night &&
    ((frame.climbFrom && same(frame.climbFrom, cell.p)) ||
      (same(game.player, cell.p) && !same(frame.scene.before.player, cell.p)))
      ? { ...leaning, ladder: ladderOf(leaning) }
      : leaning
  const crumbled =
    climbed && night && drawn.look.crack.broken > 0
      ? { ...climbed, crumble: veilMiddle(night.settledVeilOf(0)(cell.p, drawn.look.h).top) }
      : climbed
  // 이 수에 밀려 와 멈춘 상자는 밀릴 때 다다른 수 끝 빛, 아직 옮겨 오는 칸 빛을 따라 한 번 더 바뀌는 깜빡임 방지
  const boxed =
    crumbled && night && drawn.look.box && frame.pushedTo && same(frame.pushedTo, cell.p)
      ? { ...crumbled, box: veilMiddle(night.edgeVeilOf(1)(cell.p, drawn.look.h).top) }
      : crumbled
  // 이 수에 걸어 와 선 해골은 걸을 때 다다른 수 끝 빛, 꺼져 가는 불빛을 따라 밝아졌다 어두워지는 깜빡임 방지
  const skulled =
    boxed && night && drawn.look.skull.on && frame.walkedTo.some((p) => same(p, cell.p))
      ? { ...boxed, skull: veilMiddle(night.edgeVeilOf(1)(cell.p, standHeight(game, cell.p)).top) }
      : boxed
  // 수 처음이나 수 끝 빛의 문 어둠 값, 칸 그림과 같은 줄무늬 기준
  const doorTone = (edge: 0 | 1) => {
    const veil = night!.edgeVeilOf(edge)(cell.p, drawn.look.h).top.join(',')
    const shown = laneVeil(edge === 0 ? before : game, cell.p, drawn.look.h, veil)
    return veilMiddle(shown.split(',').map(Number))
  }
  // 어둠이 이어지는 수에 어두워지는 문은 수 처음 빛에서 수 끝 빛까지 수 전체에 걸쳐 옮겨 가는 빛, 떠나는 칸 빛과 함께 툭 꺼지는 한 색 문 방지
  const darkening =
    night &&
    drawn.look.device.entity === 'door' &&
    frame.scene.moving &&
    !frame.guideShift &&
    isDark(frame.scene.before) &&
    isDark(game)
      ? [doorTone(0), doorTone(1)]
      : null
  const doored =
    skulled && darkening && darkening[1] > darkening[0]
      ? {
          ...skulled,
          door:
            Math.round(lerp(darkening[0], darkening[1], smooth(frame.scene.progress)) * 100) / 100,
        }
      : skulled
  // 큐브나 갈고리와 같은 칸에서 그보다 화면 앞쪽에 기댄 사다리
  const ladderOver =
    drawn.over.drawCube || drawn.over.hook
      ? leaningOf(drawn.look.ladder.leaning)
          .filter((l) => l.direction === 'down' || l.direction === 'right')
          .map((l) => `${l.direction}:${l.opacity}`)
          .join('|')
      : ''
  return {
    ...drawn,
    cell,
    taps,
    sinkingBox,
    bridge,
    shownBridge: bridge ? (filled ? leftBridge : openBridge) : 0,
    bridgeFloor: frame.guideShift ? bridgeShown(game) : null,
    bridgeLit: bridge ? bridgeLight(night, cell.p, bridge.level) : 0,
    bridgeSeen: frame.seenBridge.some((p) => same(p, cell.p)),
    bridgeBox,
    bareSkull,
    veil,
    behindGoal: frame.sunkGoal && frontOfGoal(game.stage.goal, cell.p) ? frame.sunkGoal : null,
    content: drawn.over.overlay || taps.length > 0 || sinkingBox,
    shade: doored,
    ladderOver,
    ladderDim:
      ladderOver && doored
        ? (doored.ladder ?? veilMiddle(doored.veil.split(',').map(Number)))
        : null,
  }
}

const sameOrBundle = (a: object | null | undefined, b: object | null | undefined) =>
  a === b || (!!a && !!b && sameBundle(a as Record<string, unknown>, b as Record<string, unknown>))

// 칸 그림만 그리는 칸(content 없음)의 그릴 값이 앞 프레임과 같은지, 같으면 그 칸은 다시 안 그림
// 빛이 안 바뀐 칸까지 프레임마다 다시 그려 어두운 수가 끊겼음
export const sameSlot = (a: Slot, b: Slot) =>
  !a.content &&
  !b.content &&
  a.cell === b.cell &&
  a.sinkingBox === b.sinkingBox &&
  a.shownBridge === b.shownBridge &&
  a.bridgeFloor === b.bridgeFloor &&
  a.bridgeLit === b.bridgeLit &&
  a.bridgeSeen === b.bridgeSeen &&
  sameOrBundle(a.bridge, b.bridge) &&
  sameOrBundle(a.bridgeBox, b.bridgeBox) &&
  sameOrBundle(a.bareSkull, b.bareSkull) &&
  sameOrBundle(a.behindGoal, b.behindGoal) &&
  sameOrBundle(a.shade, b.shade) &&
  sameOrBundle(a.veil, b.veil) &&
  sameCellLook(a.look, b.look)
