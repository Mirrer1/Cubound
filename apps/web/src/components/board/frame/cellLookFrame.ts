import {
  type AmbientKind,
  ICE,
  floorTier,
  idleRipples,
  postBands,
  rippleCycle,
  tierScale,
  waterLook,
} from '../view'
import { barsAt } from './barFrame'
import { type BrazierLook, brazierLookOf } from './brazierFrame'
import { type LadderLook, ladderLookOf } from './carryFrame'
import type { boardCells } from './cellFrame'
import { crackAt, crackLeft, crumbleShown, sinkAt } from './crackFrame'
import { crowFlight } from './crowFrame'
import { clamp01, lerp, smooth } from './curveFrame'
import { type EyeLook, eyeLookOf } from './eyeFrame'
import { wallHeight } from './fillFrame'
import { type FireLook, NO_FIRE, fireLookOf } from './fireFrame'
import { type HookLook, NO_HOOK, hookLookOf } from './hookFrame'
import { frostAt } from './iceFrame'
import { frostGround, frostPatches } from './iceStoneFrame'
import { type KegLook, caughtHeat, dustOf, kegDrop, kegLookOf } from './kegFrame'
import { has, same } from './pathFrame'
import { restartDrop } from './restartFrame'
import type { sceneFrame } from './sceneFrame'
import { type SeedCell, seedCellOf, stakesOver } from './seedFrame'
import { type SkullLook, skullLookOf } from './skullFrame'
import { type SluiceLook, sluiceLookOf, stoneSlab } from './sluiceFrame'
import { type SwitchLook, switchLookOf } from './switchFrame'
import { type TideLook, tideLookOf } from './tideFrame'
import { type SwampTime } from './timeFrame'
import { type TrailLook, trailLookOf } from './trailFrame'
import { type VineCell, vineCellOf } from './vineFrame'
import { leanOf, whirlLook } from './whirlpoolFrame'
import { TILE, toScreen } from '@/game/iso'
import { isIce } from '@/game/rules'
import type { Direction, GameEvent, GameState, Point, Stage } from '@/game/types'

// 재시작에 메운 바닥이 사라지는 진행도
const RESTORE_FADE = 0.25

const NO_AMBIENT = { kind: null, at: 0, cycle: 0, leave: false, crows: 0, side: 0 }

export interface CellLook {
  x: number
  y: number
  h: number
  parity: boolean
  tier: number // 바닥 층 색 단 0~8, 기준 높이가 1단, 높이가 바뀌는 중에는 소수
  goal: boolean
  faded: boolean
  hidden: boolean // 상자가 메우는 중인 칸, 다 메운 뒤 그 위로 끌려오는 상자는 제외
  box: boolean
  ground: {
    filled: boolean
    blockOpacity: number // 칸 블록 투명도
  }
  ice: {
    on: boolean
    frost: number // 미끄러져 지나간 자국 진하기
  }
  crack: {
    on: boolean
    stage: number // 닳은 단계 0~2
    broken: number // 네 조각으로 갈라져 벌어진 정도
    fall: number // 무너지며 아래로 내려간 화면 거리
    shadow: number // 무너진 자리에 깔리는 그림자 진하기
    seed: number // 들리는 조각 자리, 붙은 칸끼리 다른 조각
  }
  swamp: {
    on: boolean
    filled: number // 상자가 가라앉아 메워진 정도 0~1
    risen: number // 잠긴 큐브가 올라온 정도 0~1, -1이면 가라앉는 상자
    deep: number // 잠긴 정도 0~1, 0이면 잠긴 것 없는 칸
  }
  mushroom: {
    on: boolean
    press: number // 갓이 눌린 정도, -1은 펴짐, 0은 평소, 2는 큐브가 올라선 상태
    wither: number // 시든 정도 0~1
  }
  iceStone: {
    stone: 'land' | 'float' | null // 멈춰 선 얼음 돌
    frost: boolean // 땅 위 돌 밑 서리 판
    patch: number // 돌이 밀려 떠나거나 도착하는 칸의 땅 서리 진하기
    slab: number // 돌 밑 얼음 판 진하기, 물이 바뀌는 수에는 둘레 언 칸과 같이 얼고 녹는 값
    cover: number // 언 물 판이 덮은 정도, 0이면 안 언 칸
    gloss: number // 언 물 판 반짝임 줄 진하기
    from: Direction // 얼린 돌 쪽 가장자리
    boat: number // 얼어붙은 정도, 언 칸 위로 밀어 올린 상자는 0
    iced: boolean // 언 칸 위로 밀어 올린 상자
  }
  water: {
    depth: number // 물 깊이 층 수, 0이면 물 없는 칸
    bankX: number // 왼쪽 위 가장자리 반사 띠 진하기
    bankY: number // 오른쪽 위 가장자리 반사 띠 진하기
    sideLeft: boolean
    sideRight: boolean
    ring: number // 퍼지는 고리 크기, 0이면 고리 없음
    ringOpacity: number
    idle: number // 가만히 있을 때 잔물결이 이는 차례, -1이면 안 이는 칸
    idleCycle: number // 한 칸의 잔물결 한 바퀴 ms
  }
  sluice: SluiceLook
  tide: TideLook
  tether: {
    post: number // 말뚝 띠 수, 0이면 말뚝 없는 칸
    range: number // 갈 수 있는 범위 칸의 큐브가 탄 정도, -1이면 범위 밖
  }
  whirl: {
    eye: number // 소용돌이가 보이는 정도, 0이면 소용돌이 없는 칸
    ghost: number // 막은 상자가 수면 아래 비치는 정도
    lane: 'x' | 'y' | null // 지나는 물길 방향
    laneOpacity: number
    lean: Direction | null // 앞 칸에 멈춘 배가 쏠리는 소용돌이 쪽
  }
  device: SwitchLook
  pit: {
    rail: string // 이웃한 발판 길 칸 방향을 "x,y"로 이은 값, 빈 값이면 길이 아닌 칸
    railNext: boolean // 발판이 다음 수에 들어올 칸
    wallLeft: number // 0 이상이면 위 칸 쪽에 세우는 구덩이 벽, -1이면 벽 없는 칸
    wallRight: number // 0 이상이면 왼 칸 쪽에 세우는 구덩이 벽, -1이면 벽 없는 칸
    wallLeftShown: number
    wallRightShown: number
  }
  ladder: LadderLook
  fire: FireLook
  trail: TrailLook
  brazier: BrazierLook
  hook: HookLook
  eye: EyeLook
  keg: KegLook & {
    dust: number // 깎이는 칸 흙먼지가 인 뒤 흐른 초, -1이면 없음
    dustU: number // 화약통 반대쪽
    dustV: number
  }
  vine: VineCell
  seed: SeedCell
  skull: SkullLook
  ambient: {
    kind: AmbientKind | null // 이 칸에서 이번 차례에 일어나는 분위기 연출
    at: number // 바퀴 안에서 시작하는 ms
    cycle: number
    leave: boolean // 거둘 때, 나비는 큐브가 이 칸이나 옆 칸에 온 때, 찬 김은 돌이 칸을 떠난 때, 불씨 칸 연기는 켜진 때, 화로 연기와 불티는 큐브나 상자가 올라선 때, 까마귀는 큐브가 두 칸 중 하나의 옆 칸에 오거나 물건이 그 칸에 오는 때
    crows: number // 이 칸의 까마귀, 1 첫째, 2 둘째, 3 둘 다
    side: number // 까마귀가 날아가는 화면 옆 방향
  }
}

interface CellLookView {
  stage: Stage
  game: GameState
  events: GameEvent[]
  t: number
  swampSeconds: SwampTime
  fillingKeys: string
  railDirs: Map<string, string>
  scene: ReturnType<typeof sceneFrame>
  ambient: { kind: AmbientKind; cells: Point[]; at: number; cycle: number } | null
}

// 칸 하나에 넘길 값, over는 칸 위에 얹어 그릴 것
export const cellLook = ({
  stage,
  game,
  events,
  t,
  swampSeconds,
  fillingKeys,
  railDirs,
  scene,
  ambient,
}: CellLookView) => {
  const { heights, boxes } = game
  const walls = {
    heights,
    before: scene.before,
    fillingKeys: [fillingKeys, scene.landing].join(' '),
    vineFrame: scene.vineFrame,
    railDirs,
  }
  const filling = walls.fillingKeys.split(' ')
  // 재시작하며 처음 모습으로 돌아가는 진행도
  const back = scene.dropping ? smooth(clamp01(t)) : 1
  const deviceAt = switchLookOf(scene, { stage, game, events, t, swampSeconds, back })
  const ripples = idleRipples(stage, scene.sluice.still)
  const sluiceAt = sluiceLookOf(scene, { game, events, t, swamp: swampSeconds })
  const tideAt = tideLookOf(scene, { game, t })
  const patches = scene.moving ? frostPatches(scene.before, game, events, t, swampSeconds) : null
  const cycle = rippleCycle(ripples.size)
  const scale = tierScale(stage)
  // 막힌 큐브가 좌우로 기울며 오른쪽으로 나온 정도, 다 구른 각도는 0
  const { direction, angle } = scene.cube
  const tipped = direction === 'right' || direction === 'left' ? Math.sin(2 * angle) : 0
  // 씨앗 칸 앞 칸 순서로 그리는 큐브 다음에 옮겨 그리는 그 씨앗 칸 말뚝
  const staked = stakesOver(scene.cube.cell, scene.before.player, game.player, scene.seedFrame)
  const stakedFrame = staked ? scene.seedFrame.get(`${staked.x}-${staked.y}`) : undefined
  const stakedAt = staked
    ? toScreen(staked, stakedFrame?.level ?? heights[staked.y][staked.x])
    : null
  const crow = ambient?.kind === 'crow' ? crowFlight(scene, game, events, ambient.cells) : null

  return (cell: ReturnType<typeof boardCells>[number]) => {
    const capHere = scene.caps.find((capFrame) => same(capFrame.cell, cell.p))
    const ambientHere = ambient && has(ambient.cells, cell.p) ? ambient : null
    const water = waterLook(stage, cell.p, scene.sluice.waterAt)
    const rippleHere = scene.ripple && same(scene.ripple.at, cell.p) ? scene.ripple : null
    const swampHere = (stage.swamp?.[cell.p.y]?.[cell.p.x] ?? '.') !== '.'
    // 상자가 가라앉는 동안 남는 진흙, 그 위로 드러나는 메운 자리
    const swamp = swampHere && (has(game.swamps, cell.p) || has(scene.before.swamps, cell.p))
    const sunkHere = scene.sunk && same(scene.sunk.cell, cell.p) ? scene.sunk : null
    const sinkingHere =
      scene.sinkingBox && same(scene.sinkingBox.at, cell.p) ? scene.sinkingBox : null
    const left = crackLeft(game, cell.p)
    const was = crackLeft(scene.before, cell.p)
    // 상자가 만든 바닥, 처음부터 구멍이던 칸과 무너진 뒤 메워진 칸
    const wasCrack = (stage.cracks?.[cell.p.y]?.[cell.p.x] ?? '.') !== '.'
    const caught = caughtHeat(scene.keg, cell.p)
    const lit = fireLookOf(scene.fire, cell.p)
    // 폭발로 불이 붙는 숯의 열, 화약통이 터진 뒤부터
    const fire =
      caught === null
        ? lit
        : { ...lit, heat: lerp(has(scene.fire.warmBefore, cell.p) ? 0.5 : 0, 1, caught) }
    const isFilled =
      game.heights[cell.p.y][cell.p.x] >= 0 &&
      (stage.heights[cell.p.y][cell.p.x] < 0 ||
        (wasCrack && left < 0) ||
        (fire.kind === 'bridge' && has(game.ashes, cell.p)))
    const crumble = crackAt(scene.crackView, cell.p)
    const { raised, device } = deviceAt(cell)
    const crackFall = crumble.fall * TILE.layer
    // 솟거나 재시작으로 내려가는 씨앗 칸은 그 순간 높이
    const seedHere = scene.seedFrame.get(cell.key)
    const seedShift = seedHere ? cell.h - seedHere.level : 0
    const dropped = kegDrop(scene.keg, cell.p)
    const cellY =
      cell.y -
      raised * TILE.layer +
      dropped * TILE.layer +
      sinkAt(scene.crackView, cell.p) +
      crackFall +
      seedShift * TILE.layer
    const pickedHere = scene.pickedUp?.type === 'pickedUp' && same(scene.pickedUp.at, cell.p)

    // 상자가 먼저 메운 길 칸은 덩굴이 못 자라 싹 제외
    const vineHere = scene.vineFrame.get(cell.key)
    const vine =
      vineHere && (cell.pit || vineHere.kind === 'grown' || vineHere.kind === 'root')
        ? vineHere
        : null
    // 판이 차오르거나 내려가는 칸의 드러나는 구덩이 벽
    const pitShown = cell.pit || (vine?.kind === 'grown' && vine.rise < 1)

    const dust = dustOf(scene.keg, cell.p)
    const kegs = scene.kegFrames.filter((frame) => same(frame.cell, cell.p))
    const skulls = scene.skullFrames.filter((frame) => same(frame.cell, cell.p))
    const bars = barsAt(scene.bar, cell.p)
    const barClip = bars.length > 0 ? scene.barClipAt(cell.p) : null
    const tram = scene.tramFrames.find((frame) => same(frame.cell, cell.p)) ?? null
    const drawCube = same(scene.cube.cell, cell.p) && !scene.home
    const hook = has(scene.hooks, cell.p)
      ? hookLookOf(scene.hook, cell.p, [
          ...(drawCube ? [{ x: scene.cube.x + tipped, y: scene.cube.y }] : []),
          ...(scene.box && same(scene.box.cell, cell.p) ? [scene.box] : []),
          ...[...kegs, ...skulls].map((frame) => frame.grid),
        ])
      : NO_HOOK
    const hookLayers = scene.hook?.layers.get(cell.key)
    const hookHere = hook.out || hookLayers ? { under: [], over: [], ...hookLayers } : null
    const drawBoxes = scene.boxFrames.filter((frame) => same(frame.cell, cell.p))
    const whirlBoxes = scene.whirl.boxes.filter((frame) => same(frame.cell, cell.p))
    const stones = scene.iceStone.stones.filter((frame) => same(frame.cell, cell.p))
    const thawBoxes = scene.iceStone.thawing.filter((box) => same(box.to, cell.p))
    const ice = scene.iceStone.covers.get(cell.key)
    const stoneHere =
      has(game.stones, cell.p) && !scene.iceStone.stones.some((frame) => same(frame.to, cell.p))
    const boxHere = has(boxes, cell.p) && thawBoxes.length === 0
    const drawnHere =
      scene.whirl.boxes.some((frame) => same(frame.to, cell.p)) ||
      scene.iceStone.stones.some((frame) => same(frame.to, cell.p))
    const movedBoxHere = drawnHere || scene.boxFrames.some((frame) => same(frame.to, cell.p))
    const lane = scene.lanes.get(cell.key)
    const goalEffect = same(cell.p, stage.goal) && scene.home
    const droppingBox = scene.dropping ? boxes.findIndex((b) => same(b, cell.p)) : -1
    const boxDrop =
      droppingBox >= 0 ? restartDrop(t, droppingBox + 1, boxes.length, game.stones.length) : null
    // 재시작하면 제자리에서 사라지는 메운 칸, 큐브와 같은 빠르기로 돌아오는 무너졌던 칸
    const restored =
      scene.dropping && !seedHere && dropped === 0
        ? Math.sign(scene.before.heights[cell.p.y][cell.p.x] - heights[cell.p.y][cell.p.x])
        : 0
    const stillBox = boxHere && !movedBoxHere && boxDrop === null
    const overlay =
      drawBoxes.length > 0 ||
      whirlBoxes.length > 0 ||
      stones.length > 0 ||
      thawBoxes.length > 0 ||
      drawCube ||
      hookHere !== null ||
      goalEffect ||
      boxDrop !== null ||
      kegs.length > 0 ||
      skulls.length > 0 ||
      bars.length > 0 ||
      tram !== null

    const h = cell.h - seedShift + raised - dropped
    const hidden =
      isFilled &&
      (filling.includes(cell.key) || drawnHere) &&
      scene.before.heights[cell.p.y][cell.p.x] < 0
    const eye = eyeLookOf(scene.eye, cell.p)
    const look: CellLook = {
      x: cell.x,
      y: cellY,
      h,
      parity: (cell.p.x + cell.p.y) % 2 === 1,
      tier: floorTier(h, scale),
      goal: same(cell.p, stage.goal),
      faded: has(scene.faded, cell.p),
      hidden,
      box: stillBox,
      ground: {
        filled:
          (isFilled || (restored > 0 && stage.heights[cell.p.y][cell.p.x] < 0)) &&
          vine?.kind !== 'grown',
        // 숯 다리 칸은 땅 블록 대신 장작 판
        blockOpacity:
          fire.kind === 'bridge' && !isFilled
            ? 0
            : restored > 0
              ? 1 - smooth(clamp01(t / RESTORE_FADE))
              : restored < 0
                ? (scene.cubeDrop?.opacity ?? 1)
                : crumble.opacity,
      },
      ice: {
        on: isIce(game, cell.p),
        frost: frostAt(events, cell.p, t, swampSeconds),
      },
      crack: {
        on: Math.max(left, was) >= 0,
        stage: crumble.stage,
        broken: crumble.broken,
        fall: crackFall,
        shadow: crumble.shadow,
        seed: (cell.p.x * 2 + cell.p.y * 3) % 4,
      },
      swamp: {
        on: swamp,
        filled:
          swampHere && !has(game.swamps, cell.p)
            ? (sinkingHere?.filled ?? 1)
            : swampHere && scene.dropping && !has(scene.before.swamps, cell.p)
              ? 1 - back
              : 0,
        risen: sunkHere ? sunkHere.risen : -1,
        deep: sunkHere?.deep ?? sinkingHere?.deep ?? 0,
      },
      mushroom: {
        on: capHere !== undefined,
        press: capHere?.press ?? 0,
        wither: capHere?.wither ?? 0,
      },
      iceStone: {
        stone: stoneHere ? (water.depth * TILE.layer > ICE.below ? 'float' : 'land') : null,
        frost: stoneHere && frostGround(game, cell.p),
        patch: patches?.get(cell.key) ?? 0,
        slab: stoneHere ? stoneSlab(scene.before, game, scene.sluice.phase, cell.p) : 0,
        cover: ice?.cover ?? 0,
        gloss: ice?.gloss ?? 0,
        from: ice?.from ?? 'up',
        boat: boxHere && !has(game.iced, cell.p) ? (ice?.cover ?? 0) : 0,
        iced: boxHere && has(game.iced, cell.p),
      },
      water: {
        depth: water.depth,
        bankX: water.bankX,
        bankY: water.bankY,
        sideLeft: water.sideLeft,
        sideRight: water.sideRight,
        ring: rippleHere?.size ?? 0,
        ringOpacity: rippleHere?.opacity ?? 0,
        idle: ice || has(game.stones, cell.p) ? -1 : (ripples.get(cell.key) ?? -1),
        idleCycle: cycle,
      },
      sluice: sluiceAt(cell.p),
      tide: tideAt(cell.p),
      tether: {
        post: postBands(stage, cell.p),
        range: scene.moor.get(cell.key) ?? -1,
      },
      whirl: {
        ...whirlLook(stage, cell.p, lane, scene.whirl, scene.iceStone.lanes.get(cell.key) ?? 1),
        lean: leanOf(lane, game, cell.p, scene.whirl),
      },
      device,
      pit: {
        rail: cell.rail,
        railNext: scene.nextRails.has(cell.key),
        wallLeft: pitShown ? wallHeight(walls, cell.p.x, cell.p.y - 1) : -1,
        wallRight: pitShown ? wallHeight(walls, cell.p.x - 1, cell.p.y) : -1,
        wallLeftShown: crumbleShown(scene.crackView, { x: cell.p.x, y: cell.p.y - 1 }),
        wallRightShown: crumbleShown(scene.crackView, { x: cell.p.x - 1, y: cell.p.y }),
      },
      ladder: ladderLookOf(scene, game, back, cell, pickedHere),
      fire: isFilled ? NO_FIRE : fire,
      trail: trailLookOf(scene.trail, cell.p),
      brazier: brazierLookOf({
        scene: scene.brazier,
        game,
        before: scene.before,
        cube: scene.cube,
        box: scene.box,
        boxHere: stillBox,
        p: cell.p,
      }),
      hook,
      eye: hidden ? { ...eye, lane: '' } : eye,
      keg: {
        ...kegLookOf(scene.keg, cell.p),
        dust: dust?.s ?? -1,
        dustU: dust?.du ?? 0,
        dustV: dust?.dv ?? 0,
      },
      vine: vineCellOf(vine),
      skull: skullLookOf(scene.skull, cell.p),
      seed: seedCellOf(
        scene,
        game,
        cell,
        seedHere,
        pickedHere,
        staked && same(staked, cell.p)
          ? { frame: undefined, dx: 0, dy: 0 }
          : stakedAt && drawCube
            ? { frame: stakedFrame, dx: stakedAt.x - cell.x, dy: stakedAt.y - cellY }
            : null,
      ),
      ambient: ambientHere
        ? {
            kind: ambientHere.kind,
            at: ambientHere.at,
            cycle: ambientHere.cycle,
            leave:
              crow !== null
                ? crow.leave
                : ambientHere.kind === 'mist'
                  ? !has(game.stones, cell.p)
                  : ambientHere.kind === 'emberSmoke'
                    ? !has(game.sparks, cell.p)
                    : ambientHere.kind === 'brazierSmoke' || ambientHere.kind === 'brazierSpark'
                      ? same(game.player, cell.p) || has(boxes, cell.p)
                      : Math.abs(cell.p.x - game.player.x) + Math.abs(cell.p.y - game.player.y) <=
                        1,
            crows:
              ambientHere.kind !== 'crow'
                ? 0
                : ambientHere.cells.length === 1
                  ? 3
                  : same(ambientHere.cells[0], cell.p)
                    ? 1
                    : 2,
            side: crow?.side ?? 0,
          }
        : NO_AMBIENT,
    }

    return {
      cellY,
      look,
      over: {
        tram,
        drawCube,
        drawBoxes,
        whirlBoxes,
        stones,
        thawBoxes,
        boxDrop,
        kegs,
        skulls,
        bars,
        barClip,
        hook: hookHere,
        goalEffect,
        overlay,
        waterDepth: water.depth,
      },
    }
  }
}

const isBundle = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

// 매 프레임 칸마다 도는 비교라 키 배열을 만들지 않는 반복
const keyCount = (o: Record<string, unknown>) => {
  let n = 0
  for (const _ in o) n++
  return n
}

export const sameBundle = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  let n = 0
  for (const key in a) {
    if (!Object.is(a[key], b[key])) return false
    n++
  }
  return n === keyCount(b)
}

// BoardCell 다시 그리기 판단, 묶음은 안의 값끼리 비교, children은 참조 비교
export const sameCellLook = <T extends object>(prev: T, next: T) => {
  const a = prev as Record<string, unknown>
  const b = next as Record<string, unknown>
  let n = 0
  for (const key in a) {
    const x = a[key]
    const y = b[key]
    n++
    if (Object.is(x, y)) continue
    if (key === 'children' || !isBundle(x) || !isBundle(y) || !sameBundle(x, y)) return false
  }
  return n === keyCount(b)
}
