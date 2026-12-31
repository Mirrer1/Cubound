import { BOX_SINK } from '../view'
import { shoveClock } from './barFrame'
import { type CrackView, crackClip, standSink } from './crackFrame'
import { type Chain, NO_CHAIN, clamp01, easeIn, lerp, smooth } from './curveFrame'
import { shoveSpot, swerveGone } from './eyeTimeFrame'
import { slideChain } from './iceFrame'
import { hopCell, hopClear, hopLevel, hopLift, hopProgress } from './mushroomFrame'
import {
  type PathEvent,
  boxPath,
  cellsOf,
  fallPhase,
  has,
  hopCells,
  hopSpan,
  same,
  segmentsOf,
  stepAt,
  totalSeconds,
} from './pathFrame'
import { elapsedAt } from './progressFrame'
import { seedLift } from './seedFrame'
import { type BoxSinkFrame, boxSink, swampTime } from './swampFrame'
import { ridePhase } from './switchFrame'
import { NO_SWAMP, shoveOf, throwOf } from './timeFrame'
import { carriedBy, carryOf, frontOf, slideFront, slidingCell, tramProgress } from './tramFrame'
import { floatGone, floatLevel } from './waterFrame'
import { TILE, toScreen } from '@/game/iso'
import { standHeight, waterLevel } from '@/game/rules'
import type { GameEvent, GameState, Point } from '@/game/types'

export interface BoxFrame {
  x: number
  y: number
  level: number
  to: Point
  cell: Point
  lift: number // 버섯에 튕겨 떠오른 화면 거리
}

// 튕겨 간 상자가 마지막 갓에서 떠나 앉는 도착 칸 높이
const boxLevelAfter = (prev: GameState, level: number, event: PathEvent) => {
  if (event.type !== 'pushed') return level
  if (event.result === 'floated') return waterLevel(prev, event.to) - 1
  const hopped = hopCells(event) > 0
  const dx = Math.sign(event.to.x - event.from.x)
  const dy = Math.sign(event.to.y - event.from.y)
  const launch = hopped ? prev.heights[event.to.y - dy * 2][event.to.x - dx * 2] : level
  return event.result === 'filled'
    ? launch - 1
    : event.result === 'fell' || hopped
      ? prev.heights[event.to.y][event.to.x]
      : level
}

export const movingBox = (
  prev: GameState | null,
  game: GameState,
  events: GameEvent[],
  t: number,
  chain: Chain = NO_CHAIN,
): BoxFrame | null => {
  const path = boxPath(events)
  const segments = segmentsOf(path)
  const swamp = swampTime(prev, game)
  // 상자가 제자리에 앉으면 바로 드러나는 메운 바닥, 큐브는 그 뒤에 그 칸으로 이동
  const elapsed = shoveClock(events, elapsedAt(events, swamp, t))
  const carry = carryOf(events, path.at(-1)?.to ?? null)
  const ride = carry === null ? 0 : tramProgress(events, t, swamp)
  const settled = elapsed >= totalSeconds(segments) && (carry === null || ride >= 1)
  // 늪에 밀려 들어간 상자는 다 잠길 때까지 밀기가 끝난 자리
  const sinking = boxSink(events, swamp, t)
  if (!prev || (settled && (sinking === null || sinking.deep >= 1))) return null

  const step = stepAt(segments, elapsed, slideChain(events, chain))
  if (!step) return null

  const { event, index, p } = step
  const to = carry ? carry.to : path[path.length - 1].to
  // 발판이나 올라간 승강 발판 위 상자의 출발 높이는 딛고 선 높이
  const start = standHeight(prev, path[0].from) - 1
  const fromLevel = path
    .slice(0, index)
    .reduce((level, passed) => boxLevelAfter(prev, level, passed), start)
  const toLevel = boxLevelAfter(prev, fromLevel, event)
  const cells = cellsOf(event)
  const hopped = hopCells(event) > 0
  const floated = !hopped && event.type === 'pushed' && event.result === 'floated'
  const phase = fallPhase(event, p, 0.6)
  const gone = hopped ? hopProgress(cells, p) : floated ? floatGone(p) : phase.gone
  // 구덩이를 메우는 상자는 반쯤 가서부터 부드럽게 하강, 떨어지는 상자는 끝에서 가속
  // 버섯으로 튀는 상자는 큐브처럼 딛는 갓마다 그 칸 높이, 구덩이를 메우면 사이 벽을 다 넘은 마지막 반 칸에서 한 층 하강
  const filling = event.type === 'pushed' && event.result === 'filled'
  const landing = clamp01((gone * cells - cells + 0.5) / 0.5)
  const level = hopped
    ? hopLevel(prev, event, cells, fromLevel, filling ? toLevel + 1 : toLevel, gone * cells) -
      (filling ? smooth(landing) : 0)
    : floated
      ? floatLevel(fromLevel, toLevel, p)
      : event.type === 'slid' || (filling && p < 0.5)
        ? fromLevel
        : lerp(fromLevel, toLevel, filling ? smooth((p - 0.5) / 0.5) : easeIn(phase.fall))
  // 상자가 앉을 높이는 도착 칸에 서는 높이에서 한 층을 뺀 값, 발판이 오르내린 몫 포함
  const endLevel = path.reduce((level, passed) => boxLevelAfter(prev, level, passed), start)
  // 상자가 자리에 앉은 뒤 칸과 같이 오르는 씨앗이 솟는 몫
  const pulledAway = events.some((e) => e.type === 'pulled' && same(e.from, to))
  const burned = events.some((e) => e.type === 'boxBurned')
  // 늪에 잠기는 상자는 잠기는 연출 몫, 판에서 빠진 상자 자리를 미리 따라 내려가지 않음
  const sank = sinking !== null && same(sinking.at, to)
  const riding =
    pulledAway || burned || sank
      ? 0
      : (standHeight(game, to) - 1 - seedLift(events, to, 'box') - endLevel) *
        ridePhase(game, events, to, t, swamp)
  const shift = carry ? carriedBy(carry, ride) : { x: 0, y: 0 }
  // 뒤쪽 낮은 칸으로 떨어지는 상자는 턱보다 낮아진 뒤 턱에 가리는 그 칸 순서
  const dropping =
    event.type === 'pushed' &&
    event.result === 'fell' &&
    same(frontOf(event.from, event.to), event.from)
  // 구덩이를 메우는 상자의 뜀 높이 기준, 메운 뒤 윗면이 닿는 땅 높이
  const lift = hopped
    ? hopLift(
        cells,
        hopSpan(cells) * p,
        0,
        hopClear(prev, event, cells, fromLevel, filling ? toLevel + 1 : toLevel),
      )
    : 0

  return {
    x: lerp(event.from.x, event.to.x, gone) + shift.x,
    y: lerp(event.from.y, event.to.y, gone) + shift.y,
    level: level + riding,
    lift,
    to,
    // 잠기는 상자는 진흙에 가려지는 멈춘 자리 칸
    cell:
      sinking && settled
        ? to
        : carry && ride > 0
          ? slidingCell(carry.from, carry.to, ride)
          : hopped
            ? hopCell(prev.heights, event, gone * cells, level + lift / TILE.layer).cell
            : event.type === 'slid' && cells > 1
              ? slideFront(event, gone * cells)
              : dropping && level < fromLevel
                ? event.to
                : frontOf(event.from, event.to),
  }
}

// 튕겨 나온 큐브에 밀리는 상자나 화약통, 밀리기 시작하기 전까지는 제자리
export const shovedFrame = (
  before: GameState,
  game: GameState,
  events: GameEvent[],
  now: number,
  t: number,
): (BoxFrame & { kind: 'box' | 'keg'; from: Point }) | null => {
  const shove = shoveOf(events)
  if (!shove || now >= shove.to) return null
  const { from, to } = shove.event
  const kind = shove.event.type === 'boxShoved' ? 'box' : 'keg'
  const thrown = throwOf(events)!
  const { swerve } = thrown
  const { gone, sunk } = {
    ...shoveSpot(shove.event, now - shove.from - (swerve?.late ?? 0)),
    ...(swerve && { gone: swerveGone(thrown, now) }),
  }
  // 상자는 큐브가 서는 윗면이 한 층 위
  const own = kind === 'box' ? 1 : 0
  const start = standHeight(before, from) - own
  const end = start - shoveSpot(shove.event, Infinity).sunk
  const level = start - sunk
  return {
    kind,
    x: lerp(from.x, to.x, gone),
    y: lerp(from.y, to.y, gone),
    level: level + (standHeight(game, to) - own - end) * ridePhase(game, events, to, t, NO_SWAMP),
    lift: 0,
    from,
    to,
    // 큐브가 날아오기 전에는 제 칸, 뒤쪽 칸으로 내려가면 턱에 가리는 그 칸 순서
    cell: now < thrown.last ? from : level < start ? to : frontOf(from, to),
  }
}

interface BoxView {
  box: BoxFrame | null
  pulled: BoxFrame[] // 갈고리에 걸리거나 튕겨 나온 큐브에 밀리는 상자
  sinkingBox: BoxSinkFrame | null
  tramFrames: { x: number; y: number; to: Point; cell: Point }[]
  boxes: Point[]
  crackView: CrackView
  heights: number[][] // 이동 전 칸 높이, 무너진 칸도 원래 높이로 보는 값
  iceDrop: number // 언 칸으로 밀려 가며 얼음 판 높이로 내려앉는 거리
  bowl: number // 화로 그릇 위로 오른 거리
  floated: boolean
}

// 칸과 따로 움직이는 밀리는 상자와 발판 위 상자의 화면 좌표
export const boxFramesOf = ({
  box,
  pulled,
  sinkingBox,
  tramFrames,
  boxes,
  crackView,
  heights,
  iceDrop,
  bowl,
  floated,
}: BoxView) => {
  const pushedScreen = box ? toScreen({ x: box.x, y: box.y }, box.level) : null
  return [
    ...(box && pushedScreen
      ? [
          {
            x: pushedScreen.x,
            // 늪에 밀려 들어간 상자는 멈춘 자리에서 진흙 아래로 하강
            y:
              pushedScreen.y -
              TILE.layer +
              standSink(crackView, box.x, box.y) +
              iceDrop -
              bowl -
              box.lift +
              (sinkingBox ? BOX_SINK * sinkingBox.deep : 0),
            to: box.to,
            cell: box.cell,
            clip: floated ? null : crackClip(crackView, heights, box.x, box.y),
            dragged: null,
          },
        ]
      : []),
    ...pulled.map((frame) => {
      const screen = toScreen({ x: frame.x, y: frame.y }, frame.level)
      return {
        x: screen.x,
        y: screen.y - TILE.layer + standSink(crackView, frame.x, frame.y) - frame.lift,
        to: frame.to,
        cell: frame.cell,
        clip: crackClip(crackView, heights, frame.x, frame.y),
        dragged: { x: frame.x, y: frame.y, level: frame.level },
      }
    }),
    // 발판과 한 몸이라 판 위에 얹어 그리는 발판 위 상자
    ...tramFrames
      .filter((frame) => has(boxes, frame.to) && !(box && same(box.to, frame.to)))
      .map((frame) => ({
        x: frame.x,
        y: frame.y - TILE.layer,
        to: frame.to,
        cell: frame.cell,
        clip: null,
        dragged: null,
      })),
  ]
}
