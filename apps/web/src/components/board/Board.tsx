import { AnimatePresence } from 'motion/react'
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useState } from 'react'

import { DarkBoard } from './BoardFire'
import BoardGlimpse from './BoardGlimpse'
import BoardSlot, { type SlotScene } from './BoardSlot'
import BoardTether from './BoardTether'
import {
  type NightHold,
  type Tram,
  barKeys,
  boardCells,
  bridgeLooks,
  cellLook,
  coversRope,
  drawOrderOf,
  filledCells,
  fillingCellKey,
  frontBoxCut,
  guideNearCube,
  hiddenGuide,
  isSlowDawn,
  nightHold,
  nightVeils,
  quietAmbient,
  railDirsOf,
  restartDuration,
  same,
  sceneFrame,
  sinkAt,
  slotFrame,
  slotOf,
  swampTime,
  vineLooks,
  waterAtOf,
} from './frame'
import {
  type AmbientKind,
  LEAN_LOOP,
  SIGHT_RAMPS,
  type ViewBox,
  ambientCells,
  ambientPlan,
  pullLanes,
} from './view'
import { TILE, blockFaces } from '@/game/iso'
import type { GameEvent, GameState, Guide, Point } from '@/game/types'
import { useAmbient } from '@/hooks/useAmbient'
import { useBoardAnimation } from '@/hooks/useBoardAnimation'
import { useBoardCamera } from '@/hooks/useBoardCamera'
import { useLoop } from '@/hooks/useLoop'
import { useNightFade, useNightTurning, useSteadyBeat } from '@/hooks/useNightFade'
import { cycleOf, parseStageId } from '@/stages'

// 게임 화면 묶음이 수마다 바꾸는 물려받는 값(어둠 바탕 전환 시간, 가이드 가림막 색), 판 안에서는 안 씀
// 판 첫 요소에서 고정해 그 값이 바뀔 때 판 요소 수천 개 스타일을 다시 계산하지 않게
const SCREEN_VARS = {
  '--night-seconds': 'initial',
  '--night-delay': 'initial',
  '--night-ease': 'initial',
  '--guide-scrim': 'initial',
  '--guide-wash': 'initial',
} as CSSProperties

interface BoardProps {
  game: GameState
  prevGame: GameState | null
  events: GameEvent[]
  prevEvents: GameEvent[]
  turn: number
  onAnimationEnd: () => void
  queued: number // 기다리는 입력 수
  chained: boolean // 앞 이동에서 바로 이어지는 이동
  restarting: boolean // 처음 자리로 내려앉는 연출 중
  guideCell?: Point // 가이드가 비추는 칸
  guide?: Guide // 지금 가이드 단계
  guideNight: GameState | null // 가이드가 지금 박자 대신 보여 주는 장면
  guideFrom: GameState | null // 가이드로 박자가 바뀌기 전 장면
  overview: boolean // 판 전체를 한 화면에 담는 보기
  middle: boolean // 폰 세로에서 확대와 전체 사이 중간 보기
  onShowsAll: (showsAll: boolean) => void // 평소 화면에 판 전체가 들어오는지 알림
  onHasMiddle: (hasMiddle: boolean) => void // 중간 보기가 따로 있는지 알림
}

const Board = ({
  game,
  prevGame,
  events,
  prevEvents,
  turn,
  onAnimationEnd,
  queued,
  chained,
  restarting,
  guideCell,
  guide,
  guideNight,
  guideFrom,
  overview,
  middle,
  onShowsAll,
  onHasMiddle,
}: BoardProps) => {
  const restartSeconds = restarting ? restartDuration(game.boxes.length, game.stones.length) : 0
  // 늪에 드나드는 이동은 뽑혀 나오고 가라앉는 만큼 긴 연출
  const swampSeconds = swampTime(restarting ? null : prevGame, game)
  const { t, chain } = useBoardAnimation(
    turn,
    events,
    onAnimationEnd,
    // 늦게 걷히는 어둠은 실제 시간이라 빨리 감기 제외, 덜 걷힌 채 잘리는 문제 방지
    isSlowDawn(game, events) ? 0 : queued,
    chained,
    restartSeconds,
    swampSeconds,
  )

  const { stage, heights } = game
  const trams = useMemo(
    () => stage.entities.filter((e): e is Tram => e.type === 'tram'),
    [stage.entities],
  )

  const filled = useMemo(
    () => filledCells(heights, stage.heights, stage.entities, game.vines),
    [heights, stage.heights, stage.entities, game.vines],
  )

  // 수위 판은 물 높이를 따라 바뀌는 물길
  const lanes = useMemo(() => pullLanes(stage, waterAtOf(game, game, 1)), [stage, game])

  const scene = sceneFrame({
    game,
    prevGame,
    events,
    prevEvents,
    t,
    chain,
    restarting,
    swampSeconds,
    trams,
    filled,
    lanes,
    guideCell,
    guide,
    guideNight,
    guideFrom,
  })
  const lookCell = guideCell && !guideNearCube(game, guideCell, scene.cube) ? guideCell : undefined
  // 카메라가 따라가는 지금 그려지는 자리, 순간이동은 나온 뒤
  const { ref, viewBox, showsAll, hasMiddle } = useBoardCamera(
    game,
    lookCell ?? { x: Math.round(scene.view.x), y: Math.round(scene.view.y) },
    overview,
    lookCell ? undefined : scene.view,
    middle,
  )
  const leanLoop = useLoop(LEAN_LOOP, 1600)

  const railDirs = useMemo(() => railDirsOf(trams), [trams])

  // 덩굴 뿌리와 길 칸, 구덩이로 그릴 칸을 가리는 용도, 그 순간의 모습은 vineFrame 몫
  const vines = useMemo(() => vineLooks(game), [game])

  // cells 메모의 의존성이라 함께 메모, 안 하면 React Compiler 검사가 cells 메모를 못 지키는 탓
  const fillingKeys = useMemo(
    () => [fillingCellKey(scene.box, events, vines), scene.hook?.filling].join(' '),
    [scene.hook, scene.box, events, vines],
  )

  const bridges = useMemo(() => bridgeLooks(stage), [stage])
  // 멈춘 판에서 정한 어둠 그림 상태, 붙인 그림은 다음 멈춤까지 유지
  const [rest, setRest] = useState<{ game: GameState; hold: NightHold } | null>(null)
  const guided = guideNight !== null || guideFrom !== null
  const kept = rest && rest.hold !== 'drop' ? 'keep' : undefined
  const still = rest?.game === game ? rest.hold : kept
  // 가이드로 걷히던 어둠이 툭 사라지지 않게 떼기만 제외, 1수 전에 미리 그린 빛 지도는 유지
  const hold = guided && still === 'drop' ? undefined : still
  // 판 칸 어둠 세기의 수 처음과 끝, 바탕 전환과 같은 시간
  const moveBeat = useMemo(
    () =>
      nightVeils(
        guideFrom ?? guideNight ?? prevGame,
        guideNight ?? game,
        guideNight || guideFrom ? [] : events,
      )?.field ?? null,
    [guideFrom, guideNight, prevGame, game, events],
  )
  const beat = useSteadyBeat(moveBeat)
  // 다리 막대가 걸친 구덩이 칸과 그림자 다리 칸, 그 위의 물건과 큐브를 그리는 자리
  const bareKeys = [barKeys(scene.bar), ...bridges.keys(), scene.hook?.bare].join(' ')
  const cells = useMemo(
    () => boardCells(heights, scene.before.heights, railDirs, vines, fillingKeys, bareKeys),
    [heights, scene.before.heights, railDirs, vines, fillingKeys, bareKeys],
  )

  const plan = useMemo(() => ambientPlan(stage, cycleOf(parseStageId(stage.id).world)), [stage])
  const pickAmbient = (kind: AmbientKind, round: number, slot: number, last: Point[]) =>
    [game, guideNight ?? game].some((g) => quietAmbient(g, kind))
      ? []
      : ambientCells(game, kind, round, slot, last, viewBox.split(' ').map(Number) as ViewBox)
  const ambient = useAmbient(stage.id, plan, pickAmbient)

  const lookOf = cellLook({
    stage,
    game,
    events,
    t,
    swampSeconds,
    fillingKeys,
    railDirs,
    scene,
    ambient,
  })
  const frame = slotFrame({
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
  })
  // 어둠 세기가 바뀌는 중인지 판 하나로 재서 칸 막에 넘김
  const turning = useNightTurning(beat)
  const guiding = guide !== undefined
  const want = nightHold(game, guiding)
  const settle =
    t >= 1 &&
    !turning &&
    guideNight === null &&
    (rest?.game !== game || rest.hold !== want) &&
    (want === 'lit' || (want !== null && (want === 'keep') === (frame.night === null)))
  const view: SlotScene = { ...frame, leanLoop, turning }
  const drawOrder = drawOrderOf(cells, scene, heights)
  const slots = drawOrder.map((cell) => slotOf(frame, cell))
  // 예고와 어둠 동안 그림자 다리를 땅과 상자 위에 그림
  const bridgesOnTop = frame.night !== null && (frame.night.bridge > 0 || frame.guideShift)
  // 다리 위로 다시 그릴 칸: 다리 칸(다리 위 상자, 큐브)과 큐브가 다리 곁 같은 깊이 이상에 있는 칸
  // 큐브 뒤나 옆의 다리는 큐브 모양만큼 비워 큐브를 덮지 않음, 큐브를 다리 위로 올리면 앞의 상자보다도 앞에 나와 보임
  const cubeCut = scene.cubeFaces.map((face) => `M${face.points}Z`).join(' ')
  const behindCube = (p: { x: number; y: number }) =>
    p.x + p.y <= scene.cube.cell.x + scene.cube.cell.y
  // 다리 밑면이 덮지 않을 옆 땅 칸 윗면들
  const slotAt = new Map(slots.map((slot) => [slot.cell.key, slot]))
  const underOf = (slot: (typeof slots)[number]) =>
    slot.bridge
      ? [-1, 0, 1]
          .flatMap((dy) =>
            [-1, 0, 1].map((dx) => slotAt.get(`${slot.cell.p.x + dx}-${slot.cell.p.y + dy}`)),
          )
          .flatMap((n) =>
            n && n !== slot && !n.cell.bare
              ? [`M${blockFaces(n.look.x, n.look.y, TILE.width, 0).top}Z`]
              : [],
          )
          .join(' ')
      : ''
  // 구덩이로 떨어지는 상자는 늘 맨 위에, 뒤 칸에 잘려 찌그러져 보이지 않고 모양 그대로 떨어짐
  const layered = bridgesOnTop || slots.some((slot) => slot.sinkingBox)
  const lifted = slots.map(
    (slot) => slot.sinkingBox || (bridgesOnTop && slot.cell.bare && slot.bridge !== undefined),
  )

  const sinkOf = (p: Point) => sinkAt(scene.crackView, p)
  // 다리와 다리 위로 다시 그리는 칸이 덮지 않을 곁 칸의 화면 앞쪽 상자 모양, 큐브 모양과 따로 자름
  const boxCuts = slots.map((slot) =>
    bridgesOnTop ? frontBoxCut(game, slot.cell.p, frame.boxCover, sinkOf) : '',
  )
  const boxClip = (i: number) => (boxCuts[i] ? `url(#box-cut-${drawOrder[i].key})` : undefined)
  const hidden = hiddenGuide(guideNight ?? game, guide)
  const hiddenSlot = hidden && slots.find((slot) => same(slot.cell.p, hidden))

  // 그리기 전 알림, 판에 들어온 첫 화면에 보기 버튼이 한 프레임 비치는 문제 방지
  useLayoutEffect(() => onShowsAll(showsAll), [showsAll, onShowsAll])
  useLayoutEffect(() => onHasMiddle(hasMiddle), [hasMiddle, onHasMiddle])
  // 어둠 그림을 붙이거나 떼고 빛 지도를 미리 그리는 때, 수 처음 대신 이동과 어둠 전환이 끝나고 0.15초 멈춘 판
  // 가이드가 열린 판은 카메라와 카드가 자리 잡은 뒤
  useEffect(() => {
    if (!settle || want === null) return
    const timer = window.setTimeout(() => setRest({ game, hold: want }), guiding ? 900 : 150)
    return () => window.clearTimeout(timer)
  }, [settle, game, want, guiding])
  // 판 전체의 어둠 세기, 칸을 넘어 다니며 새로 그려지는 막대와 화약통 조각은 이 값을 물려받음
  // 조각마다 전환을 따로 틀면 새로 그려진 조각이 한 프레임 늦어 잠깐 밝게 보임
  const boardFade = useNightFade(beat)

  return (
    <svg ref={ref} viewBox={viewBox} className="h-full w-full" style={SCREEN_VARS}>
      <DarkBoard dark={beat?.to === 1}>
        <g ref={boardFade}>
          {drawOrder.map((cell, i) => (
            <BoardSlot
              key={cell.key}
              slot={slots[i]}
              frame={view}
              layer={layered ? 'base' : 'all'}
              lifted={lifted[i]}
              bridgesAbove={bridgesOnTop}
            />
          ))}
          {drawOrder.map((cell, i) =>
            boxCuts[i] ? (
              <clipPath key={`box-cut-${cell.key}`} id={`box-cut-${cell.key}`}>
                <path d={`M-9999,-9999h19998v19998h-19998Z ${boxCuts[i]}`} clipRule="evenodd" />
              </clipPath>
            ) : null,
          )}
          {bridgesOnTop &&
            drawOrder.map((cell, i) => (
              <g key={`bridge-${cell.key}`} clipPath={boxClip(i)}>
                <BoardSlot
                  slot={slots[i]}
                  frame={view}
                  layer="bridge"
                  under={bridgesOnTop ? underOf(slots[i]) : ''}
                  cut={bridgesOnTop && behindCube(cell.p) ? cubeCut : ''}
                />
              </g>
            ))}
          {layered &&
            drawOrder.map((cell, i) =>
              lifted[i] ? (
                <g key={`top-${cell.key}`} clipPath={boxClip(i)}>
                  <BoardSlot slot={slots[i]} frame={view} layer="top" />
                </g>
              ) : null,
            )}
          {/* 닫자마자 두는 수에 꺼지던 그림이 남지 않게 수마다 새로 */}
          <AnimatePresence key={turn}>
            {hiddenSlot && (
              <BoardGlimpse key={hiddenSlot.cell.key} slot={hiddenSlot} frame={view} />
            )}
          </AnimatePresence>
        </g>
      </DarkBoard>
      <defs>
        <mask id="rope-behind-scene.cube" maskUnits="userSpaceOnUse" {...scene.ropeMask}>
          <rect {...scene.ropeMask} fill="white" />
          <g transform={`translate(0 ${scene.cubeSink - scene.cube.lift}) ${scene.cubeSquash}`}>
            {scene.cubeFaces.map((f) => (
              <polygon key={f.face} points={f.points} fill="black" />
            ))}
          </g>
        </mask>
        {scene.eye &&
          SIGHT_RAMPS.map(({ id, line, lay, stops }) => (
            <linearGradient
              key={id}
              id={id}
              {...line}
              gradientUnits="userSpaceOnUse"
              gradientTransform={lay}
            >
              {stops.map(({ offset, opacity }, i) => (
                <stop
                  key={i}
                  offset={offset}
                  style={{ stopColor: 'var(--color-eye-rim)', stopOpacity: opacity }}
                />
              ))}
            </linearGradient>
          ))}
      </defs>
      {scene.tethers.map((tether) => (
        <g
          key={tether.points}
          mask={coversRope(scene.cube, tether) ? 'url(#rope-behind-scene.cube)' : undefined}
        >
          <BoardTether part="rope" points={tether.points} opacity={tether.opacity} />
        </g>
      ))}
      {scene.lockGuide && (
        <rect
          data-guide="lock"
          x={scene.lockGuide.x}
          y={scene.lockGuide.y}
          width={scene.lockGuide.width}
          height={scene.lockGuide.height}
          fill="none"
        />
      )}
      {scene.guides.map((rect, i) => (
        <rect key={i} data-guide="cell" {...rect} fill="none" />
      ))}
    </svg>
  )
}

export default Board
