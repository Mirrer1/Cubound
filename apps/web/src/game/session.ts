import {
  FLAME,
  FUSE,
  SEED_WAIT,
  STRUGGLES,
  TRAIL,
  barCells,
  createState,
  readCracks,
  readMushrooms,
  readSwamps,
} from './rules'
import type {
  Bar,
  Carried,
  Crack,
  Direction,
  Entry,
  FloorLadder,
  GameState,
  Gaze,
  HeldLift,
  Keg,
  LeaningLadder,
  PlantedSeed,
  Point,
  Skull,
  Stage,
  Trail,
  TramSpot,
  VineSpot,
} from './types'

export const SESSION_VERSION = 7

export interface Session {
  version: typeof SESSION_VERSION
  stageId: string
  heights: number[][] // 상자와 덩굴로 메운 칸, 무너진 칸, 씨앗으로 솟은 칸이 반영된 높이
  boxes: Point[]
  tethered?: Point[] // 예전 저장에는 없는 값
  plugged?: Point[] // 예전 저장에는 없는 값
  stones?: Point[] // 예전 저장에는 없는 값
  iced?: Point[] // 예전 저장에는 없는 값
  melt?: number | null // 예전 저장에는 없는 값
  cracks: Crack[]
  sparks?: Point[] // 예전 저장에는 없는 값
  burning?: Point[] // 예전 저장에는 없는 값
  ashes?: Point[] // 예전 저장에는 없는 값
  flame?: number // 예전 저장에는 없는 값
  trail?: Trail[] // 예전 저장에는 없는 값
  charred?: Point[] // 예전 저장에는 없는 값
  kegs?: Keg[] // 예전 저장에는 없는 값
  scorched?: Point[] // 예전 저장에는 없는 값
  bars?: Bar[] // 예전 저장에는 없는 값
  held?: HeldLift[] // 예전 저장에는 없는 값
  skulls?: Skull[] // 예전 저장에는 없는 값
  gazes?: Gaze[] // 예전 저장에는 없는 값
  trams: TramSpot[]
  swamps?: Point[] // 예전 저장에는 없는 값
  mushrooms?: Point[] // 예전 저장에는 없는 값
  vines?: VineSpot[] // 예전 저장에는 없는 값
  struggles?: number // 예전 저장에는 없는 값
  sinks?: number // 예전 저장에는 없는 값
  ladders: FloorLadder[]
  leaningLadders: LeaningLadder[]
  seeds?: Point[] // 예전 저장에는 없는 값
  planted?: PlantedSeed[] // 예전 저장에는 없는 값
  carrying: Carried | null // 예전 저장은 사다리를 들었는지만 담은 참과 거짓
  player: Point
  entry?: Entry | null // 예전 저장에는 없는 값
  moves: number
  pushes: number
  climbs: number
  rides?: number // 예전 저장에는 없는 값
  dirUses?: number // 예전 저장에는 없는 값
}

const DIRECTIONS: Direction[] = ['up', 'right', 'down', 'left']

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0

const countOf = (stage: Stage, type: string) =>
  stage.entities.filter((entity) => entity.type === type).length

export const toSession = (game: GameState): Session => ({
  version: SESSION_VERSION,
  stageId: game.stage.id,
  heights: game.heights,
  boxes: game.boxes,
  tethered: game.tethered,
  plugged: game.plugged,
  stones: game.stones,
  iced: game.iced,
  melt: game.melt,
  cracks: game.cracks,
  sparks: game.sparks,
  burning: game.burning,
  ashes: game.ashes,
  flame: game.flame,
  trail: game.trail,
  charred: game.charred,
  kegs: game.kegs,
  scorched: game.scorched,
  bars: game.bars,
  held: game.held,
  skulls: game.skulls,
  gazes: game.gazes,
  trams: game.trams,
  swamps: game.swamps,
  mushrooms: game.mushrooms,
  vines: game.vines,
  struggles: game.struggles,
  sinks: game.sinks,
  ladders: game.ladders,
  leaningLadders: game.leaningLadders,
  seeds: game.seeds,
  planted: game.planted,
  carrying: game.carrying,
  player: game.player,
  entry: game.entry,
  moves: game.moves,
  pushes: game.pushes,
  climbs: game.climbs,
  rides: game.rides,
  dirUses: game.dirUses,
})

// 스테이지 데이터가 바뀌었거나 값이 깨졌으면 처음부터 시작하는 null
export const restoreSession = (saved: unknown, stage: Stage): GameState | null => {
  if (!isObject(saved) || saved.version !== SESSION_VERSION || saved.stageId !== stage.id) {
    return null
  }

  const cracks = readCracks(stage)
  const savedCracks = saved.cracks
  // 줄기만 하는 남은 횟수, -1은 이미 무너진 칸
  const sameCracks =
    Array.isArray(savedCracks) &&
    savedCracks.length === cracks.length &&
    cracks.every((crack, i) => {
      const value = savedCracks[i]
      return (
        isObject(value) &&
        value.x === crack.x &&
        value.y === crack.y &&
        Number.isInteger(value.left) &&
        (value.left as number) >= -1 &&
        (value.left as number) <= crack.left
      )
    })
  if (!sameCracks) return null

  const stageTrams = stage.entities.filter((e) => e.type === 'tram')
  const savedTrams = saved.trams
  const sameTrams =
    Array.isArray(savedTrams) &&
    savedTrams.length === stageTrams.length &&
    stageTrams.every((tram, i) => {
      const value = savedTrams[i]
      return (
        isObject(value) &&
        value.id === tram.id &&
        isCount(value.at) &&
        (value.at as number) < tram.cells.length &&
        (value.dir === 1 || value.dir === -1)
      )
    })
  if (!sameTrams) return null

  const swamps = readSwamps(stage)
  const swampKeys = new Set(swamps.map(({ x, y }) => `${x},${y}`))
  const savedSwamps = saved.swamps
  // 상자가 가라앉으면 빠지기만 하는 늪 칸
  const sameSwamps =
    savedSwamps === undefined ||
    (Array.isArray(savedSwamps) &&
      savedSwamps.length <= swamps.length &&
      savedSwamps.every((value) => isObject(value) && swampKeys.has(`${value.x},${value.y}`)))
  if (!sameSwamps) return null

  const mushrooms = readMushrooms(stage)
  const mushroomKeys = new Set(mushrooms.map(({ x, y }) => `${x},${y}`))
  const savedMushrooms = saved.mushrooms
  // 시들어 빠지기만 하는 밟힌 버섯
  const sameMushrooms =
    savedMushrooms === undefined ||
    (Array.isArray(savedMushrooms) &&
      savedMushrooms.length <= mushrooms.length &&
      savedMushrooms.every((value) => isObject(value) && mushroomKeys.has(`${value.x},${value.y}`)))
  if (!sameMushrooms) return null

  const stageVines = stage.entities.filter((e) => e.type === 'vine')
  const savedVines = saved.vines
  const sameVines =
    savedVines === undefined ||
    (Array.isArray(savedVines) &&
      savedVines.length === stageVines.length &&
      stageVines.every((vine, i) => {
        const value = savedVines[i]
        return (
          isObject(value) &&
          value.id === vine.id &&
          isCount(value.grown) &&
          (value.grown as number) <= vine.cells.length &&
          typeof value.stopped === 'boolean'
        )
      }))
  if (!sameVines) return null

  const sinks = saved.sinks === undefined ? 0 : saved.sinks
  if (!isCount(sinks)) return null
  // 깊어지는 늪은 빠진 횟수만큼 느는 버둥
  const struggles = saved.struggles
  const mostStruggles = STRUGGLES + (sinks as number)
  if (struggles !== undefined && !(isCount(struggles) && (struggles as number) <= mostStruggles)) {
    return null
  }

  const crackKeys = new Set(cracks.map(({ x, y }) => `${x},${y}`))
  const fireKeys = (chars: string) =>
    new Set(
      (stage.fire ?? []).flatMap((row, y) =>
        [...row].flatMap((c, x) => (chars.includes(c) ? [`${x},${y}`] : [])),
      ),
    )
  const sparkKeys = fireKeys('*')
  const charKeys = fireKeys('#=')
  const bridgeKeys = fireKeys('=')
  const seedCount = countOf(stage, 'seed')
  const kegCount = countOf(stage, 'keg')
  const rows = saved.heights
  const sameShape =
    Array.isArray(rows) &&
    rows.length === stage.heights.length &&
    rows.every(
      (row, y) =>
        Array.isArray(row) &&
        row.length === stage.heights[y].length &&
        // 스테이지 높이와 달라질 수 있는 칸, 메운 칸과 무너진 칸과 씨앗으로 솟은 칸
        row.every(
          (h, x) =>
            h === stage.heights[y][x] ||
            (stage.heights[y][x] < 0 && isCount(h)) ||
            ((crackKeys.has(`${x},${y}`) || bridgeKeys.has(`${x},${y}`)) &&
              (h === -1 || isCount(h))) ||
            (seedCount > 0 && isCount(h) && h > stage.heights[y][x]) ||
            (kegCount > 0 && isCount(h) && h < stage.heights[y][x]),
        ),
    )
  if (!sameShape) return null

  const heights = rows as number[][]
  // 발판이 선 칸은 바닥이 없어도 설 수 있는 칸
  const tramKeys = new Set(
    stageTrams.map((tram, i) => {
      const { x, y } = tram.cells[(savedTrams as TramSpot[])[i].at]
      return `${x},${y}`
    }),
  )
  const onFloor = (value: unknown): value is Point => {
    if (!isObject(value) || !Number.isInteger(value.x) || !Number.isInteger(value.y)) return false
    if (tramKeys.has(`${value.x},${value.y}`)) return true
    const shadow = stage.shadow?.[value.y as number]?.[value.x as number]
    if (shadow !== undefined && shadow !== '.') return true
    return (heights[value.y as number]?.[value.x as number] ?? -1) >= 0
  }
  const isLeaning = (value: unknown): value is LeaningLadder =>
    onFloor(value) && DIRECTIONS.includes((value as LeaningLadder).direction)
  const listOf = <T>(value: unknown, is: (item: unknown) => item is T, limit: number) =>
    Array.isArray(value) && value.length <= limit && value.every(is) ? (value as T[]) : null

  const boxCount = countOf(stage, 'box')
  const ladderCount = countOf(stage, 'ladder')
  const boxes = listOf<Point>(saved.boxes, onFloor, boxCount)
  const ladders = listOf<FloorLadder>(saved.ladders, onFloor, ladderCount)
  const leaningLadders = listOf<LeaningLadder>(saved.leaningLadders, isLeaning, ladderCount)
  // 콩나무가 아니면 한 번 솟고 끝나 늘 0인 층
  const mostRises = stage.rules?.seedGrow ? 2 : 0
  const isPlanted = (value: unknown): value is PlantedSeed => {
    if (!onFloor(value)) return false
    const { left, rises } = value as PlantedSeed
    return isCount(left) && left >= 1 && left <= SEED_WAIT && isCount(rises) && rises <= mostRises
  }
  const seeds =
    saved.seeds === undefined
      ? stage.entities.filter((e) => e.type === 'seed').map(({ x, y }) => ({ x, y }))
      : listOf<Point>(saved.seeds, onFloor, seedCount)
  const planted = saved.planted === undefined ? [] : listOf(saved.planted, isPlanted, seedCount)
  const carrying: unknown =
    saved.carrying === true ? 'ladder' : saved.carrying === false ? null : saved.carrying

  const stagePosts = stage.entities.filter((e) => e.type === 'post')
  const tethered =
    saved.tethered === undefined
      ? stagePosts.map(({ boat }) => ({ x: boat.x, y: boat.y }))
      : listOf<Point>(saved.tethered, onFloor, stagePosts.length)

  const whirlpoolKeys = new Set(
    stage.entities.filter((e) => e.type === 'whirlpool').map(({ x, y }) => `${x},${y}`),
  )
  const isWhirlpool = (value: unknown): value is Point =>
    isObject(value) && whirlpoolKeys.has(`${value.x},${value.y}`)
  const plugged =
    saved.plugged === undefined ? [] : listOf(saved.plugged, isWhirlpool, whirlpoolKeys.size)

  const start = createState(stage)
  const stones =
    saved.stones === undefined
      ? start.stones
      : listOf<Point>(saved.stones, onFloor, start.stones.length)
  const isBox = (value: unknown): value is Point =>
    isObject(value) && (boxes ?? []).some(({ x, y }) => x === value.x && y === value.y)
  const iced = saved.iced === undefined ? [] : listOf(saved.iced, isBox, boxCount)
  const melt = saved.melt === undefined ? start.melt : saved.melt
  const inKeys =
    (keys: Set<string>) =>
    (value: unknown): value is Point =>
      isObject(value) && keys.has(`${value.x},${value.y}`)
  const sparks =
    saved.sparks === undefined
      ? start.sparks
      : listOf(saved.sparks, inKeys(sparkKeys), sparkKeys.size)
  const burning =
    saved.burning === undefined ? [] : listOf(saved.burning, inKeys(charKeys), charKeys.size)
  const ashes =
    saved.ashes === undefined ? [] : listOf(saved.ashes, inKeys(charKeys), charKeys.size)
  const flame = saved.flame === undefined ? start.flame : saved.flame
  if (!(isCount(flame) && (flame as number) <= FLAME)) return null
  const inMap = (value: unknown): value is Point =>
    isObject(value) && heights[value.y as number]?.[value.x as number] !== undefined
  const isTrail = (value: unknown): value is Trail => {
    if (!inMap(value)) return false
    const { left } = value as Trail
    return isCount(left) && left >= 1 && left <= TRAIL
  }
  const trail = saved.trail === undefined ? [] : listOf(saved.trail, isTrail, TRAIL)
  const charred = saved.charred === undefined ? [] : listOf(saved.charred, inMap, boxCount)
  // 보통 화약통의 심지는 늘 0
  const isKeg = (value: unknown): value is Keg => {
    if (!onFloor(value)) return false
    const { fuse, lit } = value as Keg
    return typeof fuse === 'boolean' && isCount(lit) && lit <= (fuse ? FUSE : 0)
  }
  const kegs = saved.kegs === undefined ? start.kegs : listOf(saved.kegs, isKeg, kegCount)
  const scorched = saved.scorched === undefined ? [] : listOf(saved.scorched, inMap, kegCount)
  // 세 칸 막대는 달군 쇠 판 한정
  const isBar = (value: unknown): value is Bar => {
    if (!inMap(value)) return false
    const { dir, length, level, heat } = value as Bar
    return (
      DIRECTIONS.includes(dir) &&
      (length === 2 || (length === 3 && stage.rules?.forge === true)) &&
      Number.isInteger(level) &&
      level >= -1 &&
      (heat === null || heat === 'head' || heat === 'tail')
    )
  }
  const barCount = countOf(stage, 'bar')
  const bars = saved.bars === undefined ? start.bars : listOf(saved.bars, isBar, barCount)
  const isHeld = (value: unknown): value is HeldLift =>
    isObject(value) && typeof value.id === 'string' && typeof value.up === 'boolean'
  const held = saved.held === undefined ? [] : listOf(saved.held, isHeld, countOf(stage, 'lift'))
  if (!bars || bars.length !== barCount || !held) return null
  const onBridge = (value: unknown): value is Point =>
    isObject(value) &&
    bars.some((bar) => barCells(bar).some(({ x, y }) => x === value.x && y === value.y))
  const isSkull = (value: unknown): value is Skull => onFloor(value) || onBridge(value)
  const skullCount = countOf(stage, 'skull')
  const skulls =
    saved.skulls === undefined ? start.skulls : listOf(saved.skulls, isSkull, skullCount)
  const bossCount = (list: Skull[]) => list.filter((s) => s.boss === true).length
  if (!skulls || skulls.length !== skullCount || bossCount(skulls) !== bossCount(start.skulls))
    return null
  const gazes = saved.gazes === undefined ? [] : listOf<Gaze>(saved.gazes, isLeaning, skullCount)
  if (!gazes) return null
  const mostMelt = stage.rules?.melt ?? -1
  if (melt !== null && !(isCount(melt) && (melt as number) <= mostMelt)) return null

  if (!boxes || !ladders || !leaningLadders || !seeds || !planted || !tethered || !plugged) {
    return null
  }
  if (!stones || !iced || !sparks || !burning || !ashes || !charred || !kegs || !scorched || !trail)
    return null
  if (new Set(plugged.map(({ x, y }) => `${x},${y}`)).size !== plugged.length) return null
  const tiedToBox = (boat: Point) => boxes.some(({ x, y }) => x === boat.x && y === boat.y)
  if (tethered.length !== stagePosts.length || !tethered.every(tiedToBox)) return null
  if (carrying !== null && carrying !== 'ladder' && carrying !== 'seed') return null
  const holds = (item: Carried) => (carrying === item ? 1 : 0)
  if (ladders.length + leaningLadders.length + holds('ladder') > ladderCount) return null
  if (seeds.length + planted.length + holds('seed') > seedCount) return null
  if (!isCount(saved.moves) || !isCount(saved.pushes) || !isCount(saved.climbs)) return null
  if (saved.rides !== undefined && !isCount(saved.rides)) return null
  if (saved.dirUses !== undefined && !isCount(saved.dirUses)) return null
  if (!onFloor(saved.player) && !onBridge(saved.player)) return null
  // 눈앞 길에 들어서기 전 칸은 그 사이 무너졌거나 막대 다리일 수 있는 자리
  const isEntry = (value: unknown): value is Entry => {
    if (!inMap(value)) return false
    const { direction } = value as Entry
    return direction === undefined ? onFloor(value) : DIRECTIONS.includes(direction)
  }
  const entry = saved.entry ?? null
  if (entry !== null && !isEntry(entry)) return null

  return {
    stage,
    heights,
    boxes: boxes.map(({ x, y }) => ({ x, y })),
    tethered: tethered.map(({ x, y }) => ({ x, y })),
    plugged: plugged.map(({ x, y }) => ({ x, y })),
    stones: stones.map(({ x, y }) => ({ x, y })),
    iced: iced.map(({ x, y }) => ({ x, y })),
    melt: melt as number | null,
    cracks: (savedCracks as Crack[]).map(({ x, y, left }) => ({ x, y, left })),
    sparks: sparks.map(({ x, y }) => ({ x, y })),
    burning: burning.map(({ x, y }) => ({ x, y })),
    ashes: ashes.map(({ x, y }) => ({ x, y })),
    flame: flame as number,
    trail: trail.map(({ x, y, left }) => ({ x, y, left })),
    charred: charred.map(({ x, y }) => ({ x, y })),
    kegs: kegs.map(({ x, y, fuse, lit }) => ({ x, y, fuse, lit })),
    bars: bars.map(({ x, y, dir, length, level, heat }) => ({ x, y, dir, length, level, heat })),
    held: held.map(({ id, up }) => ({ id, up })),
    skulls: skulls.map(({ x, y, boss }) => ({ x, y, ...(boss && { boss }) })),
    gazes: gazes.map(({ x, y, direction }) => ({ x, y, direction })),
    scorched: scorched.map(({ x, y }) => ({ x, y })),
    trams: (savedTrams as TramSpot[]).map(({ id, at, dir }) => ({ id, at, dir })),
    swamps:
      savedSwamps === undefined ? swamps : (savedSwamps as Point[]).map(({ x, y }) => ({ x, y })),
    mushrooms:
      savedMushrooms === undefined
        ? mushrooms
        : (savedMushrooms as Point[]).map(({ x, y }) => ({ x, y })),
    vines:
      savedVines === undefined
        ? stageVines.map(({ id }) => ({ id, grown: 0, stopped: false }))
        : (savedVines as VineSpot[]).map(({ id, grown, stopped }) => ({ id, grown, stopped })),
    struggles: (struggles as number) ?? 0,
    sinks: sinks as number,
    ladders: ladders.map(({ x, y, dir }) => (dir === 'down' ? { x, y, dir } : { x, y })),
    leaningLadders: leaningLadders.map(({ x, y, direction }) => ({ x, y, direction })),
    seeds: seeds.map(({ x, y }) => ({ x, y })),
    planted: planted.map(({ x, y, left, rises }) => ({ x, y, left, rises })),
    carrying: carrying as Carried | null,
    player: { x: saved.player.x, y: saved.player.y },
    entry: entry && {
      x: entry.x,
      y: entry.y,
      ...(entry.direction && { direction: entry.direction }),
    },
    moves: saved.moves as number,
    pushes: saved.pushes as number,
    climbs: saved.climbs as number,
    rides: (saved.rides as number) ?? 0,
    dirUses: (saved.dirUses as number) ?? 0,
    cleared: false,
  }
}
