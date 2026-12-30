import { LADDER_TIP } from './cellView'
import type { TopTilt } from './cubeView'
import type { Spot3 } from './hookView'
import { blend, darken, shade } from './shadeView'
import { AIM } from './skullView'
import { TILE, isoDelta } from '@/game/iso'
import type { Direction, FloorLadder, LeaningLadder, Point } from '@/game/types'

// top은 가운데에서 꼭대기까지, rail은 옆대까지 칸, rungs는 발에서 잰 길이의 몫, thick은 선 굵기 px
const LEANED = {
  top: 0.5,
  rail: 0.17,
  rungs: [0.2, 0.45, 0.7, 0.92],
  thick: { rail: 4.5, rung: 3.5 },
}
const LAID = {
  top: 0.42,
  rail: 0.26,
  rungs: [-0.3, -0.1, 0.1, 0.3].map((d) => 0.5 + d / 0.84),
  thick: { rail: 7, rung: 5 },
}
// 기댄 사다리의 발에서 꼭대기까지 앞쪽과 위쪽 칸
const RISE = { run: 0.2, tall: (TILE.layer + LADDER_TIP) / TILE.height }
// 누운 사다리가 바닥에서 뜬 px
const LIFT = 2

export interface LadderPose {
  rails: [Spot3, Spot3][] // 칸 가운데에서 잰 발과 꼭대기
  rungs: [Spot3, Spot3][]
  thick: { rail: number; rung: number }
}

// fallen은 벽에 기댄 0에서 바닥에 누운 1까지, 꼭대기는 벽을 타고 내려오고 발이 밀려 나오는 모습
const poseOf = (fallen: number) => {
  const mix = (a: number, b: number) => a + (b - a) * fallen
  const [top, rail] = [mix(LEANED.top, LAID.top), mix(LEANED.rail, LAID.rail)]
  const long = mix(Math.hypot(RISE.run, RISE.tall), LAID.top * 2)
  const angle = Math.atan2(RISE.tall, RISE.run) * (1 - fallen)
  return {
    mix,
    rail,
    // 발에서 길이의 t만큼 오른 자리, 기대는 쪽으로 간 칸과 높이 px
    along: (t: number) => top - (1 - t) * long * Math.cos(angle),
    height: (t: number) => LIFT * fallen + t * long * Math.sin(angle) * TILE.height,
  }
}

export const ladderPose = (direction: Direction, fallen: number): LadderPose => {
  const { u, v } = AIM[direction]
  const { mix, rail, along, height } = poseOf(fallen)
  const at = (t: number, side: number): Spot3 => {
    const d = along(t)
    return [d * u - side * v, d * v + side * u, height(t)]
  }
  return {
    rails: [-rail, rail].map((side) => [at(0, side), at(1, side)]),
    rungs: LEANED.rungs.map((rung, i) => {
      const t = mix(rung, LAID.rungs[i])
      return [at(t, -rail), at(t, rail)]
    }),
    thick: {
      rail: mix(LEANED.thick.rail, LAID.thick.rail),
      rung: mix(LEANED.thick.rung, LAID.thick.rung),
    },
  }
}

// 화면에 긋는 선, tilt는 들고 있는 사다리가 기운 큐브를 따라 기울 때
export const ladderLines = (
  center: Point,
  { rails, rungs }: LadderPose,
  scale = 1,
  tilt?: TopTilt,
) => {
  const point = ([u, v, z]: Spot3): Point => {
    const { x, y } = isoDelta(u * scale, v * scale)
    const bump = tilt ? tilt(u * scale, v * scale, z) : { x: 0, y: 0 }
    return { x: center.x + x + bump.x, y: center.y + y - z + bump.y }
  }
  const draw = (lines: [Spot3, Spot3][]) => lines.map(([a, b]) => [point(a), point(b)])
  return { rails: draw(rails), rungs: draw(rungs) }
}

// 벽에 기대면 옆면 색, 누우면 빛을 받는 옆대와 그 아래로 내려앉는 가로대
export const ladderTone = (fallen: number) => {
  const mix = (a: string, b: string) => (fallen <= 0 ? a : fallen >= 1 ? b : blend(a, b, fallen))
  return {
    rail: mix(shade('tool', 'left'), shade('tool', 'top')),
    rung: mix(shade('tool', 'top'), darken('tool', 16)),
  }
}

// 기댄 쪽이나 길게 누운 쪽
export const ladderHead = (ladder: FloorLadder | LeaningLadder): Direction =>
  'direction' in ladder ? ladder.direction : (ladder.dir ?? 'right')

// shot 쪽으로 쏜 갈고리가 걸리는 자리, 가운데에서 갈고리 쪽으로 near칸이고 기댄 벽 쪽으로 비킨 aside칸
// 정면으로는 가까운 끝 가로대, 옆으로는 가까운 옆대
export const ladderGrip = (direction: Direction, shot: Direction, fallen: number) => {
  const { u, v } = AIM[direction]
  const facing = u * AIM[shot].u + v * AIM[shot].v
  const { mix, rail, along } = poseOf(fallen)
  const [near, far] = [LAID.rungs[0], LAID.rungs[LAID.rungs.length - 1]]
  const d = along(mix(LEANED.rungs[0], facing === 0 ? 0.5 : facing > 0 ? near : far))
  return facing === 0
    ? { near: rail, aside: { x: d * u, y: d * v } }
    : { near: -facing * d, aside: { x: 0, y: 0 } }
}
