import { CUBE_HEAT, type Lane, cubeHeatBands, floatShownAt, rollingCubeFaces } from '../view'
import { barScene } from './barFrame'
import { boxFramesOf, movingBox, shovedFrame } from './boxFrame'
import { bowlLift, brazierScene } from './brazierFrame'
import {
  carriedBaseOf,
  carriedOpacityOf,
  carriedTilt,
  ladderTilt,
  pickUpProgress,
  rollingTilt,
} from './carryFrame'
import { barClip, crackClip, crackPhases, crackProgress, crackWears, standSink } from './crackFrame'
import { SLIDE_DEG, playerFrame, squashTransform } from './cubeFrame'
import { type Chain, easeOut, smooth } from './curveFrame'
import { eyeScene, thrownView } from './eyeFrame'
import { beforeShove } from './eyeTimeFrame'
import { laidHeights, landingKeys } from './fillFrame'
import { fireScene } from './fireFrame'
import { lockRect, stepRects } from './guideFrame'
import { hookScene } from './hookFrame'
import { ladderSeats } from './hookLadderFrame'
import { dragFade, pulledFrames } from './hookTimeFrame'
import { slideChain } from './iceFrame'
import {
  iceCovers,
  iceCoversAt,
  icePhase,
  iceSink,
  laneShown,
  restartStones,
  stoneFrames,
  thawingBoxes,
} from './iceStoneFrame'
import { kegLookOf, kegScene, movingKeg } from './kegFrame'
import { mushroomFrames } from './mushroomFrame'
import { boxPath, cellsOf, has, hopCells, playerPath, same, totalSeconds } from './pathFrame'
import { elapsedAt, shakeProgress, stepProgress } from './progressFrame'
import { landedGlow, restartDrop } from './restartFrame'
import { plantTiltOf, plantedSeedAt, plantingSeed, seedFrames } from './seedFrame'
import { cubeTint, movingSkulls, skullScene } from './skullFrame'
import { fadeLanes, sluiceScene, tapFronts } from './sluiceFrame'
import { boxSink, swampFrame } from './swampFrame'
import { ridePhase } from './switchFrame'
import { moorLooks, ropeMaskArea, tetherFrames } from './tetherFrame'
import {
  type SwampTime,
  barShoveOf,
  blastMove,
  cubeArrive,
  hookShotOf,
  playerSegments,
  pullStart,
  shoveOf,
  throwOf,
} from './timeFrame'
import { trailScene } from './trailFrame'
import {
  behindCube,
  frontOf,
  nextRailsOf,
  slideFront,
  tramBeside,
  tramFramesOf,
  tramProgress,
} from './tramFrame'
import { vineFrames } from './vineFrame'
import { rippleOf } from './waterFrame'
import { leanOf, pulledBeside, whirlFrames } from './whirlpoolFrame'
import { ownProgress } from './windFrame'
import { TILE, toScreen } from '@/game/iso'
import { fadedCells, occludingCells } from '@/game/occlusion'
import { isDark, standHeight } from '@/game/rules'
import type { GameEvent, GameState, Guide, Point, Tram } from '@/game/types'

interface SceneView {
  game: GameState
  prevGame: GameState | null
  events: GameEvent[]
  prevEvents: GameEvent[]
  t: number
  chain: Chain
  restarting: boolean
  swampSeconds: SwampTime
  trams: Tram[]
  filled: Point[]
  lanes: Map<string, Lane>
  guideCell?: Point
  guide?: Guide
  guideNight?: GameState | null
  guideFrom?: GameState | null
}

// 그 순간 판 전체의 연출 값
// 사다리를 타는 수에 큐브 바닥 불빛을 남기는 몫, 처음과 끝 10%에서만 바뀌고 그 사이는 0
// 오르는 동안 바닥 불빛이 큐브를 따라 벽면에 떠 붉게 번졌음(21-3 54수)
const climbGlow = (events: GameEvent[], t: number, moving: boolean) =>
  moving && events.some((e) => e.type === 'climbed') ? Math.max(0, 1 - t * 10, (t - 0.9) * 10) : 1

export const sceneFrame = ({
  game,
  prevGame,
  events,
  prevEvents,
  t,
  chain: linked,
  restarting,
  swampSeconds,
  trams,
  filled,
  lanes,
  guideCell,
  guide,
  guideNight,
  guideFrom,
}: SceneView) => {
  const moving = t < 1 && prevGame !== null
  const before = moving ? prevGame : game
  const dropping = restarting && t < 1
  const shot = moving && !dropping ? hookShotOf(events) : null
  const thrown = moving && !dropping ? throwOf(events) : null
  // 갈고리가 나간 수와 튕겨 나온 수는 큐브가 멈춰 서서 끝나 앞뒤 수와 이어 붙이기 제외
  const chain = {
    in: linked.in && hookShotOf(prevEvents) === null && throwOf(prevEvents) === null,
    out: linked.out && shot === null && thrown === null,
  }

  const { stage, heights, boxes } = game
  // 재시작은 처음 자리에 새로 내려앉는 것이라 넘기지 않는 앞 상태
  const cube = playerFrame(dropping ? null : prevGame, game, events, t, chain)
  const sluice = sluiceScene({
    before,
    game,
    events,
    t,
    swamp: swampSeconds,
    moving,
    dropping,
    lanes,
  })
  const cubeCell = { x: Math.round(cube.x), y: Math.round(cube.y) }
  const whirl = whirlFrames({
    before,
    game,
    events,
    t,
    swamp: swampSeconds,
    moving,
    dropping,
    waterAt: sluice.waterAt,
  })
  // 마개 상자는 떠오르지 않고 빨려 드는 whirl 몫
  const moved = whirl.plugging ? null : movingBox(prevGame, game, events, t, chain)
  // 밀어 띄운 상자가 끌려가기 시작하면 끌린 배 그림 몫
  const handed =
    moved !== null &&
    events.some(
      (e) =>
        e.type === 'pulled' &&
        same(e.from, moved.to) &&
        elapsedAt(events, swampSeconds, t) >= pullStart(events),
    )
  const box = handed ? null : moved
  const sunk = swampFrame(dropping ? null : prevGame, game, events, t)
  const sinkingBox = boxSink(events, swampSeconds, t)
  const ripple = moving && !whirl.plugging ? rippleOf(events, t, swampSeconds) : null
  const pickedUp = moving ? events.find((e) => e.type === 'pickedUp') : undefined
  const placed = moving ? events.find((e) => e.type === 'placed') : undefined

  const seedFrame = seedFrames(moving ? before : null, game, events, t, swampSeconds, dropping)
  // 솟는 씨앗 칸은 그 순간 높이로 재는 가림, 다 솟기 전 앞 칸은 흐리기 제외
  const shown = heights.map((row, y) =>
    row.map((h, x) => {
      const frame = seedFrame.get(`${x}-${y}`)
      return frame ? Math.round(frame.level) : h
    }),
  )
  // 가림 처리도 지금 그려지는 자리 기준, 순간이동으로 가라앉는 큐브가 벽에 묻히는 탓
  // 미끄러지는 수는 큐브보다 두 칸 앞까지 미리, 지나온 칸은 수가 끝날 때까지 흐린 앞 칸
  // 한 칸 미끄러지는 0.14초가 흐려지는 0.32초보다 짧은 탓
  const slid = moving
    ? playerPath(events)
        .filter((e) => e.type === 'slid')
        .flatMap((e) => {
          const dx = Math.sign(e.to.x - e.from.x)
          const dy = Math.sign(e.to.y - e.from.y)
          const gone = (cube.x - e.from.x) * dx + (cube.y - e.from.y) * dy
          return Array.from({ length: cellsOf(e) + 1 }, (_, i) => i)
            .filter((i) => i <= gone + 2)
            .map((i) => ({ x: e.from.x + dx * i, y: e.from.y + dy * i }))
        })
    : []
  // 버섯으로 나는 동안은 출발 칸 기준 가림, 다 내려앉은 뒤 도착 칸 기준
  const flight = moving
    ? playerPath(events).find(
        (e) =>
          hopCells(e) > 0 &&
          (cube.x - e.from.x) * (cube.x - e.to.x) <= 0 &&
          (cube.y - e.from.y) * (cube.y - e.to.y) <= 0 &&
          !(cube.x === e.to.x && cube.y === e.to.y),
      )
    : undefined
  // 버섯으로 나는 상자는 내려앉기 전까지 떠나기 전 자리 기준 가림
  const boxFlying = box !== null && boxPath(events).some((e) => hopCells(e) > 0)
  const drag = dragFade(shot, elapsedAt(events, swampSeconds, t), before)
  const fadeGame = { ...game, ...(boxFlying && { boxes: before.boxes }), ...drag.lists }
  const landing = boxFlying ? [box.to, ...drag.to] : drag.to
  const fadeFilled = filled.filter((p) => !has(landing, p))
  const faded = [
    ...(flight
      ? fadedCells(shown, flight.from, standHeight(before, flight.from), fadeGame, fadeFilled)
      : fadedCells(shown, cubeCell, Math.round(cube.level), fadeGame, fadeFilled)),
    ...slid.flatMap((p) => occludingCells(shown, p, Math.round(cube.level), boxes)),
  ]

  const vineFrame = vineFrames(moving ? before : null, game, events, t, swampSeconds, dropping)

  const cubeDrop = dropping ? restartDrop(t, 0, boxes.length, game.stones.length) : null
  const tramPhase = moving ? tramProgress(events, t, swampSeconds) : 1
  const tramFrames = behindCube(
    tramFramesOf({ trams, before, game, tramPhase, fade: cubeDrop?.opacity ?? 1 }),
    cube.cell,
  )
  const nextRails = nextRailsOf(tramFrames)

  const cubeLevel = cube.level + (cubeDrop?.lift ?? 0)
  const cubeScreen = toScreen({ x: cube.x, y: cube.y }, cubeLevel)
  // 칸 윗면보다 반 층 위인 큐브 가운데
  const cubeSquash =
    cube.squash > 0
      ? squashTransform(
          cubeScreen.x,
          cubeScreen.y - TILE.layer / 2,
          cube.direction === 'up' || cube.direction === 'down' ? -SLIDE_DEG : SLIDE_DEG,
          cube.squash,
        )
      : ''
  // 한 수 안에서 일어나는 변화의 진행도, 씨앗이 솟는 수는 이동 몫이 먼저 끝나는 탓
  const stepT = moving ? stepProgress(events, t, swampSeconds) : 1
  // 놓는 사다리는 바람이 불기 전에 다 놓이는 진행도
  const ownT = moving ? ownProgress(events, t, swampSeconds) : 1
  // 사다리가 손으로 옮겨지기 시작하는 때, 큐브가 그 칸에 닿은 때
  const pickUpPhase = moving ? pickUpProgress(events, t, swampSeconds) : 1
  const carriedOpacity = carriedOpacityOf({ pickedUp, placed, game, pickUpPhase, ownT })
  const carried = game.carrying ?? before.carrying
  const progress = moving ? t : 1
  // 소용돌이 앞 흔들리는 배에 탄 큐브의 쏠림, 오르는 수에 차오르고 저어 떠나는 수에 배와 같이 풀림
  const leanAt = (state: GameState) =>
    leanOf(sluice.lanes.get(`${state.player.x}-${state.player.y}`), state, state.player, whirl)
  const riding = leanAt(game)
  const left = moving && !same(before.player, game.player) ? leanAt(before) : null
  const boarding = moving && riding !== null && !same(before.player, game.player)
  const cubeLean = riding
    ? { toward: riding, amp: boarding ? smooth(progress) : 1 }
    : left
      ? { toward: left, amp: 1 - smooth(progress) }
      : null
  const rowed = events.some((e) => e.type === 'rowed' && same(e.from, before.player))
  const rowLean = left && rowed ? cubeLean : null

  const crackPhase = !moving ? 1 : restarting ? easeOut(t) : crackProgress(events, t, swampSeconds)
  const phaseAt = moving && !restarting ? crackPhases(events, t, swampSeconds) : undefined
  const shaking = phaseAt
    ? events.flatMap((e) => (e.type === 'cracked' && e.worn ? [e.at] : []))
    : []
  const shakePhase = (p: Point) => shakeProgress(events, t, swampSeconds, p)
  const wearAt = phaseAt && crackWears(events, t, swampSeconds)
  const crackView = { game, before, crackPhase, phaseAt, wearAt, shaking, shakePhase }
  const fire = fireScene({
    before,
    game,
    events,
    moving,
    dropping,
    t,
    elapsed: moving ? elapsedAt(events, swampSeconds, t) : 0,
    segments: playerSegments(events),
    tail: swampSeconds.tail,
    stepT,
  })
  const trail = trailScene({ before, game, events, prevEvents, moving, dropping, t, stepT })
  const brazier = brazierScene({
    before,
    game,
    events,
    moving,
    dropping,
    t,
    stepT,
    spread: fire.spread,
    elapsed: fire.elapsed,
  })

  const hook =
    shot &&
    hookScene({
      shot,
      now: fire.elapsed,
      stage,
      heights: laidHeights(before.heights, heights, events),
      sinkAt: (x, y) => standSink(crackView, x, y),
    })
  const shoved = thrown && shovedFrame(before, game, events, fire.elapsed, t)
  // 큐브가 바로 밀지 않아 따로 움직이는 것, 같은 수에 밀리는 동안은 미는 연출 몫
  const pulledOf = (kind: 'box' | 'keg', pushed: { to: Point } | null) => [
    ...(hook
      ? pulledFrames(hook, kind).filter((frame) => !(pushed && same(pushed.to, frame.from)))
      : []),
    ...(shoved?.kind === kind ? [shoved] : []),
  ]

  const keg = kegScene({
    before,
    game,
    events,
    moving,
    dropping,
    t,
    stepT,
    elapsed: fire.elapsed,
    move: blastMove(events, swampSeconds) - swampSeconds.lead,
    drags: hook?.drags,
    shove: thrown && shoveOf(events),
  })
  const pushedKeg = movingKeg(keg, slideChain(events, chain))
  const kegFront =
    pushedKeg &&
    (pushedKeg.event.type === 'slid' && cellsOf(pushedKeg.event) > 1
      ? slideFront(pushedKeg.event, pushedKeg.gone * cellsOf(pushedKeg.event))
      : frontOf(pushedKeg.event.from, pushedKeg.event.to))
  const kegFrames = [
    ...(pushedKeg && kegFront
      ? [
          {
            ...pushedKeg,
            lift: 0,
            dragged: null,
            from: pushedKeg.event.from,
            // 앞쪽 높은 칸에서 뒤 칸으로 떨어지는 동안은 뒤 칸 순서, 떠난 칸 턱에 가리는 화약통
            cell:
              pushedKeg.sunk && same(kegFront, pushedKeg.event.from)
                ? pushedKeg.event.to
                : kegFront,
          },
        ]
      : []),
    ...pulledOf('keg', pushedKeg).map((frame) => ({
      ...frame,
      dragged: { x: frame.x, y: frame.y, level: frame.level },
      look: { ...kegLookOf(keg, frame.to), on: true },
    })),
  ].map(({ x, y, level, lift, dragged, to, from, look, cell }) => {
    const screen = toScreen({ x, y }, level)
    return {
      x: screen.x,
      y: screen.y + standSink(crackView, x, y) - lift,
      clip: crackClip(crackView, before.heights, x, y),
      to,
      from,
      grid: { x, y }, // 어둠 덮개 세기를 고르는 지금 자리(칸 좌표)
      level,
      dragged,
      look,
      cell,
    }
  })

  const skull = skullScene({
    before,
    game,
    events,
    moving,
    dropping,
    t,
    elapsed: fire.elapsed,
    arrive: moving && game.skulls.length > 0 ? cubeArrive(events) : 0,
    thrown,
    hook: shot,
    ride: (p) => ridePhase(game, events, p, t, swampSeconds),
  })
  const skullFrames = movingSkulls(skull).map((frame) => {
    const front = frontOf(frame.from, frame.to)
    const screen = toScreen({ x: frame.x, y: frame.y }, frame.level)
    return {
      x: screen.x,
      y: screen.y + standSink(crackView, frame.x, frame.y),
      clip: crackClip(crackView, before.heights, frame.x, frame.y),
      to: frame.to,
      from: frame.from,
      grid: { x: frame.x, y: frame.y }, // 어둠 세기를 고르는 지금 자리(칸 좌표)
      level: frame.level,
      fromLevel: frame.fromLevel,
      toLevel: frame.toLevel,
      dragged: frame.cell ? { x: frame.x, y: frame.y, level: frame.level } : null,
      ground: frame.ground,
      pushed: frame.pushed,
      boss: frame.boss,
      look: frame.look,
      // 앞쪽 높은 칸에서 뒤 칸으로 떨어지는 동안은 뒤 칸 순서, 떠난 칸 턱에 가리는 해골
      // 앞쪽 높은 칸으로 오르는 동안은 윗면에 닿을 때까지 뒤 칸 순서, 도착 칸 옆면에 가리는 해골
      // 앞쪽 문이 다 내려가기를 기다리는 동안도 뒤 칸 순서, 높은 문에 가리는 해골
      cell:
        frame.cell ??
        (frame.sunk && same(front, frame.from)
          ? frame.to
          : (frame.low || frame.waiting) && same(front, frame.to)
            ? frame.from
            : front),
    }
  })

  // 돌이 밀리고 끌리고 녹는 동안 얼고 녹는 칸, 그 위에 선 큐브가 얼음 판 높이로 내려앉는 거리
  const iceT = moving ? icePhase(events, t, swampSeconds) : 1
  const covers = moving
    ? iceCoversAt(before, game, events, t, swampSeconds)
    : iceCovers(game, game, 1)
  const iceStone = {
    covers,
    stones: dropping
      ? restartStones(game, t)
      : stoneFrames({
          prev: prevGame,
          game,
          events,
          t,
          swamp: swampSeconds,
          waterAt: sluice.waterAt,
          sinkAt: (x, y) => standSink(crackView, x, y),
          clipAt: (x, y) => crackClip(crackView, before.heights, x, y),
        }),
    thawing: moving ? thawingBoxes(before, game, iceT) : [],
    lanes: fadeLanes(laneShown(sluice.lanes, before, game, iceT), sluice.laneFade),
  }

  const leaving = { x: Math.floor(cube.x), y: Math.floor(cube.y) }
  // 내려앉은 칸에서 앞으로 떠나는 큐브, 그 칸을 가리던 발판 뒤 순서 유지
  const sunkLeaving =
    (cube.direction === 'right' || cube.direction === 'down') &&
    standSink(crackView, leaving.x, leaving.y) > 0
      ? leaving
      : null
  const cubeSink =
    standSink(crackView, cube.x, cube.y) +
    iceSink(covers, game, cube.x, cube.y) -
    bowlLift(stage, cube.x, cube.y)
  const barShove = thrown && barShoveOf(events)
  const bar = barScene({
    before,
    game,
    events,
    prevEvents,
    moving,
    dropping,
    t,
    elapsed: fire.elapsed,
    chain: slideChain(events, chain),
    ashed: fire.ashed,
    keg,
    stepT,
    ride: (p) => ridePhase(game, events, p, t, swampSeconds),
    cube,
    sinkAt: (x, y) => standSink(crackView, x, y),
    hook: shot,
    shove: barShove && { from: barShove.from, state: beforeShove(before, game, events)! },
  })
  const cubeFaces = rollingCubeFaces(
    cube.x,
    cube.y,
    cubeLevel,
    cube.direction,
    cube.angle,
    bar.roll,
  )
  const { glow } = brazier
  const cubeHeat =
    glow.strength > 0
      ? cubeHeatBands(
          cube.x,
          cube.y,
          cubeLevel,
          cube.direction,
          cube.angle,
          CUBE_HEAT.band * glow.height,
        )
      : []
  const carriedBase = carriedBaseOf(cubeScreen, cubeSink, cube)
  const rolling = rollingTilt(cube, chain)
  const bump = carriedTilt({ events, moving, t, swampSeconds, cube, rolling })
  const ladderBump = ladderTilt(bump)
  const planting = moving ? plantingSeed(events, t, swampSeconds) : null
  const plantedSeed = plantedSeedAt({ planting, cubeScreen, cubeSink, cube })
  const plantTilt = plantTiltOf(planting, cube)
  const caps = mushroomFrames(dropping ? null : prevGame, game, events, t, chain).map((cap) =>
    // 재시작하며 다시 펴는 시든 버섯
    dropping && prevGame && !has(prevGame.mushrooms, cap.cell) && has(game.mushrooms, cap.cell)
      ? { ...cap, wither: 1 - smooth(t) }
      : cap,
  )
  const iceDrop = box ? iceSink(covers, game, box.x, box.y) : 0
  const bowl = box ? bowlLift(stage, box.x, box.y) : 0
  const boxFrames = boxFramesOf({
    box,
    pulled: pulledOf('box', box),
    sinkingBox,
    tramFrames,
    boxes,
    crackView,
    heights: before.heights,
    iceDrop,
    bowl,
    floated: events.some((e) => e.type === 'pushed' && e.result === 'floated'),
  })
  const boxShown = box ? floatShownAt(stage, box, sluice.waterAt) : null
  const tethers = tetherFrames({ prev: moving ? prevGame : null, game, box, t, dropping })
  const moor = moorLooks(stage, tethers)
  const guides =
    guide && guideCell
      ? stepRects(guideNight ?? game, guide, guideCell, {
          x: cubeScreen.x,
          y: cubeScreen.y + cubeSink - cube.lift,
        })
      : []
  const lockGuide = guideCell && stage.rules?.lock ? lockRect(game) : null
  const still = (list: Point[], moved: Point[]) =>
    list.filter((p) => !has(moved, p)).map((p) => ({ ...p, cell: p }))
  const taps = tapFronts(stage, [
    { x: cube.x, y: cube.y, cell: cube.cell },
    ...(box ? [{ x: box.x, y: box.y, cell: box.cell }] : []),
    ...still(game.boxes, box ? [box.to] : []),
    ...still(
      game.stones,
      iceStone.stones.map((s) => s.to),
    ),
  ])

  // 집에 드는 때, 큐브가 닿자마자 남은 연출은 클리어 카드 뒤에서 이어짐, 집 칸이 잠기거나 드러나는 수는 예외
  const flood = events.find((e) => e.type === 'sluice')
  const early = flood?.type !== 'sluice' || !flood.cells.some((p) => same(p, stage.goal))
  const home =
    game.cleared &&
    (!moving ||
      (early &&
        elapsedAt(events, swampSeconds, t) >=
          (thrown?.to ?? totalSeconds(playerSegments(events))) + swampSeconds.tail))

  return {
    moving,
    home,
    before,
    dropping,
    progress,
    stepT,
    ownT,
    pickUpPhase,
    crackPhase,
    tramPhase,
    // 같은 깊이 옆 칸으로 끌려가는 배와 돌이 큐브 아래를 덮지 않는 순서
    cube:
      pulledBeside([...whirl.boxes, ...iceStone.stones.filter((s) => s.pulled)], cube.cell) ||
      tramBeside(tramFrames, cube.cell, sunkLeaving)
        ? { ...cube, last: true }
        : cube,
    cubeCell,
    view: thrown ? thrownView(before, game, t) : cube,
    cubeLean,
    rowLean,
    cubeDrop,
    cubePool: (game.stage.rules?.trail ? landedGlow(cubeDrop) : 1) * climbGlow(events, t, moving),
    cubeLevel,
    cubeScreen,
    cubeSquash,
    cubeSink,
    cubeClip: crackClip(crackView, before.heights, cube.x, cube.y),
    // 막대 남는 영역은 멈춘 자리 기준이라 도는 수에는 제외
    barClipAt: (p: Point) =>
      moving &&
      events.some((e) => (e.type === 'barPushed' || e.type === 'barShoved') && e.pivot !== null)
        ? null
        : barClip(crackView, before.heights, game.bars, p),
    cubeFaces,
    cubeHeat,
    pickedUp,
    placed,
    pulledTo: ladderSeats(hook),
    carried,
    carriedOpacity,
    carriedBase,
    bump,
    ladderBump,
    plantedSeed,
    plantTilt,
    box,
    boxFrames,
    boxShown,
    sinkingBox,
    sunk,
    ripple,
    tethers,
    ropeMask: ropeMaskArea(cube, tethers),
    moor,
    whirl,
    iceStone,
    lanes: sluice.lanes,
    sluice,
    crackView,
    fire,
    trail,
    brazier,
    keg,
    kegFrames,
    hook,
    landing: landingKeys({ pushed: box, boxShoved: shoved }, events),
    hooks: stage.entities.filter((e) => e.type === 'hook'),
    eye: eyeScene({
      before,
      game,
      events,
      moving,
      dropping,
      t,
      elapsed: fire.elapsed,
      guide,
      guideNight,
      guideFrom,
    }),
    skull,
    skullFrames,
    cubeTint: game.skulls.length > 0 ? cubeTint(skull) : 0,
    bar,
    seedFrame,
    // 어둠에서는 큐브 아랫부분만 가리는 앞 칸은 반투명하게 하지 않음, 빛이 안 닿아 까만 벽이 반투명해지면 짙은 유리 상자가 떠 보였음(21-3 36수)
    // 큐브를 통째로 가리는 높은 칸(두 층 이상 위)만 반투명으로 남겨 큐브를 놓치지 않음
    faded: isDark(guideNight ?? game)
      ? faded.filter(
          (c) =>
            c.x >= cubeCell.x &&
            c.y >= cubeCell.y &&
            (shown[c.y]?.[c.x] ?? -1) >=
              Math.round(cube.level) + (c.x - cubeCell.x) + (c.y - cubeCell.y) + 1,
        )
      : faded,
    vineFrame,
    tramFrames,
    nextRails,
    caps,
    guides,
    lockGuide,
    taps,
  }
}
