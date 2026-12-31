import { shoveSegments } from './barFrame'
import { crackSunk } from './crackFrame'
import { type Chain, NO_CHAIN, clamp01, easeIn, easeOut, lerp, smooth } from './curveFrame'
import { thrownCube } from './eyeFrame'
import type { Throw } from './eyeTimeFrame'
import { slideChain, slideSpan, squashAt } from './iceFrame'
import { blastLean, blastSegments, blastWarps } from './kegFrame'
import {
  CAP_TOP_IDLE,
  capHeight,
  hopAngle,
  hopCell,
  hopClear,
  hopLevel,
  hopLift,
  hopProgress,
  restLift,
  restWalk,
} from './mushroomFrame'
import {
  type PathEvent,
  SECONDS,
  WARP,
  cellsOf,
  fallPhase,
  hopCells,
  hopSpan,
  playerPath,
  stepAt,
  totalSeconds,
} from './pathFrame'
import { elapsedAt, riseProgress } from './progressFrame'
import { PLANT_SEED, seedLift } from './seedFrame'
import { shadowProgress } from './shadowFrame'
import { wriggleAt } from './skullFrame'
import { inSwamp, swampTime } from './swampFrame'
import { ridePhase } from './switchFrame'
import {
  NO_SWAMP,
  blastMove,
  durationOf,
  hookShotOf,
  moveSeconds,
  playerSegments,
  restSeconds,
  rises,
  throwOf,
  warpAt,
} from './timeFrame'
import { carriedBy, carryOf, frontOf, slideFront, slidingCell, tramProgress } from './tramFrame'
import { windLean, windSpan } from './windFrame'
import { TILE } from '@/game/iso'
import { standHeight } from '@/game/rules'
import type { Direction, GameEvent, GameState, Point } from '@/game/types'

const TILT = 0.24

export const directionBetween = (from: Point, to: Point): Direction =>
  to.x > from.x ? 'right' : to.x < from.x ? 'left' : to.y > from.y ? 'down' : 'up'

export interface CubeFrame {
  x: number
  y: number
  level: number
  direction: Direction
  angle: number
  cell: Point // 그리기 순서를 맞출 칸
  last?: boolean // 같은 깊이 칸들 맨 뒤 순서
  under?: boolean // 같은 칸에서 움직이는 물건보다 먼저 그리는 순서
  squash: number // 진행 방향으로 눌린 정도, 0이면 평소 모양
  fade: number // 진하기, 1이면 평소, 0이면 투명
  lift: number // 버섯 갓에 받쳐지거나 튕겨 떠오른 화면 거리
}

const levelAfter = (level: number, event: PathEvent) =>
  event.type === 'fell' ? level - event.drop : event.type === 'climbed' ? level + 1 : level

// 큐브가 제 힘으로 간 몫만 그린 프레임, 발판에 실린 몫은 playerFrame 몫
const pathFrame = (
  prev: GameState | null,
  game: GameState,
  events: GameEvent[],
  t: number,
  chain: Chain,
): CubeFrame => {
  const { player } = game
  const endLevel = standHeight(game, player)
  const still = {
    ...player,
    level: endLevel,
    direction: 'right' as Direction,
    angle: 0,
    cell: player,
    squash: 0,
    fade: 1,
    lift: capHeight(game, player),
  }
  if (t >= 1) return still

  const swamp = swampTime(prev, game)
  // 폭발에 밀려나는 수는 내 이동 뒤 터지는 순간까지 기다렸다 밀려 가는 길
  const move = blastMove(events, swamp) - swamp.lead
  const segments = blastSegments(
    events,
    shoveSegments(events, playerSegments(events)),
    move,
    player,
  )
  const startLevel = prev ? standHeight(prev, prev.player) : endLevel
  const pathLevel = segments.reduce((level, s) => levelAfter(level, s.event), startLevel)
  // 이동이 끝난 뒤 칸과 같이 오르는 씨앗이 솟는 몫
  const seedUp = seedLift(events, player, 'player')
  const pathEnd = endLevel - seedUp
  const warped = events.find((e) => e.type === 'warped')
  // 높이가 다른 짝 칸 사이의 차이, 솟는 동안의 몫
  const warpShift =
    warped?.type === 'warped' ? standHeight(game, warped.to) - standHeight(game, warped.from) : 0
  // 이동 경로로 설명되지 않는 나머지 높이 차이는 칸과 같은 속도로 따라가는 발판 몫
  const risen = seedUp * riseProgress(events, t, swamp)
  const riding =
    (pathEnd - warpShift - pathLevel) * ridePhase(game, events, player, t, swamp) + risen
  // 연출이 이동보다 길면 제 길을 다 간 자리에서 기다리는 큐브
  const elapsed = elapsedAt(events, swamp, t)

  // 바람에 밀리거나 기대는 때는 내 이동 연출이 다 끝난 뒤
  const wind = windSpan(events, swamp)
  const lean = windLean(events, swamp, t) ?? blastLean(events, move, player, elapsed)
  const braced = events.find((e) => e.type === 'braced')
  // 기울기 제외, 늪에 묶이거나 숨어서 버틴 수, 늪은 버둥 리듬이 끊기는 탓
  if (braced?.type === 'braced' && lean !== null && !inSwamp(game, player) && !braced.sheltered) {
    return { ...still, level: pathEnd + risen, direction: braced.direction, angle: lean * TILT }
  }
  const blastBraced = events.find((e) => e.type === 'blastBraced')
  if (blastBraced?.type === 'blastBraced' && lean !== null) {
    return {
      ...still,
      level: pathEnd + risen,
      direction: blastBraced.direction,
      angle: lean * TILT,
    }
  }

  const warpStart = blastWarps(events) ? totalSeconds(segments) : warpAt(events)
  // 내 이동에서 순간이동한 뒤 바람에 밀리면 그때부터는 밀리는 길
  const ownWarp = wind !== null && warpStart !== null && warpStart < wind.from
  const waitAt = segments.findIndex((s) => s.wait)
  const ownLevel = segments
    .slice(0, waitAt < 0 ? segments.length : waitAt)
    .reduce((level, s) => levelAfter(level, s.event), startLevel)
  // 길을 다 간 뒤의 순간이동, 가라앉는 동안은 들어간 칸, 솟는 동안은 나온 칸
  if (
    warped?.type === 'warped' &&
    warpStart !== null &&
    elapsed >= warpStart &&
    !(ownWarp && elapsed >= wind.from)
  ) {
    const sinking = elapsed < warpStart + WARP.sink
    const p = sinking
      ? (elapsed - warpStart) / WARP.sink
      : Math.min(1, (elapsed - warpStart - WARP.sink) / WARP.rise)
    const cell = sinking ? warped.from : warped.to
    const last = segments.at(-1)
    // 이동과 이어지는 곡선, 들어갈 때는 가속, 나올 때는 감속
    const deep = sinking ? easeIn(p) : 1 - easeOut(p)

    return {
      ...cell,
      level:
        (ownWarp ? ownLevel : sinking ? pathLevel + riding : pathEnd + risen) - WARP.depth * deep,
      direction: last ? directionBetween(last.event.from, last.event.to) : still.direction,
      angle: 0,
      cell,
      squash: 0,
      fade: 1 - deep,
      lift: 0,
    }
  }

  // 늪에 가라앉는 동안은 진흙에 가려지는 들어간 칸
  if (swamp.tail > 0 && elapsed >= totalSeconds(segments)) return still

  // 늪에서 뽑혀 나오기를 기다리는 동안은 떠나기 전 칸
  const moving = elapsed < 0 ? null : stepAt(segments, elapsed, slideChain(events, chain))
  // 바람을 기다리는 동안은 내 이동이 끝난 자리
  const step =
    moving && segments[moving.index].wait
      ? moving.index > 0
        ? { event: segments[moving.index - 1].event, index: moving.index - 1, p: 1 }
        : null
      : moving
  if (prev && step) {
    const span = slideSpan(segments)
    const { event, index, p } = step
    const fromLevel = segments
      .slice(0, index)
      .reduce((level, s) => levelAfter(level, s.event), startLevel)
    const toLevel = levelAfter(fromLevel, event)

    const cells = cellsOf(event)
    const rise = capHeight(prev, event.from)
    const land = capHeight(game, event.to)
    // 튕겨 가는 이동은 갓을 딛는 동안 가로로 거의 제자리
    const hopped = hopCells(event) > 0
    const phase = fallPhase(event, p, 0.55)
    const gone = hopped ? hopProgress(cells, p) : phase.gone

    // 갓을 딛는 이동은 갓에 닿기 전에 내려앉아 붙는 큐브와 갓
    // 이 낙하만 고른 속도, 가속하면 갓에 닿기 직전까지 떠 있다가 뚝 떨어지는 탓
    const dropped = land > 0 ? clamp01((cells * p) / restWalk(cells)) : easeIn(phase.fall)
    // 튕겨서 상자 위에 내려서는 수는 걷기 이벤트라 levelAfter로는 오르지 않는 높이
    // riding에 맡기면 갓을 딛는 동안에도 큐브가 뜨는 탓에 따로 두는 착지 높이
    const landLevel = index === segments.length - 1 ? pathEnd : toLevel
    const level = hopped
      ? hopLevel(game, event, cells, fromLevel, landLevel, gone * cells)
      : event.type === 'fell'
        ? lerp(fromLevel, toLevel, dropped)
        : event.type === 'climbed'
          ? lerp(fromLevel, toLevel, easeOut(Math.min(1, p / 0.6)))
          : fromLevel
    // 앞쪽 높은 칸 높이 아래에 있는 동안은 뒤 칸의 맨 뒤 순서, 앞 칸 상자나 턱에 가리는 큐브
    // 여러 칸 미끄러짐은 지금 걸친 두 칸 중 앞 칸 기준
    const front =
      event.type === 'slid' && cells > 1
        ? slideFront(event, gone * cells)
        : frontOf(event.from, event.to)
    const high = toLevel > fromLevel ? event.to : event.from
    const below = !hopped && front === high && level < Math.max(fromLevel, toLevel)
    const lift = hopped
      ? hopLift(cells, hopSpan(cells) * p, land, hopClear(prev, event, cells, fromLevel, landLevel))
      : land > 0
        ? restLift(
            cells * (p - 1),
            lerp(rise, CAP_TOP_IDLE, clamp01((cells * p) / restWalk(cells))),
          )
        : lerp(rise, land, p)
    const flying = hopped
      ? hopCell(prev.heights, event, gone * cells, level + risen + lift / TILE.layer)
      : null

    return {
      x: lerp(event.from.x, event.to.x, gone),
      y: lerp(event.from.y, event.to.y, gone),
      // 튕겨 가는 이동의 끝 칸 높이는 hopLevel 몫
      level: level + (hopped ? risen : riding),
      direction: directionBetween(event.from, event.to),
      // 구르기 제외, 얼음 위와 뜬 상자로 저어 가는 동안과 갓을 딛고 날아가는 동안, 갓으로 걸어 들어가는 한 칸은 예외
      // 바람에 밀려 가는 동안은 구르지 않고 바람 쪽으로 기울었다 돌아오는 각도
      angle:
        waitAt >= 0 && index > waitAt
          ? (lean ?? 0) * TILT
          : event.type === 'slid' || event.type === 'rowed'
            ? 0
            : hopped
              ? hopAngle(cells, gone * cells)
              : (Math.PI / 2) * p,
      // 솟는 수와 내려앉은 칸에 들어선 수, 갈고리가 나가는 수는 이동이 끝나면 들어선 칸, 앞 칸에 가리는 순서
      cell:
        (rises(events) || crackSunk(game, event.to) || hookShotOf(events)) && p >= 1
          ? event.to
          : flying
            ? flying.cell
            : below
              ? front === event.to
                ? event.from
                : event.to
              : front,
      last: below || (flying?.tucked ?? false),
      squash: span ? squashAt((elapsed - span.from) / (span.to - span.from)) : 0,
      fade: 1,
      lift,
    }
  }

  // 제 힘으로 가지 않은 이동은 떠나기 전 칸
  const hold = prev ? prev.player : player
  const held = { ...still, x: hold.x, y: hold.y, cell: hold, level: startLevel + riding }

  const blocked = events.find((e) => e.type === 'blocked')
  if (blocked?.type === 'blocked') {
    return { ...held, direction: blocked.direction, angle: Math.sin(Math.PI * t) * TILT }
  }
  const wriggled = events.find((e) => e.type === 'wriggled')
  if (prev && wriggled?.type === 'wriggled') {
    return { ...held, ...wriggleAt(prev, wriggled.direction, elapsed) }
  }
  // 불 붙은 큐브가 화약통에 불을 옮기는 수, 폭발까지 긴 수라 기울기는 이동 시간 몫
  const torchedKeg = events.find((e) => e.type === 'torchedKeg')
  if (torchedKeg?.type === 'torchedKeg') {
    const direction = directionBetween(torchedKeg.from, torchedKeg.to)
    const bump = Math.sin(Math.PI * clamp01(elapsed / SECONDS.torched))
    return { ...held, direction, angle: bump * TILT }
  }
  const torched = events.find((e) => e.type === 'torched')
  if (torched?.type === 'torched') {
    const direction = directionBetween(torched.from, torched.to)
    return { ...held, direction, angle: Math.sin(Math.PI * t) * TILT }
  }

  // 심는 수는 턱에 부딪혀 기울었다가 앞 절반 안에 돌아오는 각도, 그 반동에 떨어지는 씨앗
  // 바람이 분 수에서 심는 수의 몫은 바람 전까지, 그동안은 심은 칸
  const planted = events.find((e) => e.type === 'planted')
  if (planted?.type === 'planted') {
    const own = wind === null ? t : wind.from > 0 ? clamp01(elapsed / wind.from) : 1
    const bump = clamp01(own / PLANT_SEED.bump)
    const at = wind === null ? still : { ...still, ...hold, cell: hold, level: startLevel }
    return { ...at, direction: planted.direction, angle: Math.sin(Math.PI * bump) * TILT }
  }

  return held
}

// 눈에 들킨 수, 들킬 때까지 내 이동과 튕겨 나오는 길과 그 뒤 폭발에 밀리는 길
const thrownFrame = (
  prev: GameState,
  game: GameState,
  events: GameEvent[],
  thrown: Throw,
  now: number,
  chain: Chain,
): CubeFrame => {
  const { event, own, rest, from, to } = thrown
  if (now < from) {
    const inside = { ...game, player: event.from, heights: prev.heights }
    return playerFrame(prev, inside, own, clamp01(now / durationOf(own)), { ...chain, out: false })
  }
  if (now < to) {
    const direction = directionBetween(event.from, event.to)
    return { ...thrownCube(prev, game, thrown, now), direction, squash: 0, fade: 1 }
  }
  const since = restSeconds(events, thrown, now)
  return playerFrame({ ...prev, player: event.to }, game, rest, clamp01(since / durationOf(rest)))
}

export const playerFrame = (
  prev: GameState | null,
  game: GameState,
  events: GameEvent[],
  t: number,
  chain: Chain = NO_CHAIN,
): CubeFrame => {
  const thrown = prev && t < 1 ? throwOf(events) : null
  if (prev && thrown)
    return thrownFrame(prev, game, events, thrown, elapsedAt(events, NO_SWAMP, t), chain)

  const frame = pathFrame(prev, game, events, t, chain)
  // 밝아질 때 다리 위에서 오르기 전 칸으로 미끄러지는 자리
  const back = events.find((e) => e.type === 'returned')
  if (back?.type === 'returned' && prev) {
    const swamp = swampTime(prev, game)
    const p = smooth(shadowProgress(t * durationOf(events, swamp), moveSeconds(events, swamp)))
    if (p > 0) {
      const x = lerp(back.from.x, back.to.x, p)
      const y = lerp(back.from.y, back.to.y, p)
      return { ...frame, x, y, cell: p < 0.5 ? back.from : back.to }
    }
  }
  const warped = events.find((e) => e.type === 'warped')
  // 큐브가 제 길을 다 가고 선 칸, 발판이면 이어서 실려 가는 자리
  const rest =
    warped?.type === 'warped' ? warped.to : (playerPath(events).at(-1)?.to ?? prev?.player ?? null)
  const carry = prev && t < 1 ? carryOf(events, rest) : null
  if (carry === null) return frame

  const p = tramProgress(events, t, swampTime(prev, game))
  const shift = carriedBy(carry, p)

  return {
    ...frame,
    x: frame.x + shift.x,
    y: frame.y + shift.y,
    cell: p <= 0 ? frame.cell : slidingCell(carry.from, carry.to, p),
    last: p <= 0 ? frame.last : false,
  }
}

// 미끄러지는 큐브가 늘어나는 축, 화면에서는 아이소메트릭 대각선
export const SLIDE_DEG = (Math.atan2(TILE.height / 2, TILE.width / 2) * 180) / Math.PI
const SQUASH_ALONG = 0.24
const SQUASH_ACROSS = 0.16

// (cx, cy)를 고정한 채 deg 축으로 늘이고 직각 방향으로 누르는 변형
export const squashTransform = (cx: number, cy: number, deg: number, squash: number) => {
  const scale = `scale(${1 + squash * SQUASH_ALONG} ${1 - squash * SQUASH_ACROSS})`
  const pivot = `translate(${cx} ${cy})`
  return `${pivot} rotate(${deg}) ${scale} rotate(${-deg}) translate(${-cx} ${-cy})`
}
